# PurchaseFlow

**AI-assisted purchase requests across organizations.**

PurchaseFlow is a multi-organization purchasing and approval system where conversation is the primary interface and workflows are visible, versioned graphs.

Employees describe what they need. The system handles request creation, approval routing, warehouse stock checks, and purchasing — according to their organization's policies and permissions.

The goal is to combine the flexibility of AI with the reliability of deterministic business systems.

## Product concept

PurchaseFlow is built around three ideas:

### 1. Conversation as the interface

Users interact with the system through chat instead of navigating conventional pages.

- Every conversation has its own context and history.
- Users can keep multiple conversations open in separate tabs.
- Results appear in a workspace alongside the conversation.
- Text commands and UI actions use the same backend command engine.
- Long-term user preferences can be remembered across conversations.

### 2. Workflows as living graphs

Approval workflows are reusable, versioned graphs assigned to each organization and request category.

- Organizations can have different approval policies.
- Workflows support branches, conditions, and approval thresholds.
- AI can propose workflow changes through natural language.
- Changes are validated and previewed before explicit publication.
- Existing requests remain attached to their original workflow version.

### 3. AI-assisted, deterministic execution

AI helps users express their intentions, but business-critical decisions remain in the backend.

- Known commands are handled without an LLM.
- AI handles unfamiliar or complex natural-language requests.
- Permissions are checked before execution.
- Financial calculations, stock quantities, and approval decisions are deterministic.
- Write operations require explicit confirmation.
- Execution and business changes are recorded in an audit log.

## Core capabilities

| Area | Capabilities |
|---|---|
| Organizations | Multi-tenancy, organizational hierarchy, assignments |
| Permissions | Role-based access, organization-scoped permissions |
| Conversations | Multiple conversations, contextual references, persistent preferences |
| Commands | English and Persian, deterministic routing, AI fallback |
| Purchasing | Purchase requests, stock checks, goods issuance |
| Workflows | Versioned graphs, conditions, branches, approval routing |
| AI | Request drafting, entity resolution, workflow editing, tool calling |
| Knowledge | Document ingestion, semantic search, permission-aware retrieval, source-grounded answers |
| Reliability | Audit logs, transactional processing, background jobs |
| Observability | Metrics, tracing, logging, load testing |

## Default purchasing workflow

An employee submits a request. Their manager approves it, an expert verifies its category, and the relevant warehouse checks stock.

If goods are unavailable, the appropriate category manager approves the purchase. Higher-value purchases require additional senior approval before procurement.

Each organization can have its own workflow configuration.

## AI and knowledge capabilities

AI capabilities are designed around structured outputs, controlled execution, and measurable quality.

### Natural-language understanding

- Intent detection and command routing.
- Entity extraction and resolution.
- Purchase request drafting and classification.
- English and Persian language support.
- Persian number, date, and quantity normalization.
- Mixed Persian-English input handling.

### Tool calling and agent workflows

- Structured tool definitions and argument validation.
- Permission checks before tool execution.
- Controlled multi-step workflows.
- Explicit confirmation for business-critical write operations.
- Execution results returned to the conversation as structured context.

### Retrieval-augmented generation (RAG)

Organizations can make their internal documents available to authorized users through natural-language conversations.

- Document ingestion and processing.
- Semantic search over organizational knowledge.
- Permission-aware retrieval based on user and organizational access.
- Answers grounded in retrieved documents.
- References to source documents for verification.

Retrieved information provides context to the AI; it does not override organizational permissions or deterministic business rules.

## AI evaluation and benchmarks

AI capabilities will be evaluated using reproducible datasets and measurable results.

Planned benchmark suites:

- Command routing and intent detection.
- Entity resolution and extraction.
- Purchase item, quantity, and date extraction.
- Request classification.
- Retrieval quality and answer faithfulness.
- Tool selection, argument accuracy, and execution correctness.
- Workflow editing accuracy and safety.
- Persian and English performance.
- Model comparison across quality, latency, and token cost.

Evaluation will include regression tests to detect quality changes when prompts, models, or application logic are modified.

No benchmark results are published until they have been measured.

## Architecture

The project evolves incrementally, starting as a modular monolith.

**Planned stack:**

- Frontend: Next.js + TypeScript
- Backend: Python + FastAPI
- Database: PostgreSQL
- Vector search: pgvector
- Background jobs: Redis + a Python task-processing framework
- Messaging: Kafka
- Infrastructure: Docker Compose / Podman Compose, Kubernetes
- Observability: Prometheus, Grafana, OpenTelemetry
- Performance testing: k6

### Model integration

The application will support multiple LLM providers through a common integration layer.

- Hosted model APIs.
- Locally served models for development and evaluation.
- Model selection based on task requirements.
- Comparison of model quality, latency, and cost.

The application architecture should not depend on a specific model provider.

The architecture will evolve toward independently deployable services when justified by actual requirements.

## Engineering principles

- Deterministic business logic over LLM-generated decisions.
- Explicit permissions and tenant isolation.
- Versioned and validated workflow definitions.
- Reliable transactions and auditability.
- Permission-aware access to organizational knowledge.
- Measurable AI quality, latency, and cost.
- Incremental development with runnable, testable milestones.

## Development roadmap

PurchaseFlow is developed through small, independently testable phases.

1. Foundation and multi-organization architecture.
2. Deterministic command engine.
3. Purchasing and approval workflow engine.
4. AI-assisted request processing.
5. Visual workflow editing and AI-generated proposals.
6. Inventory management and goods issuance.
7. Background processing and event-driven architecture.
8. RAG and permission-aware organizational knowledge.
9. AI evaluation, model comparison, and Persian language benchmarks.
10. Observability, performance testing, and scaling.
11. Kubernetes deployment and production hardening.

See [Development Plan](.docs/purchaseflow-plan.md) for the complete roadmap and implementation details.

## Project status

**Concept and initial documentation.**

PurchaseFlow is an independent software engineering project under development planning.

The goal is to build an AI-assisted purchasing and workflow management system, focusing on reliable backend architecture, deterministic business logic, safe AI integration, and measurable engineering outcomes.

Implementation milestones will deliver runnable functionality supported by automated tests and documented architectural decisions.