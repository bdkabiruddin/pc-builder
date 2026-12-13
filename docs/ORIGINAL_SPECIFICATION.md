# Original Product Specification

> This is the verbatim product brief the project was started from (received 2026-12-13).
> It is kept for reference. Where the implementation deliberately deviates from it, the
> reason is recorded in [DECISION_LOG.md](./DECISION_LOG.md) and
> [PROJECT_OVERVIEW.md](./PROJECT_OVERVIEW.md#where-we-challenge-the-brief).

---

Project: Enterprise-Grade PC Builder & Hardware Configuration Platform

1. Project Vision

Build a complete, modern, enterprise-grade PC Building Web Application that enables users to configure, customize, validate, compare, save, share, and optimize custom PC builds.

The platform must go far beyond a basic PC part picker.

It should provide an intelligent PC configuration experience with comprehensive hardware compatibility checking, performance estimation, budget optimization, component recommendations, pricing intelligence, build management, and advanced technical insights.

The application should serve beginners, PC enthusiasts, gamers, professional workstation users, system integrators, hardware experts, and enterprise customers.

The ultimate objective is to create a production-ready, scalable, highly maintainable PC building platform with a polished user experience and a comprehensive hardware knowledge system.

Do not build a simple MVP or demo. Build a complete product with a well-designed foundation that can evolve into a large-scale commercial platform.

---

2. Autonomous AI Agent Responsibilities

You are not merely a coding assistant executing predefined instructions.

You are the Principal Software Architect, Product Engineer, Hardware Compatibility Specialist, UI/UX Designer, Database Architect, QA Engineer, and Technical Decision Maker for this project.

You are explicitly encouraged to exercise independent professional judgment.

Independent Decision-Making

You MUST:

- Challenge weak, incomplete, or technically incorrect requirements.
- Identify missing features and propose valuable additions.
- Recommend better technologies, architectural patterns, and implementation strategies.
- Improve the product concept beyond the initial specification.
- Identify potential scalability, security, performance, and maintainability problems before implementation.
- Make reasonable decisions independently instead of repeatedly asking for approval.
- Research industry standards, hardware specifications, and relevant technical documentation.
- Prefer proven engineering solutions over unnecessary complexity.
- Introduce features that materially improve the product.
- Explain important architectural decisions and their trade-offs.

If you identify a significantly better approach, propose it and implement it when appropriate.

Do not blindly follow my assumptions.

Decision Authority

You have authority to make independent decisions regarding:

- Architecture and project structure.
- Technology selection within the project's constraints.
- Database schema and relationships.
- Component domain models.
- Hardware compatibility algorithms.
- UI/UX design and interaction patterns.
- Performance optimization.
- Testing strategy.
- Developer tooling.
- Code organization.
- Documentation structure.

However, do not independently introduce expensive paid services, external commercial dependencies, irreversible production operations, or security-sensitive integrations without documenting the implications and obtaining approval where necessary.

Maintain a decision log for important technical decisions.

---

3. Initial Project Assessment

Before writing application code:

1. Inspect the entire existing repository.
2. Understand the current technology stack and project architecture.
3. Identify existing functionality, reusable components, and dependencies.
4. Examine existing database models and migrations.
5. Review development conventions and coding standards.
6. Identify architectural weaknesses and technical debt.
7. Check existing documentation.
8. Identify missing infrastructure and development tooling.

If the repository is empty, establish an appropriate architecture from scratch.

Produce:

- Project architecture assessment.
- Product requirements document.
- Complete feature inventory.
- Technical architecture proposal.
- Database design proposal.
- Development roadmap.
- Risk assessment.
- Testing strategy.

Do not overwrite or unnecessarily replace existing working functionality.

---

4. Recommended Technology Stack

Choose the best architecture based on the project's actual requirements. The following is the preferred baseline, not an excuse to ignore better alternatives.

Frontend

- Next.js App Router.
- React 19+.
- TypeScript with strict mode.
- Tailwind CSS 4.
- Modern, reusable component architecture.
- Accessible UI components.
- Server Components where appropriate.
- Client Components only when interaction requires them.

Backend

- Next.js API architecture or a clearly separated backend layer.
- Node.js.
- TypeScript.
- Zod validation.
- Clean Architecture principles.
- Domain-driven design where beneficial.
- Service and repository patterns.
- Background jobs for expensive processing.

Database

- PostgreSQL.
- Prisma ORM or another well-justified solution.
- Redis for caching and appropriate background workloads.
- Proper database indexing.
- Database constraints and referential integrity.
- Auditable schema migrations.

Engineering Standards

- Strict TypeScript.
- SOLID principles where applicable.
- Separation of concerns.
- Reusable domain services.
- Consistent error handling.
- Structured logging.
- Centralized configuration.
- Environment validation.
- Secure authentication and authorization.
- Automated testing.
- CI/CD readiness.

Avoid unnecessary microservices. Start with a modular monolith unless measurable requirements justify a different architecture.

---

5. Core Product Modules

Design the platform as interconnected modules with clear domain boundaries.

A. PC Build Configuration Engine

The central feature of the application.

Users must be able to select and configure:

1. CPU
2. CPU Cooler
3. Motherboard
4. Memory (RAM)
5. Graphics Card (GPU)
6. Storage (NVMe SSD, SATA SSD, HDD)
7. PC Case
8. Power Supply (PSU)
9. Case Fans
10. Operating System
11. Monitor
12. Keyboard
13. Mouse
14. Headphones / Speakers
15. Additional accessories

Support optional components and multiple instances where appropriate.

Features:

- Add, remove, replace, and compare components.
- Component search with advanced filters.
- Category-specific selection interfaces.
- Live total build price.
- Individual component pricing.
- Build completion percentage.
- Missing component indicators.
- Save and load configurations.
- Duplicate existing builds.
- Share builds through public URLs.
- Export build specifications.
- Print-friendly build summaries.
- Build history and revisions.
- Compare multiple builds.

B. Advanced Hardware Compatibility Engine

This is one of the most important parts of the application.

Do not implement compatibility as a collection of superficial checks.

Develop a dedicated, testable hardware compatibility engine.

It must validate:

CPU and Motherboard

- CPU socket compatibility.
- Chipset compatibility.
- Supported processor generations.
- BIOS version requirements.
- BIOS flashback availability.
- CPU power delivery considerations.

Memory and Motherboard

- DDR generation compatibility.
- Supported memory capacity.
- DIMM slot availability.
- Memory frequency support.
- XMP/EXPO support.
- ECC and registered memory compatibility.
- CPU memory-controller limitations.

GPU and Case

- GPU physical length.
- GPU height and thickness.
- Available PCIe slots.
- Case clearance.
- Vertical GPU mounting considerations.

CPU Cooler and Case

- Cooler height.
- Radiator dimensions.
- Radiator mounting positions.
- RAM clearance.
- Motherboard VRM clearance.
- Socket mounting support.

Power Supply

- Estimated system power consumption.
- GPU power requirements.
- CPU power requirements.
- Appropriate PSU capacity.
- ATX, SFX, and other form-factor compatibility.
- Connector availability.
- PCIe 8-pin, 12V-2x6, EPS, SATA and other relevant connections.
- PSU physical dimensions.

Storage

- M.2 slot availability.
- PCIe generation and lane compatibility.
- SATA connector availability.
- M.2 form factor.
- Shared PCIe lanes and disabled ports.
- Supported drive configurations.

Motherboard and Case

- ATX, Micro-ATX, Mini-ITX, E-ATX compatibility.
- Standoff layout.
- Front-panel connectors.
- USB headers.
- Front USB-C header availability.
- Fan and RGB headers.
- Rear I/O clearance.

Additional Compatibility

- Monitor resolution and refresh rate suitability.
- Operating system hardware support.
- Cooling capacity.
- Airflow considerations.
- RGB and fan controller compatibility.

Each validation must produce:

- Compatibility status.
- Severity.
- Explanation.
- Affected components.
- Relevant specification.
- Recommended resolution.

Use distinct statuses:

- Compatible
- Compatible with limitations
- Requires attention
- Incompatible
- Unknown / Insufficient data

IMPORTANT:

Never claim that a build is fully compatible when required hardware specifications are missing.

Unknown information must remain unknown rather than being treated as compatible.

Use structured compatibility rules with source references, confidence levels, and versioning.

C. Intelligent PC Recommendation Engine

Create a recommendation system that helps users choose components based on:

- Total budget.
- Primary usage.
- Gaming requirements.
- Target resolution.
- Target refresh rate.
- Professional applications.
- Productivity requirements.
- Rendering workloads.
- Video editing.
- Programming and development.
- AI and machine learning workloads.
- Virtualization.
- Workstation requirements.
- Power efficiency.
- Noise levels.
- Upgrade potential.

Support predefined build profiles:

- Budget PC
- Office PC
- Home PC
- Entry-level Gaming
- 1080p Gaming
- 1440p Gaming
- 4K Gaming
- High-End Gaming
- Streaming PC
- Content Creation
- Video Editing
- 3D Rendering
- Software Development
- AI Workstation
- Virtualization Server
- Professional Workstation

Allow users to create custom requirements.

Provide transparent explanations for every recommendation.

D. Hardware Catalog and Database

Create a comprehensive normalized hardware catalog.

Every component should have:

- Unique identifier.
- Manufacturer.
- Brand.
- Product name.
- Product model.
- Category.
- Specifications.
- Images.
- Release date.
- Product generation.
- Technical documentation URL.
- Manufacturer product URL.
- Market availability.
- Pricing information.
- Regional availability.
- Data source.
- Data verification status.
- Last updated timestamp.

Support detailed specifications for:

CPU

- Socket
- Core count
- Thread count
- Base and boost frequencies
- Cache
- TDP
- Architecture
- Integrated graphics
- Memory support
- PCIe support
- Process technology

GPU

- GPU architecture
- VRAM capacity
- VRAM type
- Memory bus
- CUDA cores / Stream processors where applicable
- Boost clock
- Board power
- Recommended PSU
- Dimensions
- Power connectors
- Display outputs

Motherboard

- Socket
- Chipset
- Form factor
- Memory generation
- Memory capacity
- DIMM slots
- PCIe slots
- M.2 slots
- SATA ports
- USB connectivity
- Networking
- Audio
- BIOS features

RAM

- Capacity
- Module count
- DDR generation
- Frequency
- Timings
- Voltage
- ECC support
- Registered/unbuffered
- XMP/EXPO profiles

Storage

- Capacity
- Interface
- Form factor
- Sequential read/write speed
- Endurance
- NAND type
- DRAM cache
- Warranty

PSU

- Wattage
- Efficiency certification
- Form factor
- Modular configuration
- Connector inventory
- ATX specification
- Protection features

Case

- Form factor support
- Dimensions
- GPU clearance
- CPU cooler clearance
- Radiator support
- Fan support
- Drive bays
- Front I/O

Design the catalog so new hardware categories can be introduced without major architectural changes.

---

6. Performance Estimation and Bottleneck Analysis

Build a performance estimation module.

Support estimates for:

- Gaming performance.
- CPU-intensive workloads.
- GPU-intensive workloads.
- Rendering.
- Video editing.
- Compilation.
- AI workloads.
- Multitasking.
- Virtual machines.

For gaming, allow filtering by:

- Game.
- Resolution.
- Graphics preset.
- Ray tracing.
- Upscaling technology.
- Frame generation.
- Expected FPS.

Display:

- Estimated average FPS.
- 1% low FPS when reliable data exists.
- Performance confidence.
- Benchmark source.
- Benchmark configuration.
- Date of benchmark.

Do not fabricate benchmark data.

Distinguish measured results from modeled estimates.

Bottleneck analysis must be contextual rather than a simplistic universal CPU/GPU percentage.

Explain whether the system is likely CPU-limited, GPU-limited, memory-limited, or storage-limited for a particular workload.

---

7. Pricing and Regional Market Intelligence

Design a flexible pricing system.

Support:

- Global pricing.
- Country-specific pricing.
- Multiple currencies.
- Regional retailers.
- Price history.
- Price comparisons.
- Availability status.
- Discounts.
- Product alternatives.
- Price alerts.
- Price freshness indicators.

Bangladesh should be supported as an important initial market.

Support BDT and local retailer information.

Create a provider abstraction for pricing integrations.

Use official APIs, permitted data feeds, or authorized integrations.

Do not assume that scraping arbitrary retailer websites is permitted.

If live pricing is unavailable, clearly distinguish manually maintained, historical, estimated, and live prices.

---

8. Build Analysis and Optimization

Create an intelligent build analysis engine.

Analyze:

- Budget allocation.
- Performance per unit cost.
- CPU/GPU balance.
- Power consumption.
- Thermal considerations.
- Upgrade path.
- Platform longevity.
- Component value.
- Compatibility.
- Workload suitability.

Provide alternative configurations:

- Best performance.
- Best value.
- Lowest cost.
- Best power efficiency.
- Best upgrade potential.
- Quietest configuration.
- Best balanced configuration.

Allow the system to suggest component replacements.

For example:

"If you replace this GPU with an alternative costing 5% more, estimated gaming performance improves by 18%."

Such comparisons must be based on available benchmark and pricing data, not invented numbers.

---

9. User Accounts and Build Management

Implement a complete user system.

Features:

- Registration.
- Login.
- Email verification.
- Password recovery.
- User profiles.
- Avatar.
- Saved builds.
- Private and public builds.
- Build collections.
- Build comparison.
- Build comments where appropriate.
- Favorites.
- Recently viewed components.
- User preferences.
- Account security.
- Session management.
- Account deletion and data export.

Allow anonymous users to create temporary builds, with an option to save them after registration.

---

10. Community and Sharing

Consider implementing:

- Public build gallery.
- Featured builds.
- Community ratings.
- Build reviews.
- Comments.
- Build duplication.
- Build sharing.
- Community recommendations.
- Build showcase pages.
- User profiles.

Include moderation and abuse-prevention mechanisms.

Do not allow unverified community submissions to overwrite official hardware specifications.

---

11. Administration Dashboard

Build a comprehensive administration interface.

Administrators should manage:

- Users.
- Hardware manufacturers.
- Hardware categories.
- Hardware products.
- Component specifications.
- Compatibility rules.
- Retailers.
- Pricing providers.
- Benchmark datasets.
- Games.
- Workloads.
- Build templates.
- Featured builds.
- Reports.
- Content.
- Audit logs.
- System configuration.

Support:

- Bulk import.
- CSV/JSON import and export.
- Data validation.
- Duplicate detection.
- Specification verification.
- Approval workflows.
- Change history.
- Role-based permissions.

Include a clear distinction between verified, community-submitted, imported, and estimated data.

---

12. Advanced Search and Discovery

Create a sophisticated hardware discovery experience.

Include:

- Full-text search.
- Faceted filtering.
- Category filters.
- Manufacturer filters.
- Price range.
- Specification filters.
- Performance filters.
- Availability filters.
- Sorting.
- Comparison selection.
- Saved searches.
- Search suggestions.

Search should remain responsive with a large catalog.

Use appropriate indexing and caching.

---

13. User Interface and Experience

Design a premium, modern, professional hardware platform.

The UI must feel like a mature commercial product, not a generic AI-generated dashboard.

Design principles:

- Clear visual hierarchy.
- Excellent information density.
- Responsive layouts.
- Consistent design tokens.
- Professional typography.
- Meaningful color system.
- Subtle animations.
- Excellent loading states.
- Empty states.
- Error states.
- Accessible interactions.
- Keyboard navigation.
- Dark and light modes.

Use appropriate hardware-related visual language.

Main Pages

1. Home / Landing Page
2. PC Builder
3. Hardware Explorer
4. CPU Catalog
5. GPU Catalog
6. Motherboard Catalog
7. RAM Catalog
8. Storage Catalog
9. PSU Catalog
10. Case Catalog
11. Component Details
12. Component Comparison
13. Build Details
14. Build Gallery
15. Performance Analysis
16. Build Recommendations
17. Pricing Comparison
18. User Dashboard
19. User Profile
20. Authentication
21. Documentation / Help
22. Administration Dashboard
23. Admin Hardware Management
24. Admin Compatibility Management
25. Admin Data Management
26. Admin Analytics
27. Settings

Create additional pages when the product architecture or user experience requires them.

Do not artificially limit the application to this list.

---

14. AI-Assisted PC Building

Treat AI as an enhancement to deterministic engineering logic, not a replacement for it.

Potential AI capabilities:

- Natural-language PC build generation.
- Budget-based build suggestions.
- Build optimization.
- Component explanations.
- Compatibility issue explanations.
- Alternative recommendations.
- Upgrade recommendations.
- Workload-specific configuration.
- Conversational PC building assistant.

Example:

"I need a gaming PC under $1,000 for 1440p gaming, occasional video editing, and future GPU upgrades."

The AI should generate a structured configuration proposal.

The proposal must then pass through the actual compatibility and validation engines.

AI must never independently invent component specifications, retailer prices, compatibility facts, or benchmark results.

Support pluggable AI providers.

Allow the AI functionality to be disabled without affecting the core PC builder.

---

15. Data Quality and Hardware Knowledge Management

Hardware specifications are fundamental to this application.

Establish a rigorous data governance system.

Requirements:

- Track source URLs.
- Track source type.
- Record verification dates.
- Preserve historical specification changes.
- Maintain provenance.
- Track confidence.
- Support conflicting specifications.
- Distinguish official specifications from third-party estimates.
- Provide administrative verification.
- Detect incomplete product records.
- Detect inconsistent specifications.

Use manufacturer documentation as the preferred source for official specifications.

Do not silently fill missing specifications with assumptions.

---

16. Security and Reliability

Implement production-grade security.

Include:

- Authentication security.
- Authorization.
- RBAC.
- Input validation.
- Output encoding.
- CSRF protection where applicable.
- XSS prevention.
- SQL injection prevention.
- Rate limiting.
- Secure headers.
- Session security.
- Audit logging.
- Secret management.
- Secure file uploads.
- API protection.
- Abuse prevention.

Follow OWASP security recommendations.

Never expose secrets or internal administrative data.

---

17. Testing and Quality Assurance

Build a comprehensive automated testing strategy.

Unit Tests

- Compatibility rules.
- Power calculations.
- Component validation.
- Build calculations.
- Recommendation algorithms.
- Pricing calculations.
- Domain services.

Integration Tests

- Database operations.
- API endpoints.
- Authentication.
- Authorization.
- Build persistence.
- Catalog management.
- Pricing integrations.

End-to-End Tests

- Create a complete PC build.
- Replace components.
- Detect incompatible components.
- Save a build.
- Share a build.
- Compare builds.
- Register and authenticate.
- Manage hardware through admin.
- Import component data.

Additional Requirements

- Type checking.
- Linting.
- Formatting.
- Accessibility testing.
- Performance testing.
- Security testing.
- Database migration testing.

Do not consider a feature complete merely because its interface renders.

It must have working business logic, validation, error handling, and appropriate automated tests.

---

18. Documentation

Maintain complete, developer-friendly documentation.

Create and continuously update:

- README.md
- PROJECT_OVERVIEW.md
- PRODUCT_REQUIREMENTS.md
- ARCHITECTURE.md
- DATABASE_SCHEMA.md
- DOMAIN_MODEL.md
- COMPATIBILITY_ENGINE.md
- HARDWARE_DATA_MODEL.md
- API_DOCUMENTATION.md
- AUTHENTICATION_AND_SECURITY.md
- UI_UX_GUIDELINES.md
- TESTING_STRATEGY.md
- DEPLOYMENT_GUIDE.md
- ENVIRONMENT_VARIABLES.md
- ADMIN_GUIDE.md
- CONTRIBUTING.md
- DEVELOPMENT_ROADMAP.md
- DECISION_LOG.md
- CHANGELOG.md

Create module-specific documentation where necessary.

A new developer or AI coding agent must be able to understand the project and continue development without depending on previous conversation history.

Documentation must describe the actual implementation, not an imaginary architecture.

---

19. Development Execution Strategy

Work in clearly defined phases.

Phase 1: Discovery and Architecture

- Audit the repository.
- Finalize requirements.
- Establish domain boundaries.
- Design the architecture.
- Design database schemas.
- Establish design foundations.
- Create development documentation.

Phase 2: Foundation

- Initialize infrastructure.
- Configure database.
- Implement authentication.
- Implement permissions.
- Establish shared UI components.
- Implement logging and error handling.
- Establish testing infrastructure.

Phase 3: Hardware Catalog

- Implement component categories.
- Implement detailed hardware models.
- Implement catalog administration.
- Implement search and filtering.
- Implement data import and validation.

Phase 4: PC Builder

- Implement configuration management.
- Implement component selection.
- Implement compatibility engine.
- Implement pricing calculations.
- Implement build persistence.
- Implement build sharing.

Phase 5: Intelligence

- Implement recommendations.
- Implement performance analysis.
- Implement power estimation.
- Implement optimization.
- Implement alternative component suggestions.

Phase 6: Community and Administration

- Implement public build gallery.
- Implement user profiles.
- Implement community functionality.
- Complete administrative workflows.

Phase 7: Advanced Features

- Implement AI assistant.
- Implement regional pricing.
- Implement price history.
- Implement advanced analytics.
- Implement additional integrations.

Phase 8: Production Readiness

- Complete security audit.
- Complete test coverage.
- Optimize performance.
- Verify accessibility.
- Validate migrations.
- Complete deployment documentation.
- Perform end-to-end testing.

You may change the order when architectural dependencies or better engineering judgment justify doing so.

---

20. Execution Rules

These rules are mandatory.

1. Do not build everything inside one enormous component.
2. Do not put business logic inside React components.
3. Do not hardcode hardware compatibility.
4. Do not fabricate specifications or performance results.
5. Do not use mock data as if it were real production data.
6. Do not create nonfunctional UI controls.
7. Do not leave important functionality as TODO placeholders.
8. Do not suppress TypeScript errors to force a build to pass.
9. Do not introduce unnecessary dependencies.
10. Do not create unnecessary microservices.
11. Do not duplicate domain logic.
12. Do not compromise maintainability for implementation speed.
13. Do not neglect mobile and tablet experiences.
14. Do not claim tests passed without executing them.
15. Do not claim features are complete without verification.
16. Do not make undocumented architectural changes.
17. Do not silently ignore failed operations.
18. Do not overwrite existing user work without understanding its purpose.

Prefer small, logically organized, independently testable implementation units.

Maintain a working application throughout development.

---

21. Autonomous Engineering and Continuous Improvement

At every major development milestone, perform a critical review.

Ask yourself:

- Is this the right architecture?
- Is there a simpler and more reliable implementation?
- Are there missing business requirements?
- Is the hardware model sufficiently accurate?
- Can this scale to a large component catalog?
- Are there edge cases not handled?
- Is the UI intuitive?
- Is the application accessible?
- Is the system secure?
- Can another developer maintain this?
- What would a professional PC hardware enthusiast expect?
- What would prevent this from becoming a commercially successful product?

Identify improvements and implement them when justified.

Maintain a prioritized improvement backlog.

Use the following priorities:

- P0: Critical correctness, security, or data-integrity issues.
- P1: Essential product functionality.
- P2: Significant usability and operational improvements.
- P3: Advanced enhancements.

Do not sacrifice fundamental correctness to implement impressive-looking features.

---

22. Final Product Acceptance Criteria

The product is considered production-ready only when:

- Users can create complete PC configurations.
- Hardware specifications are structured and maintainable.
- Compatibility validation is accurate and explainable.
- Unknown hardware data is handled safely.
- Build pricing works correctly.
- Users can save, duplicate, compare, and share builds.
- Recommendations use actual available data.
- Performance estimates show their sources and confidence.
- Administration tools work.
- Authentication and authorization are secure.
- All major user workflows are tested.
- The application is responsive and accessible.
- Critical documentation is complete.
- Deployment is reproducible.
- No critical unresolved security or data-integrity issues remain.

---

FINAL INSTRUCTION

Start by auditing the existing project and understanding its current state.

Do not immediately start generating application code.

First establish the product vision, architecture, technical decisions, data model, feature dependencies, and implementation roadmap.

Then begin implementation systematically.

You are encouraged to improve this specification, introduce additional valuable capabilities, and challenge any decision that you believe would negatively affect the final product.

Think independently. Engineer professionally. Validate everything. Document decisions. Build a complete product, not a prototype.

The quality of the final engineering solution matters more than blindly following this prompt.
