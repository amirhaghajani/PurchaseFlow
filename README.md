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
| AI | Request drafting, entity resolution, workflow editing |
| Reliability | Audit logs, transactional processing, background jobs |
| Observability | Metrics, tracing, logging, load testing |

## Default purchasing workflow

An employee submits a request. Their manager approves it, an expert verifies its category, and the relevant warehouse checks stock.

If goods are unavailable, the appropriate category manager approves the purchase. Higher-value purchases require additional senior approval before procurement.

Each organization can have its own workflow configuration.

## Architecture

The project evolves incrementally, starting as a modular monolith.

**Planned stack:**

- Frontend: Next.js + TypeScript
- Backend: Python + FastAPI
- Database: PostgreSQL
- Background jobs: Redis + Celery
- Messaging: Kafka
- Infrastructure: Docker Compose / Podman Compose, Kubernetes
- Observability: Prometheus, Grafana, OpenTelemetry
- Performance testing: k6

The architecture will evolve toward independently deployable services when justified by actual requirements.

## Engineering principles

- Deterministic business logic over LLM-generated decisions.
- Explicit permissions and tenant isolation.
- Versioned and validated workflow definitions.
- Reliable transactions and auditability.
- Measurable AI quality and performance.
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
8. Observability, performance testing, and scaling.
9. Kubernetes deployment and production hardening.

See [Development Plan](.docs/purchaseflow-plan.md) for the complete roadmap and implementation details.

## Benchmarks

AI capabilities will be evaluated using reproducible datasets and measurable results.

Planned benchmark suites:

- Command routing and entity resolution (English and Persian).
- Purchase item and quantity extraction.
- Request classification.
- Workflow editing accuracy and safety.
- Deterministic business-question answering.

No benchmark results are published until they have been measured.

## Project status

<em>Concept and initial documentation.</em>

PurchaseFlow is an independent software engineering project under active development.

The system is being built incrementally, with a focus on production-oriented backend architecture, reliable business workflows, AI-assisted interactions, and measurable engineering outcomes.

Each development milestone delivers testable functionality, supported by automated tests and documented architectural decisions.