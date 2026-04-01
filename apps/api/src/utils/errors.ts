import type { WorkflowResponse } from "@shared/types";

// ─── Base ─────────────────────────────────────────────────────────────────────

abstract class AppError extends Error {
  abstract readonly statusCode: number;

  constructor(message: string) {
    super(message);
    this.name = this.constructor.name;
    // Restore prototype chain (required when extending built-ins in TypeScript)
    Object.setPrototypeOf(this, new.target.prototype);
  }

  abstract toJSON(): Record<string, unknown>;
}

// ─── ValidationError ──────────────────────────────────────────────────────────
// Thrown when input data fails schema validation before the pipeline starts.

export class ValidationError extends AppError {
  readonly statusCode = 422 as const;
  readonly field: string;
  readonly value: unknown;

  constructor(field: string, value: unknown, message: string) {
    super(message);
    this.field = field;
    this.value = value;
  }

  toJSON(): Record<string, unknown> {
    return {
      statusCode: this.statusCode,
      error: "Validation Error",
      message: this.message,
      details: { field: this.field, value: this.value },
    };
  }
}

// ─── RuleEvaluationError ──────────────────────────────────────────────────────
// Thrown when the rules engine encounters an unexpected error evaluating a rule.
// Distinct from a rule simply failing (which is a normal outcome, not an error).

export class RuleEvaluationError extends AppError {
  readonly statusCode = 500 as const;
  readonly ruleId: string;

  constructor(ruleId: string, message: string) {
    super(message);
    this.ruleId = ruleId;
  }

  toJSON(): Record<string, unknown> {
    return {
      statusCode: this.statusCode,
      error: "Rule Evaluation Error",
      message: this.message,
      details: { ruleId: this.ruleId },
    };
  }
}

// ─── WorkflowConfigError ──────────────────────────────────────────────────────
// Thrown when a workflow or rules YAML config cannot be found or parsed.

export class WorkflowConfigError extends AppError {
  readonly statusCode = 404 as const;
  readonly workflowId: string;

  constructor(workflowId: string, message: string) {
    super(message);
    this.workflowId = workflowId;
  }

  toJSON(): Record<string, unknown> {
    return {
      statusCode: this.statusCode,
      error: "Workflow Config Not Found",
      message: this.message,
      details: { workflowId: this.workflowId },
    };
  }
}

// ─── ExternalServiceError ─────────────────────────────────────────────────────
// Thrown when an external service call fails. `retryable: true` means the retry
// handler should attempt again; `false` means fail fast (e.g. auth error).

export class ExternalServiceError extends AppError {
  readonly statusCode = 502 as const;
  readonly serviceName: string;
  readonly retryable: boolean;

  constructor(serviceName: string, retryable: boolean, message: string) {
    super(message);
    this.serviceName = serviceName;
    this.retryable = retryable;
  }

  toJSON(): Record<string, unknown> {
    return {
      statusCode: this.statusCode,
      error: "External Service Error",
      message: this.message,
      details: { serviceName: this.serviceName, retryable: this.retryable },
    };
  }
}

// ─── DuplicateRequestError ────────────────────────────────────────────────────
// Thrown (or rather, caught early) when the idempotency check finds an existing
// terminal-state result. statusCode 200 signals this is not a failure — the
// original result is returned as-is.

export class DuplicateRequestError extends AppError {
  readonly statusCode = 200 as const;
  readonly requestId: string;
  readonly originalResult: WorkflowResponse;

  constructor(requestId: string, originalResult: WorkflowResponse) {
    super(`Duplicate request: a result already exists for request ${requestId}`);
    this.requestId = requestId;
    this.originalResult = originalResult;
  }

  toJSON(): Record<string, unknown> {
    return {
      statusCode: this.statusCode,
      error: "Duplicate Request",
      message: this.message,
      details: { requestId: this.requestId, originalResult: this.originalResult },
    };
  }
}

// ─── StateTransitionError ─────────────────────────────────────────────────────
// Thrown by the state machine when an invalid transition is attempted.
// Prevents the pipeline from moving to a state it has no valid path to reach.

export class StateTransitionError extends AppError {
  readonly statusCode = 409 as const;
  readonly currentState: string;
  readonly targetState: string;

  constructor(currentState: string, targetState: string) {
    super(
      `Invalid state transition: cannot move from ${currentState} to ${targetState}`,
    );
    this.currentState = currentState;
    this.targetState = targetState;
  }

  toJSON(): Record<string, unknown> {
    return {
      statusCode: this.statusCode,
      error: "Invalid State Transition",
      message: this.message,
      details: { currentState: this.currentState, targetState: this.targetState },
    };
  }
}

// ─── Type guard ───────────────────────────────────────────────────────────────

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}
