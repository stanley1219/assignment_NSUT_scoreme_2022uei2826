import { RuleType, Operator, StageType } from "../enums/index.js";

// ─── Input Schema Config ───────────────────────────────────────────────────────
// Mirrors the structure of each field entry under `inputSchema:` in workflow YAML.

export interface InputSchemaConfig {
  type: "string" | "number" | "boolean" | "date";
  required: boolean;
  description: string;
  enum?: string[];
  minimum?: number;
  maximum?: number;
}

// ─── Stage Configs (discriminated union on StageType) ─────────────────────────
// Each variant mirrors the corresponding `stages:` entry structure in workflow YAML.

interface BaseStageConfig {
  id: string;
  name: string;
  type: StageType;
  description: string;
}

export interface ValidationStageConfig extends BaseStageConfig {
  type: StageType.VALIDATION;
}

export interface RulesStageConfig extends BaseStageConfig {
  type: StageType.RULES;
  rulesConfigRef: string; // filename under config/rules/, e.g. "loan_rules.yaml"
}

export interface ExternalServiceStageConfig extends BaseStageConfig {
  type: StageType.EXTERNAL_SERVICE;
  serviceName: string;
  failureMode: "continue" | "reject"; // behaviour when all retries are exhausted
  maxRetries: number;
  baseDelayMs: number;
}

export interface DecisionStageConfig extends BaseStageConfig {
  type: StageType.DECISION;
}

export type StageConfig =
  | ValidationStageConfig
  | RulesStageConfig
  | ExternalServiceStageConfig
  | DecisionStageConfig;

// ─── Workflow Config ───────────────────────────────────────────────────────────
// Top-level structure of a workflow YAML file.

export interface WorkflowConfig {
  id: string;
  name: string;
  description: string;
  version: string;
  rulesConfigRef: string; // which rules YAML to load (e.g. "loan_rules.yaml")
  inputSchema: Record<string, InputSchemaConfig>;
  stages: StageConfig[];
}

// ─── Rule Configs (discriminated union on RuleType) ───────────────────────────
// Each variant mirrors the corresponding `rules:` entry structure in rules YAML.

interface BaseRuleConfig {
  id: string;
  name: string;
  type: RuleType;
  description: string;
  weight: number;              // max points this rule contributes to the total score
  required: boolean;           // if true and rule fails → force MANUAL_REVIEW
  forceManualReview?: boolean; // triggers MANUAL_REVIEW regardless of total score
}

export interface ThresholdRuleConfig extends BaseRuleConfig {
  type: RuleType.THRESHOLD;
  field: string;
  operator: Operator;
  value: number;
}

export interface ComputedThresholdRuleConfig extends BaseRuleConfig {
  type: RuleType.COMPUTED_THRESHOLD;
  // Two-field binary expression parsed via safe AST (not dynamic execution).
  // Supported format: "fieldA / fieldB" or "fieldA * fieldB".
  expression: string;
  operator: Operator;
  value: number;
}

export interface CategoricalRuleConfig extends BaseRuleConfig {
  type: RuleType.CATEGORICAL;
  field: string;
  allowedValues: string[];
}

export interface ConditionalRuleConfig extends BaseRuleConfig {
  type: RuleType.CONDITIONAL;
  condition: {
    field: string;
    operator: Operator;
    value: number | string;
  };
  action: "manual_review" | "reject" | "flag";
  flagMessage?: string;
}

export type RuleConfig =
  | ThresholdRuleConfig
  | ComputedThresholdRuleConfig
  | CategoricalRuleConfig
  | ConditionalRuleConfig;

// ─── Decision Strategy Config ─────────────────────────────────────────────────
// Lives at the top of each rules YAML file.

export interface DecisionStrategyConfig {
  autoApproveThreshold: number;  // score% >= this → APPROVE
  autoRejectThreshold: number;   // score% <= this → REJECT
  externalCheckWeight: number;   // points the external service result can contribute
}

// ─── Rules Config ─────────────────────────────────────────────────────────────
// Top-level structure of a rules YAML file.

export interface RulesConfig {
  workflowId: string;
  version: string;
  decisionStrategy: DecisionStrategyConfig;
  rules: RuleConfig[];
}
