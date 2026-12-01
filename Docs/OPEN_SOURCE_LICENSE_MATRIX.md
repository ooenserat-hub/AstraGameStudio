# Open Source License and Provenance Matrix

Reviewed: 2026-11-30. This file separates upstream license declarations, source revision pins, Astra vendoring, and local runtime verification. It is an engineering inventory, not legal advice.

| Component | Selected version | Source tag | Full source commit | Declared license | Vendored in Astra | Runtime evidence |
|---|---:|---|---|---|---|---|
| Godot Engine | 4.7.2 | 4.7.2-stable | ed1daf0bf001b61586d9930840f2f1394092c079 | MIT | No | Not installed on BLADE; adapter/API/UI and simulated tests only |
| Blender | 5.1.2 | v5.1.2 | ec6e62d40fa9e9d1bea33ad5d00148c99a4f0832 | GPL-3.0-or-later distribution; source files vary | No | Not installed on BLADE; adapter/API/UI and simulated tests only |
| Krita | 5.3.4.1 desktop | v6.0.4.1 (source-equivalent) | bd6e8d061d2f0388c5b10278786cf0fe62e3135f | GPL version 3 (official app-level declaration; SPDX qualifier pending); individual files vary | No | Source pinned; runtime not installed; BLADE is below official 4 GB RAM minimum |
| Material Maker | 1.8 | 1.8 | 7d6daae3c74c09720afe4138ce09699ab3591ce1 | MIT | No | Not installed on BLADE; adapter/API/UI and simulated tests only |
| Tracy Profiler | 0.14.1 | v0.14.1 | 30997d5ca6bb632cc10807a1da8a6d3de0aeeb3c | BSD-3-Clause | No | Native C/C++ overlay generation only; no Tracy runtime or live capture |
| Microsoft Playwright Core | 1.65.1 | v1.65.1 | bbd948344ea9a60bf1e6f125c02ca99b2b51593b | Apache-2.0 | Yes, selected package files | Vendored and locally executed; browser detected |
| Khronos glTF Validator | 2.0.0-dev.3.10 | No release tag recorded | 40a561dad1bfaee4f1adbcb3d0fb0718fdf6b200 | Apache-2.0 | Yes, official npm runtime | Vendored and locally executed |
| OpenAIGamesDesigner | Source snapshot | No release tag recorded | bf30148e34f259ed8fbf8d1498cb0f8d6d7d4bd3 | MIT | Yes, selected paths | Source skills/workflows/catalog integrated; this is not a local inference runtime |

## Provenance rules

- The full 40-character commits above were resolved from upstream Git tag refs. For Krita, the release tag is annotated: v6.0.4.1 tag object 094b41f405c69a1997b0ba14650c6df44383ee19 peels to source commit bd6e8d061d2f0388c5b10278786cf0fe62e3135f.
- Krita's official release history pairs desktop 5.3.4.1 with source release 6.0.4.1. The manifest records the desktop binary version and corresponding source-tree version separately.
- Material Maker is pinned to the stable 1.8 tag, not an older 1.4 release candidate.
- Blender's upstream source is hosted at https://projects.blender.org/blender/blender; the GitHub repository is a mirror. Its official distribution license is GPL-3.0-or-later, while source files and bundled dependencies have their own compatible license declarations.
- Krita's official download/license page declares the application GPL version 3. The exact SPDX only-versus-or-later qualifier for the selected release has not been independently established; individual source files and bundled dependencies have their own declarations. Its official download page lists 4 GB minimum RAM; BLADE's available RAM is approximately 3.63 GiB, so installing it on this machine is not recommended without a memory upgrade or verified headroom.
- A source pin does not prove that the executable is installed, tested, or safe to redistribute.
- Integrations/open-source-provenance.json is the machine-readable source of truth consumed by the registry and SBOM generator.

## Distribution and compliance gates

- MIT: preserve copyright and license notices in redistributed copies.
- Apache-2.0: retain LICENSE/NOTICE material and applicable attribution.
- BSD-3-Clause: retain copyright, conditions, and disclaimer; do not use contributor names for endorsement.
- GPL components: before redistributing modified or combined binaries, review corresponding-source and other applicable obligations. Separate-process integration is an engineering boundary, not an automatic legal conclusion.
- Blender and Krita each contain third-party components with different licenses. Their complete release-specific dependency notices still require review before binary redistribution.
- Material Maker is based on Godot; audit its bundled engine and third-party notices before redistribution.
- The OpenAIGamesDesigner third-party register contains 105 license-notice records grouped into 71 unique notice-only entries in the generated BOM. These are not asserted to be code dependencies shipped by Astra: the SBOM marks them excluded from the product dependency graph until code presence is independently confirmed.

## SBOM

Generate the CycloneDX 1.6 inventory with:

    node Platform/Engines/open-source-sbom-generator.mjs

Output: Docs/SBOM.cdx.json

The current inventory contains 8 registered root components and 71 notice-only components (79 total). All 8 root components have verified full source commits; Krita's 5.3.4.1 desktop release maps to source tree 6.0.4. The BOM distinguishes vendored components, optional external tools, and notice-only records.

## Current limitations

- No Godot, Blender, Krita, Material Maker, Tracy, or CMake runtime was installed during this work.
- No third-party application binaries are vendored. The repository contains pinned, selectively vendored source/runtime packages for OpenAIGamesDesigner, Playwright Core, and Khronos glTF Validator; their licenses and notices are retained. Optional Godot, Blender, Krita, Material Maker, and Tracy executables remain external dependencies.
- No live cross-tool asset-production workflow has been proven.
- No final legal clearance has been performed for redistribution of any tool or its bundled dependencies.
