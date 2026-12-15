# PurchaseFlow

**AI-assisted purchasing and approval workflows across organizations.**

PurchaseFlow is a multi-organization purchasing and approval system where conversation is the primary interface and workflows are visible, versioned graphs.

Employees describe what they need. The system handles request creation, approval routing, warehouse stock checks, and purchasing — according to their organization's policies and permissions.

The goal is to combine the flexibility of AI with the reliability of deterministic business systems.

PurchaseFlow has two objectives:

1. Build a useful, realistic purchasing and approval application.
2. Develop and demonstrate practical engineering skills through its implementation, including AI engineering, distributed systems, microservices, event-driven architecture, observability, and performance engineering.

---

## Product concept

PurchaseFlow is built around three ideas.

### 1. Conversation as the interface

Users interact with the system through conversations instead of relying exclusively on conventional navigation.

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
- Execution and business changes are recorded in an audit log, independently of the conversation transcript.

---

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
| Reliability | Audit logs, transactions, background jobs, idempotency |
| Observability | Metrics, distributed tracing, structured logging, dashboards |
| Performance | Load testing, bottleneck analysis, performance optimization |

## Default purchasing workflow

An employee submits a request. Their manager approves it, an expert verifies its category, and the relevant warehouse checks stock.

If goods are unavailable, the appropriate category manager approves the purchase. Higher-value purchases require additional senior approval before procurement.

Each organization can have its own workflow configuration.

---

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

---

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

---

## Architecture

PurchaseFlow evolves incrementally. We deliberately start with a modular monolith and progressively introduce distributed-system architecture.

### Planned stack

| Area | Technology |
|---|---|
| Frontend | Next.js + TypeScript |
| Backend | Python + FastAPI |
| Database | PostgreSQL |
| Vector search | pgvector |
| Caching and background processing | Redis + Python task-processing framework |
| Event messaging | Apache Kafka |
| Local development | Docker Compose / Podman Compose |
| Container orchestration | Kubernetes |
| Metrics | Prometheus |
| Dashboards | Grafana |
| Distributed tracing and instrumentation | OpenTelemetry |
| Performance testing | k6 |
| Automated backend testing | pytest |

Technologies will be introduced when their corresponding engineering milestones are reached. They are part of the planned learning objectives, not a requirement to install everything in the initial setup.

### Architecture evolution

**Stage 1 — Modular monolith**

- Organize the backend by business module / bounded context.
- Apply Clean Architecture boundaries inside modules where appropriate.
- Keep modules independent through explicit interfaces.
- Share application code across tenants while enforcing tenant isolation.
- Use transactions and explicit domain boundaries.

**Stage 2 — Background processing and event-driven architecture**

- Introduce Redis and background task processing.
- Introduce Kafka producers and consumers.
- Learn event-driven communication, event versioning, retries, and dead-letter queues.
- Implement reliable event publishing with the transactional outbox pattern.
- Handle duplicate delivery and idempotent processing.

**Stage 3 — Microservices**

- Extract selected bounded contexts into independently deployable services.
- Establish service ownership and communication contracts.
- Implement inter-service communication through APIs and Kafka events.
- Learn eventual consistency, distributed failure handling, service observability, and independent deployment.
- Compare the operational and architectural trade-offs against the original modular monolith.

**Stage 4 — Production and scaling**

- Containerize and deploy services.
- Introduce Kubernetes for orchestration.
- Implement distributed tracing and operational dashboards.
- Run repeatable load and stress tests using k6.
- Measure bottlenecks, optimize performance, and compare results.

The transition to microservices is an intentional learning milestone. We will not extract services arbitrarily: each extraction must have a meaningful business boundary and demonstrate the problems and trade-offs of distributed architecture.

### Model integration

The application will support multiple LLM providers through a common integration layer.

- Hosted model APIs.
- Locally served models for development and evaluation.
- Model selection based on task requirements.
- Comparison of model quality, latency, and cost.

The application architecture should not depend on a specific model provider.

---

## Engineering and learning objectives

PurchaseFlow is both a product and a hands-on engineering curriculum.

The project should provide practical experience with:

| Engineering area | Concepts to learn and demonstrate |
|---|---|
| Software architecture | DDD, bounded contexts, Clean Architecture, modular monolith |
| Backend engineering | FastAPI, SQLAlchemy, transactions, validation, testing |
| Multi-tenancy | Tenant isolation, RBAC, data-access boundaries |
| AI engineering | LLM integration, structured output, tool calling, RAG, agents |
| Reliability | Idempotency, retries, transactional outbox, failure recovery |
| Distributed systems | Eventual consistency, distributed communication, duplicate delivery |
| Messaging | Kafka producers, consumers, partitions, consumer groups |
| Microservices | Service boundaries, independent deployment, API and event communication |
| Caching and processing | Redis, background jobs, distributed locks |
| Observability | OpenTelemetry, Prometheus, Grafana, distributed tracing |
| Performance engineering | k6, load testing, stress testing, profiling, optimization |
| DevOps | Docker, Compose, Kubernetes, deployment and operational practices |

### Learning through implementation

Each major development phase must produce two outcomes:

1. **Product outcome:** A working capability that can be demonstrated through the application.
2. **Learning outcome:** An engineering concept or technology that can be explained, tested, and demonstrated.

Learning objectives must not be removed simply because a simpler implementation could deliver the product.

The project should demonstrate actual understanding through working implementations, automated tests, architectural decisions, measurements, and technical documentation — not merely technology names in the stack.

---

## Engineering principles

- Deterministic business logic over LLM-generated decisions.
- Explicit permissions and tenant isolation.
- Versioned and validated workflow definitions.
- Reliable transactions and auditability.
- Permission-aware access to organizational knowledge.
- Measurable AI quality, latency, and cost.
- Clear module boundaries and dependency direction.
- Incremental introduction of distributed architecture.
- Automated testing and observable system behavior.
- Measurable performance improvements.
- Runnable, independently testable development milestones.
- Documented architectural decisions and learning outcomes.

---

## Development roadmap

PurchaseFlow is developed through small, independently testable phases.

1. Application foundation, containerized development, and multi-organization architecture.
2. Domain modeling, DDD modules, and Clean Architecture.
3. Conversation foundation and deterministic command engine.
4. Local LLM integration and AI-assisted command processing.
5. Purchasing and approval workflow engine.
6. Dynamic workspace and visual workflow editing.
7. Inventory management and goods issuance.
8. Redis, background processing, and reliable asynchronous operations.
9. Kafka and event-driven architecture.
10. Microservices extraction and distributed-system patterns.
11. RAG and permission-aware organizational knowledge.
12. AI evaluation, model comparison, and Persian language benchmarks.
13. OpenTelemetry, Prometheus, Grafana, and operational observability.
14. k6 performance testing, bottleneck analysis, and optimization.
15. Kubernetes deployment, scaling, and production hardening.

Each phase includes implementation tasks, acceptance criteria, automated tests, a demonstrable UI or operational result, and explicit learning objectives.

See [Development Roadmap](.docs/development-roadmap.md) for the complete implementation plan and milestone details.

---

## Project status

**Concept and initial documentation.**

PurchaseFlow is an independent software engineering project under development.

The goal is to build an AI-assisted purchasing and workflow management system while developing practical skills in AI engineering, backend architecture, distributed systems, microservices, observability, performance engineering, and DevOps.

Implementation milestones will deliver runnable functionality supported by automated tests, measurable results, and documented architectural decisions.