# Architecture

## System Diagram

```
                          ┌─────────────────────────────────────────────────────────────┐
                          │                        API Server (Fastify)                  │
                          │                                                               │
  HTTP Client  ──POST──►  │  ┌──────────────┐    ┌───────────────────────────────────┐  │
                          │  │   Routes     │    │          WorkflowEngine           │  │
                          │  │              │    │                                   │  │
                          │  │  /submit     ├───►│  1. Idempotency check             │  │
                          │  │  /status     │    │  2. Create WorkflowRequest row    │  │
                          │  │  /audit      │    │  3. Stage loop:                   │  │
                          │  │  /explain    │    │     ├─ VALIDATION                 │  │
                          │  │  /workflows  │    │     ├─ RULES (RulesEngine)        │  │
                          │  │  /health     │    │     ├─ EXTERNAL_SERVICE           │  │
                          │  │  /stats      │    │     └─ DECISION (DecisionEngine)  │  │
                          │  └──────────────┘    └───────────┬───────────────────────┘  │
                          │                                  │                           │
                          │  ┌─────────────────────────────┐ │ ┌─────────────────────┐  │
                          │  │       Config Loader          │ │ │     AuditLogger     │  │
                          │  │  (YAML → WorkflowConfig,    │◄┘ │  (append-only log   │  │
                          │  │         RulesConfig)         │   │   of every action)  │  │
                          │  └──────────────┬───────────────┘   └──────────┬──────────┘  │
                          │                 │                              │             │
                          └─────────────────┼──────────────────────────────┼─────────────┘
                                            │                              │
                          ┌─────────────────▼──────────────────────────────▼─────────────┐
                          │                         PostgreSQL                             │
                          │                                                                │
                          │   workflow_requests   rule_results   decisions   audit_entries │
                          └────────────────────────────────────────────────────────────────┘

                          ┌─────────────────────────────────────────┐
                          │          Config directory (YAML)         │
                          │                                          │
                          │  config/workflows/loan_approval.yaml     │
                          │  config/workflows/claim_processing.yaml  │
                          │  config/workflows/employee_onboarding.yaml│
                          │  config/rules/loan_rules.yaml            │
                          │  config/rules/claim_rules.yaml           │
                          │  config/rules/onboarding_rules.yaml      │
                          └─────────────────────────────────────────┘
```

---

## Component Descriptions

### WorkflowEngine (`src/engine/workflow-engine.ts`)

The central orchestrator. Receives `(workflowId, inputData)`, loads the workflow config, runs idempotency checks, persists the request record, and executes each stage in order. Writes state transitions to the database via `StateManager` and logs every action via `AuditLogger`. Returns a `WorkflowResponse` containing the final status and, where applicable, the full `DecisionResult`.

### InputValidator (`src/engine/input-validator.ts`)

Enforces the `inputSchema` declared in the workflow YAML. Checks presence of required fields, numeric range constraints (`minimum`, `maximum`), type coercion, and `enum` membership. Throws `ValidationError` on any violation.

### RulesEngine (`src/engine/rules-engine.ts`)

Evaluates each rule in the `RulesConfig` against the submitted input. Supports four rule types. Performs one preprocessing pass before evaluation to compute derived fields (`days_since_incident`, `days_until_start`, `has_id_document`). Returns an array of `RuleResult` objects — one per rule — each containing whether it passed, the score earned, and a human-readable message.

### DecisionEngine (`src/engine/decision-engine.ts`)

Aggregates `RuleResult[]` and an optional `ExternalCheckResult` into a final `DecisionResult`. Applies override conditions first (forceManualReview, required-rule-failed), then computes `scorePercent` and compares it against `autoApproveThreshold` / `autoRejectThreshold` from the rules config's `decisionStrategy`.

### StateManager (`src/services/state-manager.ts`)

Enforces the valid state transition graph. Throws `StateTransitionError` if an invalid transition is attempted (e.g. jumping from `RECEIVED` to `DECIDED` without going through `VALIDATING` and `EVALUATING`).

### AuditLogger (`src/services/audit-logger.ts`)

Appends an immutable record to `audit_entries` for every significant event: state transitions, individual rule evaluations, external service calls and retries, and the final decision. Provides `getTrail(requestId)` for audit retrieval.

### IdempotencyService (`src/services/idempotency.ts`)

Computes a SHA-256 hash of `(workflowId, sorted inputData)` before processing. If a non-failed record already exists for that key, the original result is returned immediately without re-running the pipeline. Failed records are deleted so the request can be retried fresh.

### RetryHandler (`src/services/retry-handler.ts`)

Wraps external service calls with exponential backoff (`baseDelayMs * 2^(attempt-1)`). Exhausts all retries before returning a failed `ExternalCheckResult`. Never throws — the workflow engine decides what to do with a failed result based on the stage's `failureMode`.

### ConfigLoader (`src/config/loader.ts`)

Reads YAML files from `config/workflows/` and `config/rules/` at first access and caches the parsed result in memory for the lifetime of the process. Throws `WorkflowConfigError` for missing or unparseable files.

---

## Request Lifecycle

```
POST /api/v1/workflow/:workflowId/submit
         │
         ▼
   Load WorkflowConfig from cache (or YAML file)
         │
         ▼
   Compute SHA-256 idempotency key from (workflowId + inputData)
         │
         ├─ key exists + status != FAILED ──► return cached WorkflowResponse (idempotent: true)
         │
         ├─ key exists + status == FAILED ──► delete stale record, continue
         │
         ▼
   INSERT workflow_requests (status: RECEIVED)
         │
         ▼
   ┌─────────────────────────────────────────────────┐
   │  Stage loop (ordered by workflow YAML)           │
   │                                                  │
   │  VALIDATION ──► validateInput()                  │
   │     └─ throws ValidationError on failure         │
   │                                                  │
   │  RULES ──► loadRules() → runRules()              │
   │     └─ INSERT rule_results (one row per rule)    │
   │                                                  │
   │  EXTERNAL_SERVICE ──► withRetry(callExternal())  │
   │     └─ if failureMode=reject + all retries fail  │
   │           → UPDATE status=FAILED, return early   │
   │                                                  │
   │  DECISION ──► makeDecision()                     │
   │     └─ INSERT decisions                          │
   │     └─ UPDATE status → APPROVED/REJECTED/        │
   │                        MANUAL_REVIEW             │
   └─────────────────────────────────────────────────┘
         │
         ▼
   Return WorkflowResponse with full DecisionResult
```

Every stage transition writes to `audit_entries` before and after.

---

## State Machine

```
                  ┌──────────┐
    (request in)  │ RECEIVED │
                  └────┬─────┘
                       │ VALIDATION stage starts
                       ▼
                 ┌────────────┐
                 │ VALIDATING │
                 └─────┬──────┘
                       │ RULES stage starts
                       ▼
                 ┌────────────┐
                 │ EVALUATING │
                 └─────┬──────┘
                       │ DECISION stage starts
                       ▼
                  ┌─────────┐
                  │ DECIDED │
                  └────┬────┘
                       │
          ┌────────────┼────────────┐
          ▼            ▼            ▼
      ┌────────┐  ┌──────────┐  ┌───────────────┐
      │APPROVED│  │ REJECTED │  │ MANUAL_REVIEW │
      └────────┘  └──────────┘  └───────────────┘

  Any stage can transition sideways to:
          ▼
       ┌────────┐
       │ FAILED │  (unhandled exception, or EXTERNAL_SERVICE
       └────────┘   with failureMode: reject after all retries)
```

Terminal states: `APPROVED`, `REJECTED`, `MANUAL_REVIEW`, `FAILED`.

Invalid transitions throw `StateTransitionError` (HTTP 409) and are recorded in the audit trail.

---

## Design Decisions

### Fastify over Express

Fastify's plugin system with `fastify-plugin` allows `prisma` and `loadWorkflow` to be decorated onto the app instance and fully typed via module augmentation. Built-in schema validation, serialization, and structured JSON logging (pino) remove boilerplate. The async lifecycle hooks (`onClose`) make graceful shutdown of the Prisma connection straightforward.

### PostgreSQL over a document store

The data has clear relational structure: one `WorkflowRequest` owns many `RuleResult` rows and one `Decision`. Joining across them for audit trails and explanation endpoints is natural SQL. PostgreSQL's `JSONB` columns are used where structure is genuinely variable (`inputData`, `inputValues`, `details`) — combining relational integrity with document flexibility.

### Prisma as the ORM

Prisma generates a fully-typed client from the schema, eliminating a class of runtime errors. The migration system produces versioned SQL that can be applied deterministically to any environment. The schema serves as the single source of truth for both the database shape and the TypeScript types.

### YAML for workflow and rules configuration

Business rules change more frequently than code. Keeping them in YAML means a product manager or analyst can modify thresholds, add rules, or create new workflows without touching TypeScript. The config loader validates the parsed YAML against the TypeScript interfaces at runtime. A restart picks up changes; no recompilation or redeployment of logic is needed.

### Idempotency via content hash

Using SHA-256 of `(workflowId, sorted inputData)` means the same logical request always produces the same key regardless of submission order of JSON keys. Clients can safely retry on network failure without risking duplicate records. Failed records are excluded from the idempotency cache so transient errors don't permanently block re-submission of a valid request.

### Separate rules and workflow YAMLs

Workflow YAMLs define the stage pipeline (what happens and in what order). Rules YAMLs define the scoring logic (how to evaluate input). This separation means a single rules config can be referenced by multiple workflows, and the decision strategy (thresholds, external weight) lives alongside the rules it governs.

---

## Failure Modes

| Failure | Behaviour | HTTP status | Retryable |
|---|---|---|---|
| Missing required input field | `ValidationError` thrown in VALIDATION stage | 422 | Yes — fix input and resubmit |
| Input out of range or wrong enum | `ValidationError` thrown in VALIDATION stage | 422 | Yes — fix input and resubmit |
| Rule evaluation error (bad expression) | `RuleEvaluationError` thrown, request marked FAILED | 500 | Yes — after config fix |
| Workflow YAML not found | `WorkflowConfigError` thrown before any DB write | 404 | No |
| External service fails all retries, `failureMode: continue` | `ExternalCheckResult.passed = false`, pipeline continues, result counts against score | 201 | No — treated as data |
| External service fails all retries, `failureMode: reject` | Request marked FAILED, early return | 200/201 | Yes — after service recovery |
| Invalid state transition | `StateTransitionError` thrown, request marked FAILED | 409 | No — indicates bug |
| Duplicate request (idempotency hit) | Cached result returned immediately | 200 | N/A |
| Failed record re-submitted | Stale record deleted, pipeline runs fresh | 201 | Yes — automatic |
| Database unreachable at startup | Prisma `$connect()` throws, server exits | — | Yes — restart when DB ready |
| Database unreachable mid-request | Prisma query throws, request marked FAILED (best-effort) | 500 | Yes — after DB recovery |

---

## Scaling Considerations

**Horizontal scaling**

The API server is stateless beyond the in-process YAML config cache. Multiple instances can run behind a load balancer sharing the same PostgreSQL database. The idempotency key is computed deterministically from the request content, so concurrent submissions of the same request from different instances both attempt to `INSERT` with the same unique `idempotency_key` — one succeeds, the other hits a unique-constraint error. The retry-on-conflict path handles this cleanly.

**Config cache**

The in-memory YAML cache is per-process. In a multi-instance deployment, a config change requires a rolling restart. For dynamic config updates without restarts, the cache would need to be moved to a shared store (Redis, database table) or the loader would need a TTL-based invalidation strategy.

**Database bottlenecks**

Each workflow submission makes roughly 5–10 sequential database writes (request create, status updates, rule results, decision). For high-throughput scenarios, this can be batched: all rule results in one `createMany`, audit entries buffered and flushed asynchronously. The `workflow_id`, `status`, and composite `(workflow_id, status)` indexes on `workflow_requests` support the stats aggregation queries.

**External service latency**

External service calls block the request handler. At high volume, slow or flaky services will exhaust the connection pool. Moving external calls to a background job queue (e.g. BullMQ) with webhook or polling completion would decouple latency from the HTTP response time, at the cost of making the API asynchronous.

**Read replicas**

The `/status`, `/audit`, `/explain`, and `/stats` endpoints are read-only. Routing these to a PostgreSQL read replica removes load from the primary and isolates write-path latency.
