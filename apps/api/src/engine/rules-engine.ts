import { RuleType, Operator } from "@shared/types";
import type { RulesConfig, RuleConfig, RuleResult } from "@shared/types";
import { RuleEvaluationError } from "../utils/errors.js";

function preprocessInput(data: Record<string, unknown>): Record<string, unknown> {
  const result = { ...data };
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (typeof result["start_date"] === "string") {
    const d = new Date(result["start_date"]);
    result["days_until_start"] = Math.floor((d.getTime() - today.getTime()) / 86400000);
  }
  if (typeof result["incident_date"] === "string") {
    const d = new Date(result["incident_date"]);
    result["days_since_incident"] = Math.floor((today.getTime() - d.getTime()) / 86400000);
  }
  if (typeof result["documents_submitted"] === "string") {
    const docs = result["documents_submitted"].split(",").map((s: string) => s.trim().toLowerCase());
    result["has_id_document"] = String(docs.includes("id"));
  }
  return result;
}

function evaluateRule(rule: RuleConfig, input: Record<string, unknown>): RuleResult {
  const now = new Date().toISOString();

  switch (rule.type) {
    case RuleType.THRESHOLD: {
      const raw = input[rule.field];
      const val = Number(raw);
      const passed = Operator.evaluate(rule.operator, val, rule.value);
      return {
        ruleId: rule.id, ruleName: rule.name, passed,
        score: passed ? rule.weight : 0, maxScore: rule.weight,
        message: passed
          ? `${rule.field} (${val}) satisfies ${rule.operator} ${rule.value}`
          : `${rule.field} (${val}) does not satisfy ${rule.operator} ${rule.value}`,
        inputValues: { [rule.field]: raw }, evaluatedAt: now,
      };
    }

    case RuleType.COMPUTED_THRESHOLD: {
      const parts = rule.expression.trim().split(/\s*(\/|\*)\s*/);
      if (parts.length !== 3) throw new RuleEvaluationError(rule.id, `Invalid expression: ${rule.expression}`);
      const [fieldA, op, fieldB] = parts as [string, string, string];
      const a = Number(input[fieldA]);
      const b = Number(input[fieldB]);
      if (b === 0) {
        return { ruleId: rule.id, ruleName: rule.name, passed: false, score: 0, maxScore: rule.weight,
          message: `Division by zero: ${fieldB} is 0`, inputValues: { [fieldA]: input[fieldA], [fieldB]: input[fieldB] }, evaluatedAt: now };
      }
      const computed = op === "/" ? a / b : a * b;
      const passed = Operator.evaluate(rule.operator, computed, rule.value);
      return {
        ruleId: rule.id, ruleName: rule.name, passed,
        score: passed ? rule.weight : 0, maxScore: rule.weight,
        message: passed
          ? `${rule.expression} = ${computed.toFixed(2)} satisfies ${rule.operator} ${rule.value}`
          : `${rule.expression} = ${computed.toFixed(2)} does not satisfy ${rule.operator} ${rule.value}`,
        inputValues: { [fieldA]: input[fieldA], [fieldB]: input[fieldB] }, evaluatedAt: now,
      };
    }

    case RuleType.CATEGORICAL: {
      const val = String(input[rule.field]);
      const passed = rule.allowedValues.includes(val);
      return {
        ruleId: rule.id, ruleName: rule.name, passed,
        score: passed ? rule.weight : 0, maxScore: rule.weight,
        message: passed
          ? `${rule.field} '${val}' is allowed`
          : `${rule.field} '${val}' not in [${rule.allowedValues.join(", ")}]`,
        inputValues: { [rule.field]: input[rule.field] }, evaluatedAt: now,
      };
    }

    case RuleType.CONDITIONAL: {
      const raw = input[rule.condition.field];
      const left = typeof rule.condition.value === "number" ? Number(raw) : String(raw);
      const condMet = Operator.evaluate(rule.condition.operator, left, rule.condition.value);
      const passed = !condMet;
      return {
        ruleId: rule.id, ruleName: rule.name, passed,
        score: passed ? rule.weight : 0, maxScore: rule.weight,
        message: condMet ? (rule.flagMessage ?? `Condition triggered: ${rule.action}`) : "Condition not triggered",
        inputValues: { [rule.condition.field]: raw }, evaluatedAt: now,
      };
    }
  }
}

export function runRules(rulesConfig: RulesConfig, inputData: Record<string, unknown>): RuleResult[] {
  const enriched = preprocessInput(inputData);
  const results: RuleResult[] = [];

  for (const rule of rulesConfig.rules) {
    try {
      results.push(evaluateRule(rule, enriched));
    } catch (err) {
      if (err instanceof RuleEvaluationError) throw err;
      throw new RuleEvaluationError(rule.id, `Error evaluating rule '${rule.id}': ${String(err)}`);
    }
  }

  return results;
}
