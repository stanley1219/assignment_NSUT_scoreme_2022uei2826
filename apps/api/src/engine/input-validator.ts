import type { WorkflowConfig } from "@shared/types";
import { ValidationError } from "../utils/errors.js";

export function validateInput(config: WorkflowConfig, inputData: Record<string, unknown>): void {
  for (const [field, schema] of Object.entries(config.inputSchema)) {
    const value = inputData[field];

    if (schema.required && (value === undefined || value === null || value === "")) {
      throw new ValidationError(field, value, `Field '${field}' is required`);
    }
    if (value === undefined || value === null) continue;

    if (schema.type === "number") {
      const num = Number(value);
      if (isNaN(num)) {
        throw new ValidationError(field, value, `Field '${field}' must be a number`);
      }
      if (schema.minimum !== undefined && num < schema.minimum) {
        throw new ValidationError(field, value, `Field '${field}' must be >= ${schema.minimum}`);
      }
      if (schema.maximum !== undefined && num > schema.maximum) {
        throw new ValidationError(field, value, `Field '${field}' must be <= ${schema.maximum}`);
      }
    }

    if (schema.type === "string" && typeof value !== "string") {
      throw new ValidationError(field, value, `Field '${field}' must be a string`);
    }

    if (schema.enum && !schema.enum.includes(String(value))) {
      throw new ValidationError(field, value, `Field '${field}' must be one of: ${schema.enum.join(", ")}`);
    }
  }
}
