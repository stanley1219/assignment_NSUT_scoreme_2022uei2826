import { RequestStatus, DecisionAction } from "../enums/index.js";
import { DecisionResult, ExternalCheckResult, RuleResult } from "./decision.js";
import { AuditEntry } from "./audit.js";
import { InputSchemaConfig } from "./workflow.js";

// ─── Submit Request ───────────────────────────────────────────────────────────
// Body of POST /api/v1/workflow/:workflowId/submit

export interface SubmitRequest {
  inputData: Record<string, unknown>;
}

// Response from POST /api/v1/workflow/:workflowId/submit
// Synchronous — pipeline runs inline and decision is available immediately.
export interface SubmitResponse {
  requestId: string;
  workflowId: string;
  status: RequestStatus;
  idempotent: boolean;       // true when this is a duplicate returning cached result
  decision?: DecisionResult;
  createdAt: string;
}

// ─── Status Response ──────────────────────────────────────────────────────────
// Response from GET /api/v1/workflow/:workflowId/status/:requestId

export interface StatusResponse {
  requestId: string;
  workflowId: string;
  status: RequestStatus;
  createdAt: string;
  updatedAt: string;
  decision?: {
    action: DecisionAction;
    scorePercent: number;
    explanation: string;
    decidedAt: string;
  };
}

// ─── Decision Response ────────────────────────────────────────────────────────
// Response from GET /api/v1/workflow/:workflowId/explain/:requestId
// Full decision with all rule results and external check details.

export interface DecisionResponse {
  requestId: string;
  workflowId: string;
  status: RequestStatus;
  decision: DecisionResult;
}

// ─── Audit Trail Response ─────────────────────────────────────────────────────
// Response from GET /api/v1/workflow/:workflowId/audit/:requestId

export interface AuditTrailResponse {
  requestId: string;
  workflowId: string;
  status: RequestStatus;
  totalEntries: number;
  entries: AuditEntry[];
}

// ─── Explanation Response ─────────────────────────────────────────────────────
// Response from GET /api/v1/workflow/:workflowId/explain/:requestId
// Intended for human-readable "why was this decision made?" queries.

export interface ExplanationResponse {
  requestId: string;
  workflowId: string;
  decision: DecisionResult;
  ruleResults: RuleResult[];
  externalCheckResult?: ExternalCheckResult;
  explanation: string; // top-level human narrative (mirrors decision.explanation)
}

// ─── Workflow List Response ───────────────────────────────────────────────────
// Response from GET /api/v1/workflows

export interface WorkflowSummary {
  id: string;
  name: string;
  description: string;
  version: string;
  inputSchema: Record<string, InputSchemaConfig>;
}

export interface WorkflowListResponse {
  workflows: WorkflowSummary[];
}

// ─── Stats Response ───────────────────────────────────────────────────────────
// Response from GET /api/v1/stats (dashboard data)

export interface WorkflowStats {
  workflowId: string;
  workflowName: string;
  counts: {
    total: number;
    approved: number;
    rejected: number;
    manual_review: number;
    in_progress: number;
    failed: number;
  };
}

export interface StatsResponse {
  total: number;
  byWorkflow: WorkflowStats[];
  byStatus: Record<string, number>;
}

// ─── Health Response ──────────────────────────────────────────────────────────
// Response from GET /api/v1/health

export interface HealthResponse {
  status: "ok" | "degraded";
  timestamp: string;
  database: "connected" | "disconnected";
  uptime: number; // seconds since process start
}

// ─── Error Response ───────────────────────────────────────────────────────────
// Shape of all 4xx/5xx responses from the API.

export interface ErrorResponse {
  statusCode: number;
  error: string;
  message: string;
  details?: unknown;
}

// ─── Paginated Audit Log ──────────────────────────────────────────────────────
// Response from GET /api/v1/audit (audit viewer page — cross-workflow log)

export interface PaginatedAuditEntry extends AuditEntry {
  workflowId: string;
  requestStatus: RequestStatus;
}

export interface PaginatedAuditResponse {
  entries: PaginatedAuditEntry[];
  total: number;
  page: number;
  pageSize: number;
}
