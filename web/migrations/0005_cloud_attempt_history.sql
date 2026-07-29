ALTER TABLE sessions
ADD COLUMN account_id TEXT NOT NULL DEFAULT 'primary';

CREATE TABLE learner_attempts (
  account_id TEXT NOT NULL DEFAULT 'primary',
  attempt_id TEXT NOT NULL,
  practice_id TEXT NOT NULL,
  title TEXT,
  skill TEXT CHECK (skill IN ('listening', 'reading', 'writing', 'speaking')),
  marking_mode TEXT NOT NULL CHECK (
    marking_mode IN ('server_marked', 'legacy_device', 'self_marked')
  ),
  submitted_at TEXT NOT NULL,
  received_at TEXT NOT NULL,
  server_sequence INTEGER NOT NULL UNIQUE,
  correct_count INTEGER NOT NULL CHECK (correct_count >= 0),
  total_count INTEGER NOT NULL CHECK (total_count >= 0),
  question_results_json TEXT NOT NULL CHECK (json_valid(question_results_json)),
  content_hash TEXT NOT NULL CHECK (
    length(content_hash) = 64 AND content_hash NOT GLOB '*[^a-f0-9]*'
  ),
  PRIMARY KEY (account_id, attempt_id),
  CHECK (correct_count <= total_count)
);

CREATE INDEX learner_attempts_account_sequence_idx
ON learner_attempts(account_id, server_sequence);
