# Third-Party Notices — AstraGameStudio

Reviewed: 2026-11-30. This file is a navigation and compliance checklist. The actual license and notice files retained with each vendored component remain controlling.

## Vendored/imported components

- **Microsoft Playwright Core 1.65.1** — Apache-2.0. Source: https://github.com/microsoft/playwright. Selected package files, LICENSE, NOTICE, and ThirdPartyNotices are retained under Integrations/PlaywrightCore/package/. Source tag v1.65.1, commit bbd948344ea9a60bf1e6f125c02ca99b2b51593b.
- **Khronos glTF Validator 2.0.0-dev.3.10** — Apache-2.0. Source: https://github.com/KhronosGroup/glTF-Validator. Official LICENSE and NOTICES are retained under Integrations/KhronosGLTFValidator/package/. Source commit 40a561dad1bfaee4f1adbcb3d0fb0718fdf6b200.
- **OpenAIGamesDesigner** — MIT. Source: https://github.com/openaigames/OpenAIGamesDesigner. Upstream LICENSE and third-party notices are retained under Integrations/OpenAIGamesDesigner/. Source commit bf30148e34f259ed8fbf8d1498cb0f8d6d7d4bd3.

## External tools registered but not vendored

These are optional external applications. Their source and binaries are not copied into Astra by this integration milestone.

- Godot Engine 4.7.2 — MIT — https://github.com/godotengine/godot — tag 4.7.2-stable, commit ed1daf0bf001b61586d9930840f2f1394092c079.
- Blender 5.1.2 — GPL-3.0-or-later distribution license — https://projects.blender.org/blender/blender — tag v5.1.2, commit ec6e62d40fa9e9d1bea33ad5d00148c99a4f0832.
- Krita 5.3.4.1 desktop — GPL version 3 at application level (SPDX qualifier pending); file-level licenses vary — https://invent.kde.org/graphics/krita — its official release history maps source to v6.0.4.1 commit bd6e8d061d2f0388c5b10278786cf0fe62e3135f. Official minimum RAM is 4 GB; BLADE is below this published minimum.
- Material Maker 1.8 — MIT — https://github.com/RodZill4/material-maker — tag 1.8, commit 7d6daae3c74c09720afe4138ce09699ab3591ce1.
- Tracy Profiler 0.14.1 — BSD-3-Clause — https://github.com/wolfpld/tracy — tag v0.14.1, commit 30997d5ca6bb632cc10807a1da8a6d3de0aeeb3c.

## Third-party notice inventory

The OpenAIGamesDesigner snapshot includes a machine-readable third-party source/license register at Integrations/OpenAIGamesDesigner/licenses/third-party-sources.json. It contains 105 notice records, grouped into 71 unique notice-only components by the CycloneDX generator.

Those 71 records are included for compliance visibility only. They are marked scope: excluded and are not represented as confirmed shipped code or dependencies in Astra's product dependency graph. Each record retains source URL, declared license, version when available, notice-file path, and SHA-256 of the retained license text when supplied by the upstream register.

## Regeneration and review

- Provenance source of truth: Integrations/open-source-provenance.json.
- Generate BOM: node Platform/Engines/open-source-sbom-generator.mjs.
- Output: Docs/SBOM.cdx.json (CycloneDX 1.6).
- Test: node --test Tests/open-source-sbom-generator.test.mjs Tests/open-source-integration-registry.test.mjs.

Before adding source or redistributing binaries, verify the exact revision's LICENSE/COPYING/NOTICE files, per-file identifiers, bundled dependencies, assets, and checksums. Do not infer a complete license grant from a repository-level badge alone.

No new external software was installed or downloaded during this milestone.
