import type { FastifyPluginAsync } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { DecisionAction } from "@shared/types";
import type { DecisionResult } from "@shared/types";
import { WorkflowEngine } from "../engine/workflow-engine.js";
import { AuditLogger } from "../services/audit-logger.js";
import { loadWorkflow, listWorkflows } from "../config/loader.js";
import { isAppError } from "../utils/errors.js";

interface WorkflowOptions {
  engine: WorkflowEngine;
  prisma: PrismaClient;
}

export const workflowRoutes: FastifyPluginAsync<WorkflowOptions> = async (app, opts) => {
  const { engine, prisma } = opts;
  const auditLogger = new AuditLogger(prisma);

  // POST /api/v1/workflow/:workflowId/submit
  app.post<{ Params: { workflowId: string }; Body: { inputData: Record<string, unknown> } }>(
    "/api/v1/workflow/:workflowId/submit",
    async (req, reply) => {
      try {
        const result = await engine.run(req.params.workflowId, req.body.inputData ?? {});
        return reply.code(result.idempotent ? 200 : 201).send({
          requestId: result.requestId,
          workflowId: result.workflowId,
          status: result.status,
          idempotent: result.idempotent,
          ...(result.decision ? { decision: result.decision } : {}),
          createdAt: result.createdAt,
        });
      } catch (err) {
        if (isAppError(err)) return reply.code(err.statusCode).send(err.toJSON());
        throw err;
      }
    },
  );

  // GET /api/v1/workflow/:workflowId/status/:requestId
  app.get<{ Params: { workflowId: string; requestId: string } }>(
    "/api/v1/workflow/:workflowId/status/:requestId",
    async (req, reply) => {
      const { requestId, workflowId } = req.params;
      const record = await prisma.workflowRequest.findUnique({ where: { id: requestId }, include: { decision: true } });
      if (!record || record.workflowId !== workflowId) {
        return reply.code(404).send({ statusCode: 404, error: "Not Found", message: "Request not found" });
      }
      return {
        requestId: record.id, workflowId: record.workflowId, status: record.status,
        createdAt: record.createdAt.toISOString(), updatedAt: record.updatedAt.toISOString(),
        ...(record.decision ? { decision: {
          action: record.decision.action,
          scorePercent: record.decision.maxScore > 0 ? Math.round((record.decision.totalScore / record.decision.maxScore) * 10000) / 100 : 0,
          explanation: record.decision.explanation,
          decidedAt: record.decision.decidedAt.toISOString(),
        } } : {}),
      };
    },
  );

  // GET /api/v1/workflow/:workflowId/audit/:requestId
  app.get<{ Params: { workflowId: string; requestId: string } }>(
    "/api/v1/workflow/:workflowId/audit/:requestId",
    async (req, reply) => {
      const { requestId, workflowId } = req.params;
      const record = await prisma.workflowRequest.findUnique({ where: { id: requestId } });
      if (!record || record.workflowId !== workflowId) {
        return reply.code(404).send({ statusCode: 404, error: "Not Found", message: "Request not found" });
      }
      const entries = await auditLogger.getTrail(requestId);
      return { requestId, workflowId, status: record.status, totalEntries: entries.length, entries };
    },
  );

  // GET /api/v1/workflow/:workflowId/explain/:requestId
  app.get<{ Params: { workflowId: string; requestId: string } }>(
    "/api/v1/workflow/:workflowId/explain/:requestId",
    async (req, reply) => {
      const { requestId, workflowId } = req.params;
      const record = await prisma.workflowRequest.findUnique({ where: { id: requestId }, include: { decision: true, ruleResults: true } });
      if (!record || record.workflowId !== workflowId || !record.decision) {
        return reply.code(404).send({ statusCode: 404, error: "Not Found", message: "Decision not found" });
      }
      const d = record.decision;
      const scorePercent = d.maxScore > 0 ? Math.round((d.totalScore / d.maxScore) * 10000) / 100 : 0;
      const ruleResults = record.ruleResults.map(r => ({
        ruleId: r.ruleId, ruleName: r.ruleName, passed: r.passed, score: r.score, maxScore: r.maxScore,
        message: r.message, inputValues: r.inputValues as Record<string, unknown>, evaluatedAt: r.evaluatedAt.toISOString(),
      }));
      const decision: DecisionResult = {
        action: d.action as DecisionAction, totalScore: d.totalScore, maxScore: d.maxScore,
        scorePercent, explanation: d.explanation, decidedAt: d.decidedAt.toISOString(), ruleResults,
      };
      return { requestId, workflowId, decision, ruleResults, explanation: d.explanation };
    },
  );

  // GET /api/v1/workflows
  app.get("/api/v1/workflows", async () => {
    const ids = listWorkflows();
    const workflows = ids.map(id => {
      const c = loadWorkflow(id);
      return { id: c.id, name: c.name, description: c.description, version: c.version, inputSchema: c.inputSchema };
    });
    return { workflows };
  });
};
