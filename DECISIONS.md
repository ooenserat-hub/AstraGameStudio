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

## ADR-005: Open-source tools remain behind Astra-owned adapters
**Decision:** Register Godot, Blender, Krita, Material Maker, Tracy and Playwright as independently versioned open-source integrations. Keep Unreal Engine as the primary engine direction; Godot is an optional secondary engine.
**Reason:** Reuse mature tools without duplicating their capabilities or binding Astra to one vendor. Separate-process integration also keeps tool upgrades and license obligations isolated.
**Consequence:** Each integration needs an exact revision, license/dependency audit, runtime discovery, adapter tests and a real end-to-end workflow before it can be marked production-ready. Public repository visibility is not permission to redistribute code or assets.
