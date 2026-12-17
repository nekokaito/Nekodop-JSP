const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');

test('a listing edit returns an approved listing to pending in the same update', () => {
  const jsp = readFileSync(join(__dirname, '../src/main/webapp/update-cat.jsp'), 'utf8');
  const update = jsp.match(/prepareStatement\(\s*("UPDATE cats SET cat_name=.*?)\)\)/s);
  assert.ok(update, 'Expected an owner listing update');
  const sql = Array.from(update[1].matchAll(/"([^"]*)"/g), ([, part]) => part).join('');

  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`
      CREATE TABLE cats (
        id TEXT PRIMARY KEY, cat_owner_id TEXT, is_approved INTEGER,
        cat_name TEXT, cat_image TEXT, cat_video TEXT, cat_age TEXT, cat_gender TEXT,
        cat_breed TEXT, cat_description TEXT, owner_address TEXT, additional_information TEXT
      );
      INSERT INTO cats (id, cat_owner_id, is_approved, cat_name) VALUES
        ('approved', 'owner', 1, 'Original'), ('pending', 'owner', 0, 'Original'),
        ('rejected', 'owner', 2, 'Original'), ('another', 'other-owner', 1, 'Original');
    `);
    const edit = db.prepare(sql);
    for (const id of ['approved', 'pending', 'rejected', 'another']) {
      const result = edit.run('Edited', null, null, '1 year', 'Female', 'Mixed', '', '', '', id, 'owner');
      assert.equal(result.changes, id === 'another' ? 0 : 1);
    }
    const listings = db.prepare('SELECT id, cat_name, is_approved FROM cats ORDER BY id').all();
    assert.deepEqual(listings.map(row => [row.id, row.cat_name, row.is_approved]), [
      ['another', 'Original', 1],
      ['approved', 'Edited', 0],
      ['pending', 'Edited', 0],
      ['rejected', 'Edited', 2],
    ]);
  } finally {
    db.close();
  }
});
