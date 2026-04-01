import { createHash } from "crypto";
import type { PrismaClient } from "@prisma/client";
import { RequestStatus, DecisionAction } from "@shared/types";
import type { WorkflowResponse } from "@shared/types";
import { DuplicateRequestError } from "../utils/errors.js";

export function buildIdempotencyKey(workflowId: string, inputData: Record<string, unknown>): string {
  const sorted = Object.fromEntries(Object.entries(inputData).sort(([a], [b]) => a.localeCompare(b)));
  const payload = JSON.stringify({ workflowId, inputData: sorted });
  return createHash("sha256").update(payload).digest("hex");
}

export async function checkIdempotency(prisma: PrismaClient, idempotencyKey: string): Promise<void> {
  const existing = await prisma.workflowRequest.findUnique({
    where: { idempotencyKey },
    include: { decision: true, ruleResults: true },
  });
  if (!existing) return;
  if (existing.status === RequestStatus.FAILED) {
    await prisma.workflowRequest.delete({ where: { idempotencyKey } });
    return;
  }

  const ruleResults = existing.ruleResults.map(r => ({
    ruleId: r.ruleId, ruleName: r.ruleName, passed: r.passed, score: r.score,
    maxScore: r.maxScore, message: r.message,
    inputValues: r.inputValues as Record<string, unknown>, evaluatedAt: r.evaluatedAt.toISOString(),
  }));

  const response: WorkflowResponse = {
    requestId: existing.id,
    workflowId: existing.workflowId,
    status: existing.status as RequestStatus,
    idempotent: true,
    createdAt: existing.createdAt.toISOString(),
    updatedAt: existing.updatedAt.toISOString(),
    ...(existing.decision
      ? {
          decision: {
            action: existing.decision.action as DecisionAction,
            totalScore: existing.decision.totalScore,
            maxScore: existing.decision.maxScore,
            scorePercent:
              existing.decision.maxScore > 0
                ? Math.round((existing.decision.totalScore / existing.decision.maxScore) * 10000) / 100
                : 0,
            explanation: existing.decision.explanation,
            decidedAt: existing.decision.decidedAt.toISOString(),
            ruleResults,
          },
        }
      : {}),
  };

  throw new DuplicateRequestError(existing.id, response);
}
