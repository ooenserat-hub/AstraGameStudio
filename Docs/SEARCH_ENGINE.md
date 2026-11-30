# Search Engine Engineering Notes

## Scope

The current search implementation is a local workspace index. It is not a public-web search engine, crawler, semantic retrieval system, or asset downloader.

## Runtime components

- Engine: `Platform/Engines/local-search-engine.mjs`
- API: `GET /api/v1/search?q=<query>&limit=<1..100>`
- UI: `Editor/Web/screens/search.mjs`
- FTS schema: `Platform/Database/migrations/003_content_search.sql`
- Storage: SQLite FTS5 virtual table `content_search`

## Indexed record types

| Type | Indexed title | Indexed body |
|---|---|---|
| Game | Game name | Runtime description and supported targets |
| Project | Project name | Directory, status, engine version |
| Asset | Relative asset path | Asset type, metadata JSON, project ID |
| Task | Task title | Task type, status, project ID |
| Plugin | Plugin key | Version, enabled state, project ID |

The Starfall entry is currently a static catalog record. It is not discovered by scanning arbitrary game directories.

## Query behavior

1. The API validates a non-empty query with a maximum length of 200 characters.
2. The engine extracts Unicode letters, numbers, and underscore tokens. This avoids passing raw user text as FTS query syntax.
3. Tokens are quoted and joined with AND semantics. Each token uses prefix matching, so a partial word can match the beginning of an indexed token.
4. SQLite FTS5 ranks matches with BM25. Ties are ordered by title.
5. The response includes the number of matching records before the result limit, the number of indexed records, and the result list.
6. A punctuation-only query returns zero matches instead of generating malformed FTS syntax.

## Index rebuild safety

The current implementation rebuilds the index from the authoritative domain tables for each search. This favors correctness and immediately reflects metadata changes, but is not yet optimized for large workspaces.

The rebuild now runs inside a SQLite `BEGIN IMMEDIATE` transaction. If collection or insertion fails, the transaction is rolled back so a partially rebuilt index is not left behind.

## Known limitations

- Rebuild cost grows with the number of indexed records.
- There is no incremental indexing or background scheduler yet.
- Only catalog and database metadata are indexed; physical project files and source code are not scanned.
- No public internet search, GitHub search, documentation crawler, vector database, or semantic ranking is connected.
- Meilisearch, SearXNG, and OpenSearch remain researched options, not installed services.

## Verification

The API integration suite covers ordinary terms, prefix matching, punctuation-only input, missing query, and invalid result limits. The full Node test suite is the release gate for this module.
