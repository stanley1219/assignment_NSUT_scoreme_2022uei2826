export enum RequestStatus {
  RECEIVED = "RECEIVED",
  VALIDATING = "VALIDATING",
  EVALUATING = "EVALUATING",
  DECIDED = "DECIDED",
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
  MANUAL_REVIEW = "MANUAL_REVIEW",
  FAILED = "FAILED",
}

export enum RuleType {
  THRESHOLD = "THRESHOLD",
  COMPUTED_THRESHOLD = "COMPUTED_THRESHOLD",
  CATEGORICAL = "CATEGORICAL",
  CONDITIONAL = "CONDITIONAL",
}

export enum DecisionAction {
  APPROVE = "APPROVE",
  REJECT = "REJECT",
  MANUAL_REVIEW = "MANUAL_REVIEW",
}

export enum StageType {
  VALIDATION = "VALIDATION",
  RULES = "RULES",
  EXTERNAL_SERVICE = "EXTERNAL_SERVICE",
  DECISION = "DECISION",
}

// Operator enum with declaration-merged namespace providing a static evaluate method.
// Uses only safe comparisons — no dynamic code execution.
export enum Operator {
  GT = ">",
  GTE = ">=",
  LT = "<",
  LTE = "<=",
  EQ = "==",
  NEQ = "!=",
}

// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace Operator {
  export function evaluate(
    op: Operator,
    left: number | string,
    right: number | string,
  ): boolean {
    switch (op) {
      case Operator.GT:
        return left > right;
      case Operator.GTE:
        return left >= right;
      case Operator.LT:
        return left < right;
      case Operator.LTE:
        return left <= right;
      case Operator.EQ:
        return left === right;
      case Operator.NEQ:
        return left !== right;
    }
  }
}

export enum AuditAction {
  STATE_TRANSITION = "STATE_TRANSITION",
  RULE_EVALUATED = "RULE_EVALUATED",
  EXTERNAL_SERVICE_CALL = "EXTERNAL_SERVICE_CALL",
  EXTERNAL_SERVICE_RETRY = "EXTERNAL_SERVICE_RETRY",
  EXTERNAL_SERVICE_FAILED = "EXTERNAL_SERVICE_FAILED",
  DECISION_MADE = "DECISION_MADE",
  VALIDATION_FAILED = "VALIDATION_FAILED",
  IDEMPOTENCY_HIT = "IDEMPOTENCY_HIT",
}
