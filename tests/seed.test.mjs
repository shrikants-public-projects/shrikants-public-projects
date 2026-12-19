import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase, reset, settings } from '../server/db.mjs'
import { loadSeed, parseCsv } from '../server/seed.mjs'

test('seed counts persist and a malformed reset rolls back', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rounds-'))
  const path = join(dir, 'test.sqlite')
  try {
    openDatabase(path).close()
    const db = openDatabase(path)
    try {
      const count = table => db.prepare('SELECT count(*) AS total FROM ' + table).get().total
      assert.deepEqual(['customers', 'contacts', 'interactions'].map(count), [12, 15, 56])
      const old = settings(db)
      const broken = loadSeed()
      broken.interactions[0][2] = 'contact_015'
      assert.throws(() => reset(db, broken), /FOREIGN KEY/)
      assert.deepEqual(settings(db), old)
      assert.equal(count('interactions'), 56)
    } finally { db.close() }
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('CSV honors escaped quotes, commas and multiline fields', () => {
  assert.deepEqual(parseCsv('name,note\r\nA,"Hello, ""world""\nHello!"\r\n'), [
    ['name','note'], ['A','Hello, "world"\nHello!'],
  ])
  assert.throws(() => parseCsv('a,"unterminated'), /Unterminated/)
})
