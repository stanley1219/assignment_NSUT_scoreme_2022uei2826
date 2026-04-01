import { readFileSync, readdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import yaml from "js-yaml";
import type { WorkflowConfig, RulesConfig } from "@shared/types";
import { WorkflowConfigError } from "../utils/errors.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CONFIG_BASE = resolve(__dirname, "../../config");

const workflowCache = new Map<string, WorkflowConfig>();
const rulesCache = new Map<string, RulesConfig>();

export function loadWorkflow(workflowId: string): WorkflowConfig {
  if (workflowCache.has(workflowId)) return workflowCache.get(workflowId)!;
  try {
    const path = resolve(CONFIG_BASE, "workflows", `${workflowId}.yaml`);
    const config = yaml.load(readFileSync(path, "utf8")) as WorkflowConfig;
    workflowCache.set(workflowId, config);
    return config;
  } catch {
    throw new WorkflowConfigError(workflowId, `Workflow '${workflowId}' not found`);
  }
}

export function loadRules(rulesConfigRef: string): RulesConfig {
  const key = rulesConfigRef.replace(/\.yaml$/, "");
  if (rulesCache.has(key)) return rulesCache.get(key)!;
  try {
    const filename = rulesConfigRef.endsWith(".yaml") ? rulesConfigRef : `${rulesConfigRef}.yaml`;
    const path = resolve(CONFIG_BASE, "rules", filename);
    const config = yaml.load(readFileSync(path, "utf8")) as RulesConfig;
    rulesCache.set(key, config);
    return config;
  } catch {
    throw new WorkflowConfigError(rulesConfigRef, `Rules config '${rulesConfigRef}' not found`);
  }
}

export function listWorkflows(): string[] {
  const dir = resolve(CONFIG_BASE, "workflows");
  return readdirSync(dir)
    .filter(f => f.endsWith(".yaml"))
    .map(f => f.replace(".yaml", ""));
}
