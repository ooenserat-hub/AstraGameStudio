# Architecture Decision Records

## ADR-001: Unreal Engine as the underlying engine
**Decision:** Build AstraGameStudio as an independent platform above Unreal Engine 5 rather than replacing or forking the engine at the outset.
**Reason:** This reduces duplicated engine work and keeps the initial scope achievable.
**Consequence:** Engine version, Epic licensing terms, and platform toolchain compatibility must be verified before distribution or packaging.

## ADR-002: Private source repository
**Decision:** Keep the AstraGameStudio source repository private.
**Reason:** The project is under active development and may contain unpublished implementation details.

## ADR-003: No engine binaries in Git
**Decision:** Do not commit Unreal Engine source/binaries, SDKs, credentials, or generated build output to this repository.
**Reason:** Size, licensing, security, and reproducibility.

## ADR-004: Evidence-based completion
**Decision:** Mark work complete only when implementation and relevant tests/build evidence exist.
**Reason:** Documentation and scaffolding alone do not prove a working editor or game build.
