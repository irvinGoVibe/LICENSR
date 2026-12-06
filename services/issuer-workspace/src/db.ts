import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export function openDatabase(dataDir = Bun.env.DATA_DIR ?? "data"): Database {
  if (dataDir !== ":memory:") mkdirSync(dataDir, { recursive: true });
  const db = new Database(dataDir === ":memory:" ? ":memory:" : join(dataDir, "issuer-workspace.sqlite"), {
    create: true, strict: true,
  });
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA recursive_triggers = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS issuer (
      address TEXT PRIMARY KEY,
      profile TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS issuer_application (
      id TEXT PRIMARY KEY,
      issuer_address TEXT NOT NULL REFERENCES issuer(address),
      status TEXT NOT NULL CHECK (status IN ('draft', 'submitted', 'needs_info', 'approved', 'rejected')),
      submitted_at TEXT,
      profile TEXT,
      admin_comment TEXT,
      decided_at TEXT,
      decided_by TEXT
    );
    CREATE INDEX IF NOT EXISTS issuer_application_address ON issuer_application(issuer_address);

    CREATE TABLE IF NOT EXISTS application_decision (
      application_id TEXT NOT NULL REFERENCES issuer_application(id),
      status TEXT NOT NULL CHECK (status IN ('needs_info', 'approved', 'rejected')),
      comment TEXT NOT NULL,
      decided_at TEXT NOT NULL,
      decided_by TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS application_decision_application ON application_decision(application_id);

    CREATE TABLE IF NOT EXISTS project (
      id TEXT PRIMARY KEY,
      issuer_address TEXT NOT NULL REFERENCES issuer(address),
      name TEXT NOT NULL,
      area TEXT NOT NULL CHECK (area = 'x402'),
      created_at TEXT NOT NULL,
      template TEXT NOT NULL DEFAULT 'x402' CHECK (template IN ('x402', 'bloxchain'))
    );
    CREATE INDEX IF NOT EXISTS project_issuer ON project(issuer_address);

    CREATE TABLE IF NOT EXISTS step_state (
      project_id TEXT PRIMARY KEY REFERENCES project(id),
      step TEXT NOT NULL CHECK (step IN ('overview', 'sources', 'requirements', 'scenarios', 'run', 'verified_package', 'submitted')),
      revision INTEGER NOT NULL CHECK (revision > 0),
      verified_run_id TEXT REFERENCES run(id)
    );

    CREATE TABLE IF NOT EXISTS document (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      name TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS document_project ON document(project_id);

    CREATE TABLE IF NOT EXISTS document_version (
      document_id TEXT NOT NULL REFERENCES document(id),
      version INTEGER NOT NULL,
      body TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      bytes INTEGER NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (document_id, version)
    );

    CREATE TABLE IF NOT EXISTS methodology_version (
      project_id TEXT NOT NULL REFERENCES project(id),
      revision INTEGER NOT NULL,
      data TEXT NOT NULL,
      snapshot TEXT,
      fixed_at TEXT,
      PRIMARY KEY (project_id, revision),
      CHECK ((snapshot IS NULL) = (fixed_at IS NULL))
    );
    CREATE TRIGGER IF NOT EXISTS methodology_fixed_update
      BEFORE UPDATE ON methodology_version WHEN OLD.fixed_at IS NOT NULL
      BEGIN SELECT RAISE(ABORT, 'Fixed methodology is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS methodology_fixed_delete
      BEFORE DELETE ON methodology_version WHEN OLD.fixed_at IS NOT NULL
      BEGIN SELECT RAISE(ABORT, 'Fixed methodology is immutable'); END;

    CREATE TABLE IF NOT EXISTS change_proposal (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      base_revision INTEGER NOT NULL,
      change TEXT NOT NULL,
      diff TEXT NOT NULL,
      sensitive_fields TEXT NOT NULL,
      reason TEXT NOT NULL,
      proposed_by TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'rejected')),
      created_at TEXT NOT NULL,
      reviewed_at TEXT,
      grant_id TEXT
    );
    CREATE INDEX IF NOT EXISTS proposal_project ON change_proposal(project_id);

    -- One row per project: its share of the issuer quota (Workspace.counters sums the issuer's rows against
    -- ISSUER_CELL_QUOTA). cell_quota is the former per-project quota, kept as a per-project upper bound.
    CREATE TABLE IF NOT EXISTS counters (
      project_id TEXT PRIMARY KEY REFERENCES project(id),
      cell_quota INTEGER NOT NULL DEFAULT 20,
      cells_used INTEGER NOT NULL DEFAULT 0 CHECK (cells_used >= 0),
      cells_reserved INTEGER NOT NULL DEFAULT 0 CHECK (cells_reserved >= 0),
      CHECK (cell_quota >= cells_used + cells_reserved)
    );

    CREATE TABLE IF NOT EXISTS run (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      revision INTEGER NOT NULL,
      idempotency_key TEXT NOT NULL,
      request_hash TEXT NOT NULL,
      input_hash TEXT NOT NULL,
      plan TEXT NOT NULL,
      retry_of TEXT REFERENCES run(id),
      status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
      budget_micros INTEGER NOT NULL CHECK (budget_micros >= 0),
      reserved_micros INTEGER NOT NULL CHECK (reserved_micros >= 0),
      held_cells INTEGER NOT NULL DEFAULT 0 CHECK (held_cells >= 0),
      spent_micros INTEGER NOT NULL DEFAULT 0 CHECK (spent_micros >= 0),
      result TEXT,
      matches INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      created_at TEXT NOT NULL,
      completed_at TEXT,
      UNIQUE (project_id, idempotency_key),
      FOREIGN KEY (project_id, revision) REFERENCES methodology_version(project_id, revision),
      CHECK (budget_micros >= reserved_micros + spent_micros)
    );

    CREATE TABLE IF NOT EXISTS package (
      project_id TEXT NOT NULL REFERENCES project(id),
      digest TEXT NOT NULL,
      revision INTEGER NOT NULL,
      manifest TEXT NOT NULL,
      receipt TEXT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (project_id, digest),
      FOREIGN KEY (project_id, revision) REFERENCES methodology_version(project_id, revision)
    );

    CREATE TABLE IF NOT EXISTS agent_submission (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      package_digest TEXT NOT NULL,
      master_uid TEXT NOT NULL,
      applicant TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      code_digest TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id, package_digest) REFERENCES package(project_id, digest),
      UNIQUE(master_uid, applicant, agent_name, code_digest)
    );
    CREATE INDEX IF NOT EXISTS agent_submission_project ON agent_submission(project_id, created_at);

    CREATE TABLE IF NOT EXISTS external_agent_submission (
      id TEXT PRIMARY KEY,
      master_uid TEXT NOT NULL,
      applicant TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      code_digest TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(master_uid, applicant, agent_id, code_digest)
    );

    CREATE TABLE IF NOT EXISTS agent_card_intake (
      applicant TEXT PRIMARY KEY,
      agent_id TEXT
    );

    CREATE TABLE IF NOT EXISTS workflow_control_result (
      issuer_address TEXT NOT NULL REFERENCES issuer(address),
      template TEXT NOT NULL CHECK (template IN ('x402', 'bloxchain')),
      report TEXT NOT NULL,
      PRIMARY KEY (issuer_address, template)
    );

    CREATE TABLE IF NOT EXISTS listing (
      project_id TEXT PRIMARY KEY REFERENCES project(id),
      price_micros INTEGER NOT NULL CHECK (price_micros BETWEEN 10000 AND 1000000000 AND price_micros % 10000 = 0),
      summary TEXT NOT NULL,
      package_digest TEXT,
      published_at TEXT,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (project_id, package_digest) REFERENCES package(project_id, digest),
      CHECK ((package_digest IS NULL) = (published_at IS NULL))
    );

    CREATE TABLE IF NOT EXISTS listing_publication (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      package_digest TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      price_micros INTEGER NOT NULL,
      purpose TEXT,
      requirements TEXT,
      issuer_name TEXT,
      published_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (project_id, package_digest),
      FOREIGN KEY (project_id, package_digest) REFERENCES package(project_id, digest)
    );

    CREATE TABLE IF NOT EXISTS programme_transfer (
      previous_project_id TEXT PRIMARY KEY REFERENCES project(id),
      previous_version_id TEXT NOT NULL REFERENCES listing_publication(id),
      programme_id TEXT NOT NULL REFERENCES project(id),
      successor_project_id TEXT NOT NULL UNIQUE REFERENCES project(id),
      successor_version_id TEXT NOT NULL REFERENCES listing_publication(id),
      decided_by TEXT NOT NULL,
      transferred_at TEXT NOT NULL
    );
  `);
  addColumn(db, "change_proposal", "grant_id", "TEXT");
  // Projects created before templates are x402 projects.
  addColumn(db, "project", "template", "TEXT NOT NULL DEFAULT 'x402' CHECK (template IN ('x402', 'bloxchain'))");
  addColumn(db, "listing", "public_title", "TEXT");
  addColumn(db, "listing", "purpose", "TEXT");
  addColumn(db, "listing", "requirements", "TEXT");
  addColumn(db, "agent_submission", "agent_id", "TEXT");
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS agent_submission_identity
    ON agent_submission(master_uid, applicant, agent_id, code_digest) WHERE agent_id IS NOT NULL`);
  db.exec(`
    INSERT INTO listing_publication (id, project_id, package_digest, title, summary, price_micros,
      purpose, requirements, issuer_name, published_at, updated_at)
    SELECT lower(hex(randomblob(16))), l.project_id, l.package_digest, COALESCE(l.public_title, p.name),
      l.summary, l.price_micros, l.purpose, l.requirements, NULLIF(json_extract(i.profile, '$.name'), ''),
      l.published_at, l.updated_at
    FROM listing l JOIN project p ON p.id = l.project_id JOIN issuer i ON i.address = p.issuer_address
    WHERE l.published_at IS NOT NULL
    ON CONFLICT (project_id, package_digest) DO NOTHING
  `);
  return db;
}

/**
 * Adds a column to a table created by an earlier schema version. Idempotent: when another process opening the same
 * database adds the column between the check and the ALTER, SQLite answers "duplicate column name" and the column is
 * there, so that is success.
 */
export function addColumn(db: Database, table: string, column: string, definition: string) {
  const exists = () => db.query<{ name: string }, []>(`PRAGMA table_info(${table})`).all().some(entry => entry.name === column);
  if (exists()) return;
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  } catch (error) {
    if (!/duplicate column name/i.test(String(error)) || !exists()) throw error;
  }
}
