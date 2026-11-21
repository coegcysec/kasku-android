import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import assert from 'node:assert/strict';

// SQL diambil dari source asli native-bridge.js agar test menguji perintah yang
// benar-benar dikirim ke SQLite, bukan salinan yang bisa menyimpang.
const bridge = readFileSync(new URL('../www/assets/js/native-bridge.js', import.meta.url), 'utf8');

const alter = bridge.match(/await run\("(ALTER TABLE transactions ADD COLUMN period_mode[^"]+)"\)/);
assert.ok(alter, 'perintah ALTER period_mode tidak ditemukan di native-bridge.js');

const insert = bridge.match(/statement:\s*`(INSERT INTO transactions[\s\S]*?VALUES \([^)]*\))`/);
assert.ok(insert, 'INSERT transactions tidak ditemukan di native-bridge.js');
const insertSql = insert[1].replace(/\s+/g, ' ').trim();
assert.match(insertSql, /period_mode\)/, 'INSERT source asli harus menyertakan period_mode');
const placeholders = (insertSql.match(/\?/g) || []).length;

function legacyDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE transactions (
      id INTEGER PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('expense','income','transfer')),
      amount INTEGER NOT NULL CHECK (amount > 0),
      merchant TEXT NOT NULL, category TEXT NOT NULL,
      subcategory TEXT NOT NULL DEFAULT '', account TEXT NOT NULL,
      date TEXT NOT NULL, time TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
      from_account TEXT, to_account TEXT, fee INTEGER NOT NULL DEFAULT 0,
      transfer_group_id INTEGER, transfer_fee INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO transactions (id,type,amount,merchant,category,account,date)
    VALUES (1,'expense',50000,'Kopi','Makanan','Cash','2026-11-05'),
           (2,'income',3000000,'Gajian','Gaji','Cash','2026-11-01');
  `);
  return db;
}

test('skema lama tidak memiliki kolom period_mode', () => {
  const db = legacyDb();
  const cols = db.prepare('PRAGMA table_info(transactions)').all().map(c => c.name);
  assert.equal(cols.includes('period_mode'), false);
  db.close();
});

test('ALTER source asli menambah period_mode DEFAULT monthly tanpa mengubah baris lama', () => {
  const db = legacyDb();
  const before = db.prepare('SELECT COUNT(*) AS n, SUM(amount) AS total FROM transactions').get();
  db.exec(alter[1]);
  const after = db.prepare(`
    SELECT COUNT(*) AS n, SUM(amount) AS total,
           SUM(CASE WHEN period_mode='monthly' THEN 1 ELSE 0 END) AS monthly
    FROM transactions
  `).get();
  assert.deepEqual({ ...after }, { n: before.n, total: before.total, monthly: before.n });
  db.close();
});

test('INSERT source asli menyimpan periodMode weekly dengan 16 placeholder', () => {
  assert.equal(placeholders, 16, 'jumlah placeholder INSERT harus 16');
  const db = legacyDb();
  db.exec(alter[1]);
  const stmt = db.prepare(insertSql);
  stmt.run(3, 'expense', 10000, 'Makan', 'Makanan', '', 'Cash', '2026-11-06',
    '12:00', '', null, null, 0, null, 0, 'weekly');
  const rows = db.prepare('SELECT id, period_mode, amount FROM transactions ORDER BY id').all();
  assert.deepEqual([...rows].map(r => r.period_mode), ['monthly', 'monthly', 'weekly']);
  assert.equal(rows[2].amount, 10000);
  db.close();
});

test('SELECT source asli mengembalikan period_mode sebagai periodMode', () => {
  assert.match(bridge, /period_mode AS periodMode FROM transactions/);
});
