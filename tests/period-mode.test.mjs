import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

// Menguji source asli parts/, bukan salinan: helper berada di dalam IIFE sehingga
// diekstrak memakai marker yang sama seperti fungsi produksi.
const src = readFileSync(new URL('../src/app/parts/pin-format-utils.js', import.meta.url), 'utf8');
const from = src.indexOf('  // Transaksi lama tanpa penanda');
const to = src.indexOf('  function formatDate(d) {');
assert.ok(from > 0 && to > from, 'marker helper periode tidak ditemukan di pin-format-utils.js');
const body = src.slice(from, to);

function makeHelpers(payday, paydayMode, sampleTx) {
  return new Function(
    'payday', 'paydayMode', 'accounts', 'sampleTx', 'isOpeningBalanceTx', 'formatDate',
    `${body}\nreturn { getTxPeriodMode, isTxInActivePeriod, getPeriodInfo };`
  )(payday, paydayMode, [{ balance: 100000 }], sampleTx, () => false, d => d.toISOString().slice(0, 10));
}

const legacy = { id: 1, date: '2026-11-05', type: 'expense', amount: 10000 }; // tanpa tag = data lama
const monthly = { id: 2, date: '2026-11-06', type: 'expense', amount: 20000, periodMode: 'monthly' };
const weekly = { id: 3, date: '2026-11-12', type: 'income', amount: 30000, periodMode: 'weekly' };
const tx = [legacy, monthly, weekly];

test('transaksi lama tanpa tag dianggap bulanan', () => {
  const { getTxPeriodMode, isTxInActivePeriod } = makeHelpers(25, 'monthly', tx);
  assert.equal(getTxPeriodMode(legacy), 'monthly');
  assert.equal(isTxInActivePeriod(legacy), true);
  assert.equal(isTxInActivePeriod(monthly), true);
  assert.equal(isTxInActivePeriod(weekly), false);
});

test('bulanan: jendela tanggal gajian dan data weekly tidak ikut terhitung', () => {
  const { getPeriodInfo } = makeHelpers(25, 'monthly', tx);
  const info = getPeriodInfo(new Date(2026, 10, 10)); // 10 Nov 2026
  assert.equal(info.startKey, '2026-10-25');
  assert.equal(info.endKey, '2026-11-24');
  assert.equal(info.expense, 30000, 'lama + monthly, tanpa weekly');
  assert.equal(info.income, 0);
});

test('mingguan: jendela 7 hari bergulir dan selalu memuat hari ini', () => {
  const { getPeriodInfo } = makeHelpers(25, 'weekly', tx);
  const today = new Date(2026, 10, 10);
  const info = getPeriodInfo(today);
  assert.equal(info.startKey, '2026-11-09');
  assert.equal(info.endKey, '2026-11-15');
  assert.equal(info.sisaHari, 6);
  assert.ok(info.start <= today && info.end >= today, 'hari ini harus berada di dalam jendela');
  assert.equal(info.income, 30000, 'hanya data weekly');
  assert.equal(info.expense, 0, 'data bulanan tidak ikut terhitung');
  assert.equal(tx.length, 3, 'tidak ada transaksi yang hilang');
});

test('mingguan: bergulir lintas bulan dan saat hari ini tepat tanggal gajian', () => {
  const { getPeriodInfo } = makeHelpers(25, 'weekly', tx);
  const lintasBulan = getPeriodInfo(new Date(2026, 10, 24));
  assert.equal(lintasBulan.startKey, '2026-11-23');
  assert.equal(lintasBulan.endKey, '2026-11-29');
  assert.ok(lintasBulan.start <= new Date(2026, 10, 24) && lintasBulan.end >= new Date(2026, 10, 24));

  const tepatGajian = getPeriodInfo(new Date(2026, 10, 25));
  assert.equal(tepatGajian.startKey, '2026-11-19');
  assert.equal(tepatGajian.endKey, '2026-11-25');
  assert.equal(tepatGajian.sisaHari, 1);
});

test('saldo periode = pemasukan - pengeluaran; transfer tidak dihitung, biaya admin dihitung', () => {
  const txs = [
    { id: 1, date: '2026-11-10', type: 'income', amount: 5000000, category: 'Gaji' },
    { id: 2, date: '2026-11-11', type: 'expense', amount: 200000, category: 'Makan' },
    // transfer pair (tidak boleh memengaruhi pemasukan/pengeluaran periode)
    { id: 3, date: '2026-11-12', type: 'transfer', amount: 100000, category: 'Transfer', transferGroupId: 3, fromAccount: 'A', toAccount: 'B', account: 'A → B' },
    { id: 4, date: '2026-11-12', type: 'income', amount: 100000, category: 'Transfer', transferGroupId: 3, account: 'B' },
    // biaya admin transfer = pengeluaran nyata
    { id: 5, date: '2026-11-12', type: 'expense', amount: 1500, category: 'Pengeluaran Keuangan Lainnya', sub: 'Biaya admin', transferGroupId: 3, transferFee: true, account: 'A' },
  ];
  // makeHelpers stub isOpeningBalanceTx = false; saldo awal diverifikasi terpisah.
  const { getPeriodInfo } = makeHelpers(25, 'monthly', txs);
  const info = getPeriodInfo(new Date(2026, 10, 15)); // 15 Nov 2026 => periode 25 Okt - 24 Nov
  assert.equal(info.income, 5000000);
  assert.equal(info.expense, 201500); // 200000 + 1500 admin
  assert.equal(info.saldoPeriode, 5000000 - 201500);
  assert.equal(info.jatah, Math.floor((5000000 - 201500) / info.sisaHari));
  assert.equal(info.startKey, '2026-10-25');
  assert.equal(info.endKey, '2026-11-24');
});

test('saldo awal tidak dihitung sebagai pemasukan periode', () => {
  const txs = [
    { id: 1, date: '2026-11-10', type: 'income', amount: 100000, category: 'Gaji' },
    { id: 2, date: '2026-11-01', type: 'income', amount: 999999, category: 'Saldo awal' },
  ];
  const { getPeriodInfo } = new Function(
    'payday', 'paydayMode', 'accounts', 'sampleTx', 'isOpeningBalanceTx', 'formatDate',
    `${body}\nreturn { getPeriodInfo };`
  )(25, 'monthly', [{ balance: 0 }], txs, (t) => t.category === 'Saldo awal' || t.category === 'Penyesuaian saldo', d => d.toISOString().slice(0, 10));
  const info = getPeriodInfo(new Date(2026, 10, 15));
  assert.equal(info.income, 100000);
});
