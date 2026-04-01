import type { ExternalCheckResult } from "@shared/types";
import type { ExternalServiceResult } from "./external-service.js";

export async function withRetry(
  serviceName: string,
  fn: () => Promise<ExternalServiceResult>,
  maxAttempts = 3,
  baseDelayMs = 100,
): Promise<ExternalCheckResult> {
  let lastError: Error | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await fn();
      return {
        serviceName,
        passed: result.passed,
        attempts: attempt,
        ...(result.responseData ? { responseData: result.responseData } : {}),
      };
    } catch (err) {
      lastError = err as Error;
      if (attempt < maxAttempts) {
        await new Promise<void>(r => setTimeout(r, baseDelayMs * Math.pow(2, attempt - 1)));
      }
    }
  }

  return {
    serviceName,
    passed: false,
    attempts: maxAttempts,
    finalError: lastError?.message ?? "Unknown error",
  };
}
