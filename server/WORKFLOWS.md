# HirePilot query planning workflow

The development endpoint runs a compiled [LangGraph.js StateGraph](https://docs.langchain.com/oss/javascript/langgraph/graph-api) synchronously. Each request gets a UUID and isolated in-memory state. Runs are not persisted. Groq plans queries and SearXNG executes them. See [job research](RESEARCH.md) for configuration, diagnostics and Postman steps. No result pages are visited.

## Try it in Postman

1. From server run `npm ci` on a new checkout. Set NODE_ENV=development and MONGODB_URI in server/.env and start `npm run dev`.
2. Use the id returned by a successful POST /api/resume/upload in the same database. This is the resume document's 24-character ObjectId, distinct from the analysis reference and execution ID.
3. Save the ID in a Postman variable named resumeId. Send POST http://localhost:5000/api/agents/run with Body → raw → JSON.

```json
{"resumeId":"{{resumeId}}"}
```

A successful response includes success=true, a new executionId, status=completed, durationMs, completedSteps containing initialize, queryPlanning and jobResearch, retryCount, errors and executionLogs. searchQueries contains 15-25 structured entries per round. Priority 1 is highest. agentStatus reports the planner duration, number of model calls at the planner level, and generated and fallback counts. Status completed means every query uses an accepted AI suggestion, partial means some were replaced, and fallback means the model supplied no usable suggestions. Workflow success means at least one search succeeded. Results are unverified candidates. Each log entry contains a step name, event and UTC timestamp. Each request starts fresh. A recovered execution retains earlier error codes in errors. The HTTP status and final status indicate the outcome.

## State flow

```text
START -> initialize -> queryPlanning -> jobResearch -> END
         (DB retry)      ^                    |
                         +--- up to 2 rounds -+
```

- The controller passes the request body to runWorkflow. Only resumeId is accepted. A malformed request returns 400 before any database read.
- The initialization node uses tools/loadResume.js to fetch the stored preferences and linked ResumeAnalysis.profile. It never requests the PDF or extracted text. It accepts both legacy single selections and the current arrays.
- state/workflowState.js defines StateSchema channels with Zod. Initialization validates the stored profile and selections before adding them to state. The verifiedJobs, recruiterContacts and emailDrafts channels remain empty.
- The router proceeds to queryPlanning after successful initialization and stops on permanent errors. Transient network, topology and server-selection errors go through retry with exponential backoff starting at 200 ms. WORKFLOW_MAX_RETRIES accepts 0–5 retries after the first attempt and defaults to 2. Set 0 to disable retries. Permanent failures include missing resume (404), missing linked analysis (409), invalid stored data (422) and unexpected internal failure (500). Exhausted database retries return 503.
- The planner passes only validated preferences and recognized skill labels to Groq. It asks for role-specific search terms and priorities, checks them locally, and adds source, date and preference constraints in code. At most two planning calls per round are made, with transport retries bounded inside the Groq service. A deterministic template fills missing slots. The response includes the plan. Application logs only contain execution and usage metadata. Keep LangChain verbose debugging and third-party tracing disabled when processing real resumes. Do not log full graph inputs or outputs.
- agents/contracts.js declares input fields and the output channel for each future agent. Future implementations should return only their declared partial state updates. Add an executable node and routing only once its handler exists. No agent placeholders are registered.

## Tests

From server run `node --test test/workflow.test.js test/queryPlanning.test.js`. For live Groq tests set LIVE_PLANNER=1. These tests do not contact public search engines. The test suite uses an isolated temporary database and does not send any resume to a model. The first run may need to download a MongoDB binary.
