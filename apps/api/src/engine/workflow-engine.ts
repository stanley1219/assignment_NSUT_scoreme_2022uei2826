import type { PrismaClient } from "@prisma/client";
import { RequestStatus, StageType, AuditAction, DecisionAction } from "@shared/types";
import type { WorkflowResponse, RuleResult, ExternalCheckResult, RulesConfig } from "@shared/types";
import { loadWorkflow, loadRules } from "../config/loader.js";
import { buildIdempotencyKey, checkIdempotency } from "../services/idempotency.js";
import { AuditLogger } from "../services/audit-logger.js";
import { StateManager } from "../services/state-manager.js";
import { callExternalService } from "../services/external-service.js";
import { withRetry } from "../services/retry-handler.js";
import { validateInput } from "./input-validator.js";
import { runRules } from "./rules-engine.js";
import { makeDecision } from "./decision-engine.js";
import { DuplicateRequestError } from "../utils/errors.js";

export class WorkflowEngine {
  private audit: AuditLogger;
  private stateManager: StateManager;

  constructor(private prisma: PrismaClient) {
    this.audit = new AuditLogger(prisma);
    this.stateManager = new StateManager(prisma);
  }

  async run(workflowId: string, inputData: Record<string, unknown>): Promise<WorkflowResponse> {
    const workflowConfig = loadWorkflow(workflowId);
    const idempotencyKey = buildIdempotencyKey(workflowId, inputData);

    try {
      await checkIdempotency(this.prisma, idempotencyKey);
    } catch (err) {
      if (err instanceof DuplicateRequestError) return err.originalResult;
      throw err;
    }

    const record = await this.prisma.workflowRequest.create({
      data: { workflowId, idempotencyKey, inputData: inputData as never, status: RequestStatus.RECEIVED },
    });
    const requestId = record.id;

    let currentStatus = RequestStatus.RECEIVED;
    let savedRulesConfig: RulesConfig | undefined;
    const collectedRuleResults: RuleResult[] = [];
    let externalCheckResult: ExternalCheckResult | undefined;

    try {
      for (const stage of workflowConfig.stages) {
        switch (stage.type) {
          case StageType.VALIDATION: {
            await this.stateManager.transition(requestId, currentStatus, RequestStatus.VALIDATING);
            await this.audit.log({ requestId, stageId: stage.id, action: AuditAction.STATE_TRANSITION, oldState: currentStatus, newState: RequestStatus.VALIDATING });
            currentStatus = RequestStatus.VALIDATING;
            validateInput(workflowConfig, inputData);
            break;
          }

          case StageType.RULES: {
            await this.stateManager.transition(requestId, currentStatus, RequestStatus.EVALUATING);
            await this.audit.log({ requestId, stageId: stage.id, action: AuditAction.STATE_TRANSITION, oldState: currentStatus, newState: RequestStatus.EVALUATING });
            currentStatus = RequestStatus.EVALUATING;
            savedRulesConfig = loadRules(stage.rulesConfigRef);
            const results = runRules(savedRulesConfig, inputData);
            for (const r of results) {
              collectedRuleResults.push(r);
              await this.prisma.ruleResult.create({
                data: { requestId, ruleId: r.ruleId, ruleName: r.ruleName, passed: r.passed, score: r.score, maxScore: r.maxScore, message: r.message, inputValues: r.inputValues as never, evaluatedAt: new Date(r.evaluatedAt) },
              });
              await this.audit.log({ requestId, stageId: stage.id, action: AuditAction.RULE_EVALUATED, details: { ruleId: r.ruleId, passed: r.passed, score: r.score } });
            }
            break;
          }

          case StageType.EXTERNAL_SERVICE: {
            await this.audit.log({ requestId, stageId: stage.id, action: AuditAction.EXTERNAL_SERVICE_CALL, details: { serviceName: stage.serviceName } });
            externalCheckResult = await withRetry(
              stage.serviceName,
              () => callExternalService(stage.serviceName),
              stage.maxRetries,
              stage.baseDelayMs,
            );
            if (!externalCheckResult.passed) {
              await this.audit.log({ requestId, stageId: stage.id, action: AuditAction.EXTERNAL_SERVICE_FAILED, details: { serviceName: stage.serviceName, attempts: externalCheckResult.attempts } });
              if (stage.failureMode === "reject") {
                await this.prisma.workflowRequest.update({ where: { id: requestId }, data: { status: RequestStatus.FAILED } });
                const updated = await this.prisma.workflowRequest.findUniqueOrThrow({ where: { id: requestId } });
                return { requestId, workflowId, status: RequestStatus.FAILED, idempotent: false, createdAt: record.createdAt.toISOString(), updatedAt: updated.updatedAt.toISOString() };
              }
            }
            break;
          }

          case StageType.DECISION: {
            if (!savedRulesConfig) throw new Error("Rules config missing before decision stage");
            const decision = makeDecision(savedRulesConfig, collectedRuleResults, externalCheckResult);
            await this.prisma.decision.create({
              data: { requestId, action: decision.action, totalScore: decision.totalScore, maxScore: decision.maxScore, scorePercent: decision.scorePercent, explanation: decision.explanation, decidedAt: new Date(decision.decidedAt) },
            });
            await this.stateManager.transition(requestId, currentStatus, RequestStatus.DECIDED);
            currentStatus = RequestStatus.DECIDED;
            const finalStatus =
              decision.action === DecisionAction.APPROVE ? RequestStatus.APPROVED :
              decision.action === DecisionAction.REJECT  ? RequestStatus.REJECTED :
              RequestStatus.MANUAL_REVIEW;
            await this.stateManager.transition(requestId, RequestStatus.DECIDED, finalStatus);
            currentStatus = finalStatus;
            await this.audit.log({ requestId, stageId: stage.id, action: AuditAction.DECISION_MADE, newState: finalStatus, details: { action: decision.action, scorePercent: decision.scorePercent } });
            const updated = await this.prisma.workflowRequest.findUniqueOrThrow({ where: { id: requestId } });
            return { requestId, workflowId, status: finalStatus, idempotent: false, decision, createdAt: record.createdAt.toISOString(), updatedAt: updated.updatedAt.toISOString() };
          }
        }
      }

      const updated = await this.prisma.workflowRequest.findUniqueOrThrow({ where: { id: requestId } });
      return { requestId, workflowId, status: currentStatus, idempotent: false, createdAt: record.createdAt.toISOString(), updatedAt: updated.updatedAt.toISOString() };
    } catch (err) {
      try {
        await this.prisma.workflowRequest.update({ where: { id: requestId }, data: { status: RequestStatus.FAILED } });
        await this.audit.log({ requestId, stageId: "error", action: AuditAction.STATE_TRANSITION, oldState: currentStatus, newState: RequestStatus.FAILED, details: { error: String(err) } });
      } catch { /* ignore */ }
      throw err;
    }
  }
}
