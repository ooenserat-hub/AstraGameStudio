CREATE VIRTUAL TABLE IF NOT EXISTS content_search USING fts5(
  title,
  body,
  kind UNINDEXED,
  source_id UNINDEXED,
  tokenize='unicode61 remove_diacritics 2'
);
