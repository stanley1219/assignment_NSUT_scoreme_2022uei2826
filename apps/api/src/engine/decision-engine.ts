import { DecisionAction } from "@shared/types";
import type { RulesConfig, DecisionResult, RuleResult, ExternalCheckResult } from "@shared/types";

export function makeDecision(
  rulesConfig: RulesConfig,
  ruleResults: RuleResult[],
  externalCheckResult?: ExternalCheckResult,
): DecisionResult {
  const strategy = rulesConfig.decisionStrategy;

  const rulesScore = ruleResults.reduce((s, r) => s + r.score, 0);
  const rulesMax = ruleResults.reduce((s, r) => s + r.maxScore, 0);

  const externalBonus = externalCheckResult?.passed ? strategy.externalCheckWeight : 0;
  const externalMax = externalCheckResult ? strategy.externalCheckWeight : 0;

  const totalScore = rulesScore + externalBonus;
  const maxScore = rulesMax + externalMax;
  const scorePercent = maxScore > 0 ? Math.round((totalScore / maxScore) * 10000) / 100 : 0;

  // Check override conditions
  const forceManual = rulesConfig.rules.some(
    (rule, i) => rule.forceManualReview === true && ruleResults[i]?.passed === false,
  );
  const requiredFailed = rulesConfig.rules.some(
    (rule, i) => rule.required && ruleResults[i]?.passed === false,
  );

  let action: DecisionAction;
  if (forceManual || requiredFailed) {
    action = DecisionAction.MANUAL_REVIEW;
  } else if (scorePercent >= strategy.autoApproveThreshold) {
    action = DecisionAction.APPROVE;
  } else if (scorePercent <= strategy.autoRejectThreshold) {
    action = DecisionAction.REJECT;
  } else {
    action = DecisionAction.MANUAL_REVIEW;
  }

  const failedNames = ruleResults.filter(r => !r.passed).map(r => r.ruleName);
  const parts = [
    `Score: ${totalScore}/${maxScore} (${scorePercent}%).`,
    action === DecisionAction.APPROVE ? "Decision: APPROVED." :
    action === DecisionAction.REJECT  ? "Decision: REJECTED." :
                                        "Decision: MANUAL REVIEW.",
    failedNames.length > 0 ? `Failed rules: ${failedNames.join(", ")}.` : "",
    externalCheckResult
      ? `External check (${externalCheckResult.serviceName}): ${externalCheckResult.passed ? "passed" : "failed"}.`
      : "",
  ].filter(Boolean);

  return {
    action,
    totalScore,
    maxScore,
    scorePercent,
    explanation: parts.join(" "),
    decidedAt: new Date().toISOString(),
    ruleResults,
    ...(externalCheckResult ? { externalCheckResult } : {}),
  };
}
