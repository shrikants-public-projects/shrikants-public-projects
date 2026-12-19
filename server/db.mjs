import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { demoStart } from '../shared/domain.mjs'
import { loadSeed } from './seed.mjs'

export function transaction(db, run) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = run()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function openDatabase(filename = '.rounds/rounds.sqlite') {
  const existing=filename!==':memory:'&&existsSync(filename)
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true })
  const db = new DatabaseSync(filename)
  try {
    db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), day TEXT, generation TEXT);
      CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, name TEXT, status TEXT, created_at TEXT);
      CREATE TABLE IF NOT EXISTS contacts (
        id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id), name TEXT, email TEXT, role TEXT,
        UNIQUE (id, customer_id)
      );
      CREATE TABLE IF NOT EXISTS interactions (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
        customer_id TEXT NOT NULL REFERENCES customers(id), contact_id TEXT, type TEXT NOT NULL,
        occurred_at TEXT NOT NULL, notes TEXT NOT NULL, outcome TEXT, action_text TEXT, review_date TEXT,
        FOREIGN KEY (contact_id, customer_id) REFERENCES contacts(id, customer_id)
      );
      CREATE INDEX IF NOT EXISTS interactions_by_customer ON interactions(customer_id, occurred_at, sequence);
      CREATE TABLE IF NOT EXISTS insights (
        customer_id TEXT NOT NULL REFERENCES customers(id), history_hash TEXT NOT NULL,
        provider TEXT NOT NULL, model TEXT NOT NULL, prompt_version TEXT NOT NULL,
        generated_at TEXT NOT NULL, payload TEXT NOT NULL,
        PRIMARY KEY (customer_id, history_hash, provider, model, prompt_version)
      );
      CREATE TABLE IF NOT EXISTS actions (
        request_key TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id),
        status TEXT CHECK (status IN ('done', 'snoozed', 'dismissed')), until_date TEXT,
        draft TEXT
      );
      CREATE TABLE IF NOT EXISTS captures (
        id TEXT PRIMARY KEY, source TEXT NOT NULL, account_key TEXT NOT NULL, external_id TEXT NOT NULL,
        sender TEXT NOT NULL, subject TEXT NOT NULL, source_date TEXT NOT NULL, body TEXT NOT NULL,
        practice_id TEXT, contact_id TEXT, status TEXT NOT NULL DEFAULT 'pending'
          CHECK(status IN ('pending','accepted','ignored')),
        interaction_id TEXT, accepted_payload TEXT, created_at TEXT NOT NULL,
        UNIQUE(source,account_key,external_id)
      );
      CREATE TABLE IF NOT EXISTS mail_cursors (
        account_key TEXT NOT NULL, label_id TEXT NOT NULL, history_id TEXT NOT NULL,
        PRIMARY KEY(account_key,label_id)
      );
    `)
    if(existing&&db.prepare('PRAGMA user_version').get().user_version<2){
      const backup=filename+'.before-v2.sqlite'
      if(!existsSync(backup))db.prepare('VACUUM INTO ?').run(backup)
    }
    transaction(db, () => {
      const cols=new Set(db.prepare('PRAGMA table_info(captures)').all().map(c=>c.name))
      if(!cols.has('kind'))db.exec("ALTER TABLE captures ADD COLUMN kind TEXT NOT NULL DEFAULT 'email' CHECK(kind IN ('email','call'))")
      if(!cols.has('revision'))db.exec('ALTER TABLE captures ADD COLUMN revision INTEGER NOT NULL DEFAULT 1')
      if(!cols.has('source_timestamp'))db.exec('ALTER TABLE captures ADD COLUMN source_timestamp TEXT')
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS capture_interaction_unique ON captures(interaction_id) WHERE interaction_id IS NOT NULL;
        CREATE TABLE IF NOT EXISTS practice_images (
          practice_id TEXT PRIMARY KEY REFERENCES customers(id) ON DELETE CASCADE,
          revision TEXT NOT NULL, data BLOB NOT NULL);
        CREATE TABLE IF NOT EXISTS capture_jobs (
          id TEXT PRIMARY KEY, generation TEXT NOT NULL, state TEXT NOT NULL, consent_at TEXT NOT NULL,
          expires_at TEXT NOT NULL, checkpoint INTEGER NOT NULL DEFAULT -1, failure TEXT, capture_id TEXT REFERENCES captures(id));
        CREATE TABLE IF NOT EXISTS capture_segments (
          capture_id TEXT NOT NULL REFERENCES captures(id) ON DELETE CASCADE, segment_id INTEGER NOT NULL,
          start_ms INTEGER, end_ms INTEGER, text TEXT NOT NULL, PRIMARY KEY(capture_id,segment_id));
        CREATE TABLE IF NOT EXISTS capture_proposals (
          id TEXT PRIMARY KEY, capture_id TEXT NOT NULL REFERENCES captures(id) ON DELETE CASCADE,
          revision INTEGER NOT NULL, client_id TEXT NOT NULL, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS mail_backfill (
          account_key TEXT NOT NULL, label_id TEXT NOT NULL, page_token TEXT,
          PRIMARY KEY(account_key,label_id));
        CREATE TABLE IF NOT EXISTS mail_history_progress (
          account_key TEXT NOT NULL, label_id TEXT NOT NULL, start_cursor TEXT NOT NULL, page_token TEXT NOT NULL,
          PRIMARY KEY(account_key,label_id));
        PRAGMA user_version=2;`)
      db.exec("UPDATE capture_jobs SET state='interrupted',failure='restart' WHERE state IN ('recording','transcribing','created','retryable','interrupted')")
    })
    transaction(db, () => {
      if (!settings(db)) replaceSeed(db, loadSeed())
    })
    return db
  } catch (error) {
    db.close()
    throw error
  }
}

export function settings(db) {
  return db.prepare('SELECT day, generation FROM settings WHERE id = 1').get()
}

function replaceSeed(db, seed) {
  db.exec('DELETE FROM capture_jobs; DELETE FROM capture_proposals; DELETE FROM capture_segments; DELETE FROM captures; DELETE FROM mail_history_progress; DELETE FROM mail_backfill; DELETE FROM mail_cursors; DELETE FROM actions; DELETE FROM insights; DELETE FROM interactions; DELETE FROM contacts; DELETE FROM customers')
  const customer = db.prepare('INSERT INTO customers VALUES (?,?,?,?)')
  const contact = db.prepare('INSERT INTO contacts (id,customer_id,name,email,role) VALUES (?,?,?,?,?)')
  const interaction = db.prepare('INSERT INTO interactions (id,customer_id,contact_id,type,occurred_at,notes) VALUES (?,?,?,?,?,?)')
  for (const row of seed.customers) customer.run(...row)
  for (const row of seed.contacts) contact.run(...row)
  for (const row of seed.interactions.toSorted((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true }))) interaction.run(...row)
  db.prepare('INSERT OR REPLACE INTO settings VALUES (1,?,?)').run(demoStart, randomUUID())
}

export function reset(db, seed = loadSeed(), onReset = () => {}) {
  transaction(db, () => { replaceSeed(db, seed); onReset(db) })
}

export function practiceHistory(db, id, day) {
  return {
    contacts: db.prepare('SELECT * FROM contacts WHERE customer_id = ? ORDER BY id').all(id),
    events: db.prepare('SELECT * FROM interactions WHERE customer_id = ? AND occurred_at <= ? ORDER BY occurred_at DESC, sequence DESC').all(id, day),
  }
}
