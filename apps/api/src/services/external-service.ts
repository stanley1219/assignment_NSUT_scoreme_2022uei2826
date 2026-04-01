import { ExternalServiceError } from "../utils/errors.js";

export interface ExternalServiceResult {
  passed: boolean;
  responseData?: Record<string, unknown>;
}

export async function callExternalService(serviceName: string): Promise<ExternalServiceResult> {
  await new Promise<void>(r => setTimeout(r, 100));
  if (Math.random() < 0.3) {
    throw new ExternalServiceError(serviceName, true, `${serviceName} returned an error`);
  }
  return { passed: true, responseData: { verified: true, service: serviceName } };
}
