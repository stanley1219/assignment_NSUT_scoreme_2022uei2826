import { AuditAction } from "../enums/index.js";

// ─── Audit Entry ──────────────────────────────────────────────────────────────
// One record in the immutable audit log. Every meaningful action in the system
// — state transitions, rule evaluations, external calls, decisions — produces one.

export interface AuditEntry {
  id: string;
  requestId: string;
  stageId: string;       // which pipeline stage generated this entry
  action: AuditAction;
  oldState?: string;     // set for STATE_TRANSITION actions
  newState?: string;     // set for STATE_TRANSITION actions
  details?: Record<string, unknown>; // action-specific payload (rule name, score, etc.)
  timestamp: string;     // ISO 8601 timestamp
}
