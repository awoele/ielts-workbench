CREATE TABLE editorial_articles (
  owner_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  source_url TEXT NOT NULL,
  canonical_url_hash TEXT NOT NULL CHECK (length(canonical_url_hash) = 64),
  source_title TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_author TEXT,
  source_published_at TEXT,
  title_en TEXT NOT NULL,
  title_zh TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('generating', 'ready', 'failed')),
  generated_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, slug),
  UNIQUE (owner_id, canonical_url_hash)
);

CREATE TABLE editorial_documents (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  article_slug TEXT NOT NULL,
  schema_version TEXT NOT NULL,
  object_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  sha256 TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, id),
  FOREIGN KEY (owner_id, article_slug)
    REFERENCES editorial_articles(owner_id, slug) ON DELETE CASCADE
);

CREATE TABLE editorial_search_results (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  query TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  source TEXT NOT NULL,
  snippet TEXT NOT NULL,
  discovered_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, id)
);

CREATE TABLE editorial_generations (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  search_result_id TEXT NOT NULL,
  source_url TEXT NOT NULL,
  source_title TEXT NOT NULL,
  baseline_band REAL NOT NULL,
  learning_focus TEXT,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  provider_interaction_id TEXT,
  article_slug TEXT,
  error_code TEXT,
  error_message TEXT,
  error_retryable INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  PRIMARY KEY (owner_id, id),
  FOREIGN KEY (owner_id, search_result_id)
    REFERENCES editorial_search_results(owner_id, id),
  FOREIGN KEY (owner_id, article_slug)
    REFERENCES editorial_articles(owner_id, slug)
);

CREATE TABLE editorial_assets (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  article_slug TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'pdf', 'audio', 'attachment')),
  object_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  sha256 TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, id),
  FOREIGN KEY (owner_id, article_slug)
    REFERENCES editorial_articles(owner_id, slug) ON DELETE CASCADE
);

CREATE INDEX idx_editorial_articles_owner_recent
  ON editorial_articles(owner_id, updated_at DESC);
CREATE INDEX idx_editorial_articles_owner_status
  ON editorial_articles(owner_id, status, updated_at DESC);
CREATE INDEX idx_editorial_documents_owner_article
  ON editorial_documents(owner_id, article_slug, updated_at DESC);
CREATE INDEX idx_editorial_search_results_owner_recent
  ON editorial_search_results(owner_id, discovered_at DESC);
CREATE INDEX idx_editorial_generations_owner_recent
  ON editorial_generations(owner_id, updated_at DESC);
CREATE INDEX idx_editorial_generations_owner_status
  ON editorial_generations(owner_id, status, updated_at DESC);
CREATE INDEX idx_editorial_assets_owner_article
  ON editorial_assets(owner_id, article_slug, created_at DESC);
