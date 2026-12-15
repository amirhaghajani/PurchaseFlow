# PurchaseFlow — Development Roadmap

## Purpose

Build PurchaseFlow incrementally through small, independently testable deliverables.

PurchaseFlow has two objectives:

1. **Build a useful product:** A multi-organization purchasing and approval system where conversation is the primary interface.
2. **Build practical engineering expertise:** Learn and demonstrate modern backend architecture, AI engineering, distributed systems, messaging, observability, performance engineering, and deployment through a real application.

Every milestone must have both:

- **Product outcome:** A usable capability that moves PurchaseFlow forward.
- **Learning outcome:** An engineering concept or technology that we implement and understand through practical work.

Every deliverable should produce something we can run, interact with, and verify through the UI or automated tests.

We prioritize working functionality over infrastructure for its own sake, but we will deliberately introduce important engineering technologies at the appropriate stages.

---

## Architectural Principles

### 1. Modular Monolith First

Start with one deployable backend application organized around business modules (DDD bounded contexts).

Each module owns its business responsibilities and exposes explicit interfaces to other modules.

Suggested initial structure:

```text
backend/
└── src/
    └── purchaseflow/
        ├── organizations/
        │   ├── domain/
        │   ├── application/
        │   ├── infrastructure/
        │   └── presentation/
        ├── conversations/
        │   ├── domain/
        │   ├── application/
        │   ├── infrastructure/
        │   └── presentation/
        ├── workflows/
        │   ├── domain/
        │   ├── application/
        │   ├── infrastructure/
        │   └── presentation/
        ├── purchasing/
        │   ├── domain/
        │   ├── application/
        │   ├── infrastructure/
        │   └── presentation/
        └── shared/
            ├── domain/
            └── infrastructure/
```

Not every module needs all four layers immediately. Introduce folders and abstractions when the module requires them.

**Important rules:**

- Organize code by business capability, not by tenant.
- All organizations share the same application code and domain logic.
- Organization-specific policies, settings, and data are tenant-scoped.
- Enforce tenant isolation at application and data-access boundaries.
- Keep module dependencies explicit.
- Avoid direct access to another module's internal implementation.
- Apply Clean Architecture boundaries where they provide meaningful separation.
- Keep domain rules independent of frameworks and infrastructure where practical.

DDD bounded contexts are logical business boundaries. They do not automatically need to become separate deployable services.

### 2. Microservices as a Planned Learning Stage

We start with a modular monolith, but microservices are an intentional part of this project's engineering roadmap.

When the core application is sufficiently developed, we will extract at least one meaningful bounded context into a separate service.

The extraction must teach us:

- Service boundaries and ownership.
- Independent deployment.
- API and event contracts.
- Independent data ownership.
- Network communication and failure handling.
- Eventual consistency.
- Distributed tracing.
- Service-level testing and monitoring.

We must not split the application into arbitrary services just to claim that it uses microservices.

The extraction should preserve real business behavior and demonstrate the trade-offs of distributed architecture.

### 3. AI-Assisted, Deterministic Execution

- The LLM interprets natural-language requests and assists users.
- Backend code validates and executes business operations.
- Financial calculations, stock quantities, permissions, and approval decisions are deterministic.
- UI actions and AI-generated commands use the same application command handlers.
- Sensitive write operations require confirmation where appropriate.
- The LLM must not directly access the database or execute arbitrary business operations.
- AI tools must have explicit contracts and authorization rules.

### 4. Security and Multi-Tenancy

- Every organization has isolated business data.
- Authorization is enforced by the backend, not trusted to the frontend or LLM.
- Every data-access path must respect the current tenant context.
- Business operations are auditable.
- Conversation history is not a substitute for an audit log.
- Background jobs and event consumers must preserve tenant context and authorization assumptions.

### 5. Containerized Development

Use Docker Compose as the standard local development entry point.

Initially, Compose will manage:

- Next.js frontend.
- FastAPI backend.
- PostgreSQL database.

Additional infrastructure will be introduced as the project grows.

Development environment requirements:

- Frontend and backend have their own Dockerfiles.
- PostgreSQL uses a persistent volume.
- Configuration is provided through environment variables.
- Secrets are not committed to Git.
- Services have appropriate health checks.
- Containers communicate through the Compose network.
- Keep the setup portable to Podman Compose where practical.

Ollama initially remains on the existing development machine. The backend container connects to it through its configured host address.

Later, Compose can include infrastructure such as Redis, Kafka, Prometheus, Grafana, and an OpenTelemetry Collector.

### 6. Testing and Code Quality

- Unit tests for domain rules.
- Integration tests for database and infrastructure interactions.
- API tests for application behavior and authorization.
- UI tests for important user workflows.
- Contract tests for communication between modules and services where appropriate.
- Tests for retries, duplicate messages, and failure recovery.
- Architecture and code reviews as the project grows.
- Avoid introducing abstractions without a real requirement.

---

# Development Milestones

Each numbered item is a separate deliverable. We will define detailed requirements and acceptance criteria before implementation.

A milestone is not complete merely because its code exists. We must verify its behavior.

## Milestone 01 — Application Foundation and Development Environment

### Product deliverables

1. Create the Next.js frontend.
2. Create the FastAPI backend.
3. Build the initial PurchaseFlow application shell.
4. Implement the conversation and workspace layout.
5. Create Dockerfiles for frontend and backend.
6. Create `compose.yaml` for frontend, backend, and PostgreSQL.
7. Configure persistent PostgreSQL storage.
8. Establish frontend-to-backend connectivity.
9. Add a backend health endpoint and service health checks.
10. Configure environment variables.
11. Verify the complete environment through the browser.

### Engineering learning

- Docker and container fundamentals.
- Dockerfiles and Compose.
- Container networking.
- Environment-based configuration.
- Persistent volumes.
- Basic application health checks.
- Development environment portability.

**Product outcome:** We can start the entire application with Compose and interact with its initial UI.

**Learning outcome:** We understand how to run a multi-container application and how its services communicate.

## Milestone 02 — Domain Modeling, DDD, and Multi-Tenancy

### Product deliverables

1. Identify the initial business modules and their responsibilities.
2. Define the Organization domain model.
3. Define organization membership.
4. Implement organization creation.
5. Implement membership management.
6. Introduce tenant context into application requests.
7. Implement tenant-aware database access.
8. Add initial role and permission concepts.
9. Ensure one organization cannot access another organization's data.
10. Add tests for tenant isolation.

### Engineering learning

- Domain-Driven Design.
- Bounded contexts and business modules.
- Entities, value objects, and domain services.
- Clean Architecture.
- Dependency direction and explicit interfaces.
- Multi-tenant application design.
- Database transaction boundaries.
- Authorization and tenant isolation.

**Product outcome:** PurchaseFlow has a working organizational foundation with isolated organization data.

**Learning outcome:** We understand how to organize a real business application using DDD and Clean Architecture without creating unnecessary abstractions.

## Milestone 03 — Conversation Foundation and Deterministic Command Engine

### Product deliverables

1. Define the Conversation domain model.
2. Implement conversation creation.
3. Persist conversations in PostgreSQL.
4. Implement message submission.
5. Persist conversation messages.
6. Display conversation history.
7. Implement conversation switching.
8. Start a new conversation without destroying existing conversations.
9. Define command and response contracts.
10. Implement the backend command-handling pipeline.
11. Implement navigation through UI buttons.
12. Implement a deterministic text command such as `/organizations`.
13. Render the organizations workspace.
14. Preserve the current conversation when navigating.
15. Ensure UI actions and text commands converge on the same application handlers.

### Engineering learning

- Application services and command handlers.
- Request and response contracts.
- Separation of input handling from business execution.
- Persistent conversation state.
- API design.
- Frontend/backend responsibilities.
- Deterministic execution without an LLM.

**Product outcome:** Users can create conversations, switch between them, and navigate through PurchaseFlow using UI actions or supported text commands.

**Learning outcome:** We understand how to build a command-driven application in which different input methods use the same backend execution pipeline.

## Milestone 04 — Local LLM Integration and AI-Assisted Commands

### Product deliverables

1. Define the LLM provider interface.
2. Integrate the backend with local Ollama.
3. Implement ordinary conversational responses.
4. Add streaming responses.
5. Provide conversation history as model context.
6. Implement input classification.
7. Recognize natural-language intents.
8. Convert recognized intents into structured commands.
9. Validate and authorize commands before execution.
10. Handle ambiguous requests and request clarification when needed.
11. Support tool calling with explicit contracts.
12. Require confirmation for appropriate sensitive operations.

Voice interaction can be added as an extension after the typed-message pipeline is stable:

13. Implement browser microphone input.
14. Integrate speech-to-text.
15. Send recognized speech through the existing message-processing pipeline.

Text-to-speech can be considered later.

### Engineering learning

- LLM provider abstraction.
- Model integration and streaming.
- Conversation context management.
- Intent recognition.
- Structured outputs.
- Tool calling.
- AI application security.
- Validation and authorization of model-generated commands.
- Handling model uncertainty and ambiguous input.

**Product outcome:** Users can interact naturally with PurchaseFlow, and AI can assist with navigation and controlled business operations.

**Learning outcome:** We understand how to integrate an LLM into a backend application without giving the model control over business execution.

## Milestone 05 — Purchasing and Approval Workflow Engine

### Product deliverables

1. Define the PurchaseRequest domain model.
2. Implement purchasing request creation.
3. Implement request status and lifecycle.
4. Define workflow models.
5. Implement workflow definitions.
6. Implement workflow versioning.
7. Define approval steps.
8. Implement conditional transitions.
9. Implement organization-specific purchasing policies.
10. Implement approval assignment.
11. Implement approval and rejection.
12. Record workflow execution history.
13. Pin active requests to the workflow version they started with.
14. Expose purchasing and approval operations through the conversation interface.
15. Add authorization and domain tests.

### Engineering learning

- DDD aggregate design.
- Domain invariants.
- State transitions and state machines.
- Workflow engines.
- Versioned business definitions.
- Transaction boundaries.
- Concurrency and consistency.
- Audit history.
- Business rules versus AI interpretation.

**Product outcome:** Employees can create purchasing requests and move them through organization-specific approval workflows.

**Learning outcome:** We understand how to model and execute complex business processes with explicit domain rules and versioned workflows.

## Milestone 06 — Dynamic Workspace and Visual Workflow Editing

### Product deliverables

1. Define the workspace component contract.
2. Create a registry of approved frontend component types.
3. Implement API-backed data tables.
4. Implement loading, empty, and error states.
5. Implement basic table interactions.
6. Implement API-backed charts.
7. Implement forms and detail views.
8. Support structured workspace responses from the backend.
9. Validate component definitions before rendering.
10. Build a visual workflow representation.
11. Display workflow versions and transitions.
12. Implement workflow editing.
13. Validate and preview workflow changes before publishing.
14. Preserve the original version for in-flight requests.

Initial component types:

- `data_table`
- `chart`
- `form`
- `detail_view`
- `summary`

Component definitions and their data must be separate. The frontend renders approved component definitions and retrieves data from authorized backend endpoints.

### Engineering learning

- Data-driven UI architecture.
- Component registries.
- API-backed frontend components.
- Separation of presentation and business data.
- Workflow visualization.
- Versioned configuration.
- Validation of user-defined workflows.
- Secure dynamic interfaces.

**Product outcome:** The conversation can direct users to dynamic workspaces, and administrators can manage workflows visually.

**Learning outcome:** We understand how to build a controlled dynamic UI without allowing the LLM to generate executable frontend code.

## Milestone 07 — Inventory Management and Goods Issuance

### Product deliverables

1. Define inventory and warehouse domain models.
2. Implement warehouse management.
3. Define stock items and quantities.
4. Implement stock receipts.
5. Implement stock adjustments.
6. Implement stock availability checks.
7. Connect purchasing requests with inventory checks.
8. Implement reservation of available stock where required.
9. Implement goods issuance.
10. Track stock movements.
11. Add concurrency protection for stock updates.
12. Expose inventory information through the workspace and conversation.

### Engineering learning

- Inventory domain modeling.
- Transactional consistency.
- Concurrent updates.
- Database locking and isolation.
- Idempotent business operations.
- Stock movement history.
- Integration between bounded contexts.

**Product outcome:** PurchaseFlow can check stock availability, manage inventory, and issue goods.

**Learning outcome:** We understand how to maintain consistent business data when multiple users or operations can modify the same resources.

## Milestone 08 — Redis and Background Processing

### Product deliverables

1. Identify operations that should not block an HTTP request.
2. Introduce Redis through Compose.
3. Select and integrate a Python background-processing framework.
4. Implement background job submission.
5. Implement job status tracking.
6. Move an appropriate long-running operation into background processing.
7. Implement retry policies.
8. Handle failed jobs.
9. Make job execution safe against duplicate attempts.
10. Introduce caching for an appropriate read-heavy use case.
11. Measure cache effectiveness.
12. Add tests for job failure and recovery.

### Engineering learning

- Redis data structures and use cases.
- Background job processing.
- Queues and workers.
- Retry strategies and backoff.
- Idempotency.
- Cache invalidation.
- Job lifecycle and failure handling.
- Difference between a cache, a queue, and a durable business record.

**Product outcome:** Long-running operations can execute asynchronously without blocking the user interface.

**Learning outcome:** We understand background processing, caching, retries, and the reliability problems that appear when work is performed outside an HTTP request.

## Milestone 09 — Kafka and Event-Driven Architecture

### Product deliverables

1. Introduce Kafka through Compose.
2. Understand topics, partitions, offsets, and consumer groups.
3. Identify meaningful business events.
4. Define event contracts.
5. Publish a business event after a successful operation.
6. Implement an event consumer.
7. Introduce the transactional outbox pattern.
8. Ensure events are not lost between database commits and publication.
9. Handle duplicate event delivery.
10. Implement idempotent consumers.
11. Handle consumer failures and retries.
12. Introduce a dead-letter strategy.
13. Handle event schema evolution.
14. Demonstrate communication between independent application components through events.

Example business events:

- `PurchaseRequestCreated`
- `PurchaseRequestApproved`
- `PurchaseRequestRejected`
- `StockReserved`
- `GoodsIssued`

### Engineering learning

- Event-driven architecture.
- Kafka topics and partitions.
- Consumer groups and offsets.
- At-least-once delivery.
- Transactional outbox.
- Idempotent consumers.
- Duplicate delivery.
- Retry and dead-letter handling.
- Event versioning.
- Eventual consistency.

**Product outcome:** Important business operations can reliably trigger asynchronous processes and notifications.

**Learning outcome:** We understand how event-driven systems work and how to handle message delivery, duplicate processing, and failure recovery.

## Milestone 10 — Microservices Extraction and Distributed Systems

This milestone deliberately evolves the modular monolith into a system containing independently deployed services.

### Product deliverables

1. Review existing bounded contexts and module dependencies.
2. Select a meaningful module for extraction.
3. Define the service boundary and ownership.
4. Define the service's API and event contracts.
5. Establish independent configuration and deployment.
6. Define data ownership for the extracted service.
7. Replace direct module calls with explicit service communication where appropriate.
8. Integrate asynchronous communication through Kafka where appropriate.
9. Handle network failures and timeouts.
10. Implement retries and idempotency.
11. Handle eventual consistency.
12. Add distributed tracing across service boundaries.
13. Test service failure and recovery.
14. Document the architectural trade-offs.

Possible extraction candidates include:

- Notification service.
- Inventory service.
- Workflow service.
- AI processing service.
- Reporting service.

The actual choice will be made after reviewing the boundaries and requirements developed in earlier milestones.

### Engineering learning

- Microservice boundaries.
- Independent deployment.
- Service ownership and data ownership.
- API and event contracts.
- Synchronous versus asynchronous communication.
- Distributed transactions and eventual consistency.
- Network failure handling.
- Timeouts, retries, and circuit breakers.
- Distributed tracing.
- Operational complexity of distributed systems.

**Product outcome:** PurchaseFlow contains at least one independently deployable service with a real business responsibility.

**Learning outcome:** We understand the practical costs and benefits of microservices instead of merely knowing their terminology.

## Milestone 11 — RAG and Permission-Aware Organizational Knowledge

### Product deliverables

1. Identify useful organizational documents and knowledge sources.
2. Define document and knowledge models.
3. Implement document ingestion.
4. Extract and prepare document content.
5. Implement chunking.
6. Generate embeddings.
7. Introduce pgvector.
8. Implement semantic retrieval.
9. Add metadata filtering.
10. Enforce tenant-aware retrieval.
11. Enforce permission-aware retrieval.
12. Provide retrieved context to the LLM.
13. Add source references to answers.
14. Test retrieval quality and unauthorized-access scenarios.

### Engineering learning

- Retrieval-Augmented Generation.
- Embeddings and vector search.
- Chunking strategies.
- Metadata filtering.
- pgvector.
- Retrieval quality.
- Permission-aware retrieval.
- Grounded generation and source attribution.
- Security risks in knowledge retrieval.

**Product outcome:** Users can ask questions about organizational documents and receive answers based on information they are authorized to access.

**Learning outcome:** We understand how to build a secure RAG pipeline rather than simply connecting a vector database to an LLM.

## Milestone 12 — AI Evaluation and Model Quality

### Product deliverables

1. Identify critical AI use cases.
2. Create evaluation datasets.
3. Define expected results and evaluation criteria.
4. Evaluate intent recognition.
5. Evaluate tool selection.
6. Evaluate structured command generation.
7. Evaluate retrieval quality.
8. Evaluate answer correctness and groundedness.
9. Compare multiple models and providers.
10. Measure latency and token cost.
11. Evaluate Persian-language behavior.
12. Test Persian dates, quantities, number normalization, and mixed Persian-English input.
13. Record evaluation results.
14. Use evaluation results to guide prompt, model, and retrieval improvements.

### Engineering learning

- AI evaluation methodology.
- Test datasets and repeatable evaluations.
- Model comparison.
- Tool-call evaluation.
- Retrieval evaluation.
- Groundedness and correctness.
- Latency and cost measurement.
- Persian-language evaluation.
- Regression testing for AI behavior.

**Product outcome:** We can measure and improve the reliability of PurchaseFlow's AI features.

**Learning outcome:** We understand how to evaluate AI applications systematically instead of relying on a few manual prompts.

## Milestone 13 — Observability and Operational Reliability

### Product deliverables

1. Add structured application logging.
2. Add request IDs and correlation IDs.
3. Instrument backend operations with OpenTelemetry.
4. Collect application metrics.
5. Introduce Prometheus.
6. Introduce Grafana.
7. Add an OpenTelemetry Collector when appropriate.
8. Create dashboards for application health.
9. Monitor request latency and error rates.
10. Monitor database performance.
11. Monitor background jobs and Kafka consumers.
12. Monitor service-to-service communication.
13. Add health and readiness checks.
14. Define important operational alerts.
15. Test failure scenarios and recovery behavior.

### Infrastructure distinction

- OpenTelemetry instrumentation is added to application code.
- Prometheus and Grafana run as supporting infrastructure.
- The OpenTelemetry Collector can run as a separate container.
- These tools can monitor a modular monolith before microservices exist.
- After service extraction, traces and metrics should cover cross-service operations.

### Engineering learning

- Logs, metrics, and traces.
- OpenTelemetry instrumentation.
- Prometheus metric collection.
- Grafana dashboards.
- Trace context propagation.
- Correlation IDs.
- Observability in background workers and Kafka consumers.
- Health checks and readiness.
- Alerting and failure investigation.

**Product outcome:** We can observe application behavior, investigate failures, and understand the operational health of PurchaseFlow.

**Learning outcome:** We understand production observability in both monolithic and distributed applications.

## Milestone 14 — Performance Testing and Optimization

### Product deliverables

1. Define performance objectives for selected endpoints and workflows.
2. Create k6 scripts for API load testing.
3. Establish baseline latency and throughput.
4. Test concurrent users and requests.
5. Measure p50, p95, and p99 latency.
6. Measure throughput and error rates.
7. Identify database bottlenecks.
8. Investigate slow queries and inefficient operations.
9. Measure resource consumption.
10. Test selected background-processing and service workloads.
11. Optimize where measurements demonstrate a problem.
12. Repeat tests and compare results.
13. Document performance findings and improvements.

### Infrastructure distinction

- k6 is a performance-testing tool, not a permanent PurchaseFlow application service.
- Run it on demand or in CI.
- It can run as a temporary Compose container when convenient.
- Performance tests should use a controlled test environment, not production data.
- Prometheus and Grafana can help observe the system during load tests.

### Engineering learning

- Load testing and stress testing.
- Virtual users and test scenarios.
- Latency percentiles.
- Throughput and error rates.
- Bottleneck identification.
- Database performance analysis.
- Resource utilization.
- Performance optimization based on measurements.

**Product outcome:** We have measurable evidence of PurchaseFlow's performance and documented improvements.

**Learning outcome:** We can design and execute performance tests, analyze bottlenecks, and validate optimizations with k6.

## Milestone 15 — Kubernetes Deployment and Production Hardening

### Product deliverables

1. Review container images and production configuration.
2. Prepare Kubernetes manifests or Helm charts.
3. Deploy the frontend and backend.
4. Configure service discovery and networking.
5. Configure secrets and environment settings.
6. Configure readiness and liveness probes.
7. Configure resource requests and limits.
8. Deploy and configure supporting services appropriately.
9. Configure persistent storage where required.
10. Implement deployment and rollback procedures.
11. Configure horizontal scaling where appropriate.
12. Verify application behavior after scaling.
13. Review backup and recovery procedures.
14. Review security and production readiness.
15. Document the deployment architecture.

### Engineering learning

- Kubernetes architecture.
- Pods, Deployments, and Services.
- ConfigMaps and Secrets.
- Persistent volumes.
- Health probes.
- Resource requests and limits.
- Horizontal scaling.
- Ingress and networking.
- Deployment and rollback.
- Production operations.

**Product outcome:** PurchaseFlow can be deployed and operated in a Kubernetes environment.

**Learning outcome:** We understand how to deploy, scale, and operate containerized applications using Kubernetes.

---

## Development Workflow

Every deliverable follows this process:

1. **Problem:** What user or business problem are we solving?
2. **Acceptance criteria:** What must work for this deliverable to be complete?
3. **UI interaction:** How will we demonstrate it?
4. **Domain design:** Which business concepts and rules are involved?
5. **Application design:** Which use cases and interfaces are needed?
6. **Infrastructure:** What persistence or external integrations are required?
7. **Implementation:** Build the backend and frontend.
8. **Verification:** Test through the UI and automated tests.
9. **Review:** Check correctness, security, architecture, and code quality.
10. **Learning review:** Explain the engineering concepts introduced and verify that we understand the trade-offs.
11. **Commit:** Commit the completed deliverable.

We should not implement future infrastructure merely because it appears in the roadmap. Each technology must have a clear purpose at the point it is introduced.

However, technologies explicitly included as learning objectives—Kafka, Redis, microservices, observability, k6, and Kubernetes—must not silently disappear from the project. We will introduce them at their planned stages and connect each one to a real application scenario.

## Progress Tracking

Each deliverable has one of these statuses:

- Not started
- In progress
- Completed
- Blocked

Only working, tested deliverables are marked Completed.

For each completed milestone, record:

- What product capability was delivered.
- What engineering concepts were learned.
- What tests were performed.
- What architectural decisions were made.
- The relevant Git commit.

The roadmap describes the intended direction, not a claim that these capabilities already exist.