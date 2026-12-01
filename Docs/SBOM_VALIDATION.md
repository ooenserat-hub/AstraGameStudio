# CycloneDX SBOM Validation Record

Reviewed: 2026-11-30.

- Generated file: Docs/SBOM.cdx.json
- Format: CycloneDX JSON 1.6
- Official schema source: CycloneDX specification tag 1.6, resolved to commit 55343ba19dee1785acf1ce9191540d5fd7b590db.
- Pinned schema: https://github.com/CycloneDX/specification/blob/55343ba19dee1785acf1ce9191540d5fd7b590db/schema/bom-1.6.schema.json
- Schema license: Apache-2.0
- SHA-256: bom-1.6.schema.json = 3e92dddbc30cf7f6a02b80f0942b1a4cfd4fb1c26f1dfc4310afa9d613cafb93; spdx.schema.json = baa9d3bd1ed57b6751b0887ededad6b5063ff53ff7429cf85d476c6c94af0166e; jsf-0.82.schema.json = 8bae002c25e723db7ee1f26afde680ae1a2b1a8f6b4b4b0fd65dc3becb090aae.
- Validator: Ajv CLI 5 with ajv-formats, using the pinned official CycloneDX 1.6 schema and its SPDX/JSF referenced schemas.
- Result: **valid** (exit code 0). The final validation was rerun against tag 1.6, not the initially inspected moving master branch.

The validator emitted warnings that iri-reference and idn-email format names were not recognized by the loaded Ajv format plugin and therefore were ignored. The current BOM contains HTTPS external references and no email fields, but this means the run proves JSON Schema structural validity and does not claim exhaustive validation of those two format keywords.

The BOM now uses the CycloneDX 1.6 metadata.tools.components structure rather than the legacy tools array. Component types distinguish applications from vendored libraries. Generic PURLs percent-encode component names to avoid collisions such as @acme/asset versus acme-asset; a duplicate bom-ref fails generation instead of silently collapsing records. Krita's license is represented as a descriptive named license because upstream official pages differ on the precise SPDX GPL version 3 only-versus-or-later qualifier.

The Ajv CLI and format plugin were invoked through npx without adding them to Astra's package manifest or project dependencies. The downloaded official schemas and temporary validation tooling remain in the machine's temporary directory, not in the repository.

Re-run after regenerating the BOM:

    npx.cmd --yes --package ajv-cli@5 --package ajv-formats ajv validate -c ajv-formats -s <schema-directory>\bom-1.6.schema.json -r <schema-directory>\spdx.schema.json -r <schema-directory>\jsf-0.82.schema.json -d Docs\SBOM.cdx.json --spec=draft7 --all-errors --strict=false

The official schema's meta:enum annotations require Ajv strict mode to be disabled for this command. Unknown-format warnings must be reviewed rather than interpreted as full format validation.
