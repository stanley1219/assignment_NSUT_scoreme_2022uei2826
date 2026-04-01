import { RequestStatus, DecisionAction } from "../enums/index.js";

// ─── Rule Result ──────────────────────────────────────────────────────────────
// Produced by the rules engine for each rule evaluated against a request.

export interface RuleResult {
  ruleId: string;
  ruleName: string;
  passed: boolean;
  score: number;                       // points earned: weight if passed, 0 if failed
  maxScore: number;                    // maximum possible points (= rule weight)
  message: string;                     // human-readable explanation of the outcome
  inputValues: Record<string, unknown>; // field(s) that were actually evaluated
  evaluatedAt: string;                 // ISO 8601 timestamp
}

// ─── External Check Result ────────────────────────────────────────────────────
// Produced by the external service handler after all attempts (success or failure).

export interface ExternalCheckResult {
  serviceName: string;
  passed: boolean;
  attempts: number;              // 1–maxRetries
  finalError?: string;           // populated only if all retries were exhausted
  responseData?: Record<string, unknown>;
}

// ─── Decision Result ──────────────────────────────────────────────────────────
// The output of the decision engine after aggregating all rule and external results.

export interface DecisionResult {
  action: DecisionAction;
  totalScore: number;            // sum of earned scores across all rules
  maxScore: number;              // sum of all rule weights (excludes external check weight)
  scorePercent: number;          // (totalScore / maxScore) * 100, rounded to 2dp
  explanation: string;           // human-readable narrative explaining the decision
  decidedAt: string;             // ISO 8601 timestamp
  ruleResults: RuleResult[];
  externalCheckResult?: ExternalCheckResult;
}

// ─── Workflow Response ────────────────────────────────────────────────────────
// The top-level domain object returned after a workflow run completes.
// This is the canonical shape used internally; api.ts shapes wrap/trim it for HTTP.

export interface WorkflowResponse {
  requestId: string;
  workflowId: string;
  status: RequestStatus;
  idempotent: boolean;    // true if this result was served from the idempotency cache
  decision?: DecisionResult;
  createdAt: string;      // ISO 8601 timestamp
  updatedAt: string;      // ISO 8601 timestamp
}
