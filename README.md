# Resilient Decision System

A production-grade, rules-driven workflow engine that evaluates structured requests (loan applications, insurance claims, employee onboarding) through configurable multi-stage pipelines and returns auditable, explainable decisions.

---

## Tech Stack

| Layer | Technology | Role |
|---|---|---|
| Runtime | Node.js 20+ / TypeScript 5.4 | Language and execution environment |
| API framework | Fastify 4 | HTTP server with plugin architecture |
| ORM | Prisma 5 | Type-safe database client and migrations |
| Database | PostgreSQL 15 | Persistent storage for requests, decisions, audit trail |
| Config format | YAML (js-yaml) | Workflow and rules definitions |
| Monorepo | npm workspaces | Shared types between API and web packages |
| Dev server | tsx watch | Hot-reload TypeScript execution |
| Testing | Vitest + Supertest | Unit and integration tests |

---

## Quick Start

### Prerequisites

- Node.js >= 20
- PostgreSQL running on `localhost:5432`
- A database named `resilient_decision` accessible with user `postgres` / password `postgres`

```bash
createdb -U postgres resilient_decision
```

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

The root `.env` is already populated with defaults. Review and adjust if needed:

```bash
cat .env
```

```
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/resilient_decision"
API_PORT=3001
API_HOST=0.0.0.0
NODE_ENV=development
```

### 3. Run database migrations and generate Prisma client

```bash
cd apps/api
npx prisma migrate deploy
npx prisma generate
cd ../..
```

### 4. Start the API server

```bash
cd apps/api
npm run dev
```

The server starts at `http://localhost:3001`. You should see:

```
{"msg":"Server listening on http://0.0.0.0:3001"}
```

### 5. Verify it is running

```bash
curl http://localhost:3001/api/v1/health
```

---

## API Endpoints

### Health check

```bash
curl http://localhost:3001/api/v1/health
```

```json
{
  "status": "ok",
  "timestamp": "2026-04-01T12:00:00.000Z",
  "database": "connected",
  "uptime": 42
}
```

---

### List available workflows

```bash
curl http://localhost:3001/api/v1/workflows
```

Returns all registered workflows with their ID, name, version, and full input schema.

---

### Submit a workflow request

**Loan approval**

```bash
curl -X POST http://localhost:3001/api/v1/workflow/loan_approval/submit \
  -H "Content-Type: application/json" \
  -d '{
    "inputData": {
      "applicant_name": "Jane Smith",
      "credit_score": 750,
      "annual_income": 150000,
      "loan_amount": 40000,
      "employment_status": "employed"
    }
  }'
```

**Insurance claim**

```bash
curl -X POST http://localhost:3001/api/v1/workflow/claim_processing/submit \
  -H "Content-Type: application/json" \
  -d '{
    "inputData": {
      "claimant_name": "Bob Jones",
      "policy_id": "POL-001",
      "claim_amount": 8500,
      "incident_date": "2026-03-15",
      "policy_status": "active",
      "claim_type": "vehicle"
    }
  }'
```

**Employee onboarding**

```bash
curl -X POST http://localhost:3001/api/v1/workflow/employee_onboarding/submit \
  -H "Content-Type: application/json" \
  -d '{
    "inputData": {
      "employee_name": "Alice Chen",
      "department": "engineering",
      "position_level": "mid",
      "start_date": "2026-05-01",
      "documents_submitted": "id,contract,tax_form",
      "annual_budget_remaining": 200000,
      "annual_salary": 95000
    }
  }'
```

**Response shape**

```json
{
  "requestId": "b486c2f2-...",
  "workflowId": "loan_approval",
  "status": "APPROVED",
  "idempotent": false,
  "decision": {
    "action": "APPROVE",
    "totalScore": 120,
    "maxScore": 120,
    "scorePercent": 100,
    "explanation": "Score: 120/120 (100%). Decision: APPROVED.",
    "decidedAt": "2026-04-01T12:00:00.000Z",
    "ruleResults": [ ... ]
  },
  "createdAt": "2026-04-01T12:00:00.000Z"
}
```

---

### Retrieve request status

```bash
curl http://localhost:3001/api/v1/workflow/loan_approval/status/<requestId>
```

---

### Retrieve full audit trail

```bash
curl http://localhost:3001/api/v1/workflow/loan_approval/audit/<requestId>
```

Returns every state transition, rule evaluation, and external service call in chronological order.

---

### Retrieve decision explanation

```bash
curl http://localhost:3001/api/v1/workflow/loan_approval/explain/<requestId>
```

Returns the complete rule-by-rule breakdown of the decision, including per-rule scores, input values evaluated, and the narrative explanation.

---

### System statistics

```bash
curl http://localhost:3001/api/v1/stats
```

Returns total request counts broken down by workflow and status.

---

## Running Tests

```bash
# From apps/api
cd apps/api
npm test

# Watch mode
npm run test:watch

# Coverage report
npm run test:coverage
```

---

## Adding a New Workflow

Adding a workflow requires three files — no code changes needed.

### Step 1: Create the workflow YAML

Create `apps/api/config/workflows/<your_workflow_id>.yaml`:

```yaml
id: my_workflow
name: My Workflow
description: What this workflow does.
version: "1.0.0"
rulesConfigRef: my_rules.yaml

inputSchema:
  applicant_name:
    type: string
    required: true
    description: Full name of the applicant
  score:
    type: number
    required: true
    description: A numeric score
    minimum: 0
    maximum: 100

stages:
  - id: stage_validation
    name: Input Validation
    type: VALIDATION
    description: Validates required fields.

  - id: stage_rules
    name: Rule Evaluation
    type: RULES
    description: Evaluates business rules.
    rulesConfigRef: my_rules.yaml

  - id: stage_external
    name: External Check
    type: EXTERNAL_SERVICE
    description: Calls external verification service.
    serviceName: my_external_service
    failureMode: continue      # or "reject" to fail the request on service error
    maxRetries: 3
    baseDelayMs: 1000

  - id: stage_decision
    name: Final Decision
    type: DECISION
    description: Aggregates scores into a final decision.
```

### Step 2: Create the rules YAML

Create `apps/api/config/rules/my_rules.yaml`:

```yaml
workflowId: my_workflow
version: "1.0.0"

decisionStrategy:
  autoApproveThreshold: 80   # score% >= 80 → APPROVE
  autoRejectThreshold: 30    # score% <= 30 → REJECT
  externalCheckWeight: 20    # points the external check can contribute

rules:
  - id: rule_minimum_score
    name: Minimum Score
    type: THRESHOLD
    description: Score must be at least 60.
    field: score
    operator: ">="
    value: 60
    weight: 50
    required: true

  - id: rule_name_present
    name: Name Present
    type: THRESHOLD         # use CATEGORICAL for enum checks, COMPUTED_THRESHOLD for ratios
    description: Score must be positive.
    field: score
    operator: ">"
    value: 0
    weight: 30
    required: false
```

**Supported rule types:**

| Type | Use case | Key fields |
|---|---|---|
| `THRESHOLD` | Compare a single numeric field | `field`, `operator`, `value` |
| `COMPUTED_THRESHOLD` | Compare a ratio or product of two fields | `expression` (e.g. `"a / b"`), `operator`, `value` |
| `CATEGORICAL` | Check a field is in an allowed set | `field`, `allowedValues` |
| `CONDITIONAL` | Flag or force manual review when a condition is met | `condition`, `action`, `flagMessage`, `forceManualReview` |

**Supported operators:** `>`, `>=`, `<`, `<=`, `==`, `!=`

### Step 3: Restart the server

The config loader caches YAML on first read. Restart the dev server and the new workflow is immediately available at:

```
POST /api/v1/workflow/my_workflow/submit
GET  /api/v1/workflows
```

No migrations, no code changes, no redeployment of logic.
