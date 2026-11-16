import { Capacitor } from '@capacitor/core';
import { CapacitorNfc } from '@capgo/capacitor-nfc';

const NFC_BRANDS = [
  { key: 'mandiri', label: 'Mandiri e-money' },
  { key: 'flazz', label: 'BCA Flazz' },
  { key: 'tapcash', label: 'BNI TapCash' },
  { key: 'brizzi', label: 'BRI Brizzi' },
  { key: 'unknown', label: 'Tidak diketahui' }
];

// Sumber AID/probe (publik/OSS, dikutip; READ-ONLY). Tidak mengarang AID.
// - BNI TapCash AID: Proxmark3 client/resources/aidlist.json (RfidResearchGroup/proxmark3)
//   https://github.com/RfidResearchGroup/proxmark3/blob/master/client/resources/aidlist.json
//   AID A000424E49100001, A000424E49999999 (BNI TapCash, stored-value/transport). SELECT AID saja;
//   tidak ada spes perintah baca saldo publik yang diverifikasi di sini.
// - Mandiri e-money (contoh alur APDU read-only, komunitas/OSS):
//   agusibrahim/emoney_reader_demo (MIT) https://github.com/agusibrahim/emoney_reader_demo
//   SELECT AID 00A4040008000000000000000001, baca saldo 00B500000A (tafsiran saldo bcd_le_4,
//   BELUM TERVERIFIKASI terhadap spes issuer resmi). Hanya baca, tidak tulis/top-up/ubah saldo.
// - BCA Flazz, BRI Brizzi: tidak ada AID/spes baca saldo publik jelas yang dieksekusi di sini (tidak mengarang).
const PUBLIC_PROBES = [
  { label: 'Mandiri e-money (demo OSS: agusibrahim/emoney_reader_demo)', brand: 'mandiri', aidHex: '00A4040008000000000000000001', readBalanceCmdHex: '00B500000A', balanceEncoding: 'bcd_le_4', source: 'https://github.com/agusibrahim/emoney_reader_demo' },
  { label: 'BNI TapCash (AID Proxmark3 aidlist)', brand: 'tapcash', aidHex: '00A4040007A000424E49100001', source: 'https://github.com/RfidResearchGroup/proxmark3/blob/master/client/resources/aidlist.json' },
  { label: 'BNI TapCash alt (AID Proxmark3 aidlist)', brand: 'tapcash', aidHex: '00A4040007A000424E49999999', source: 'https://github.com/RfidResearchGroup/proxmark3/blob/master/client/resources/aidlist.json' }
];

function bytesToHex(bytes) {
  if (!Array.isArray(bytes)) return (typeof bytes === 'string' ? bytes : '');
  return bytes.map(b => Number(b & 0xff).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function maskUid(uidHex) {
  const s = String(uidHex || '').replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  if (!s) return '(tidak tersedia)';
  const bytes = s.match(/.{1,2}/g) || [];
  if (bytes.length <= 4) return '••••' + bytes.slice(-2).join('');
  return bytes.slice(0, 2).join('') + '…' + bytes.slice(-2).join('');
}

function normalizeTag(event) {
  const tag = event?.tag || event || {};
  // dukung bentuk dari Capgo (tag.id array) maupun native (id hex)
  let idHex = '';
  let idBytes = [];
  if (Array.isArray(tag.id)) { idBytes = tag.id; idHex = bytesToHex(tag.id); }
  else if (Array.isArray(tag.idBytes)) { idBytes = tag.idBytes; idHex = bytesToHex(tag.idBytes); }
  else if (typeof tag.id === 'string') { idHex = tag.id.toUpperCase(); }

  const techTypes = Array.isArray(tag.techTypes) ? tag.techTypes : [];
  return {
    eventType: event?.type || 'tag',
    uid: idHex,
    uidMasked: maskUid(idHex),
    idBytes,
    techTypes,
    tagType: tag.type || null,
    maxSize: tag.maxSize ?? null,
    isWritable: tag.isWritable ?? null,
    canMakeReadOnly: tag.canMakeReadOnly ?? null,
    ndefRecords: Array.isArray(tag.ndefMessage) ? tag.ndefMessage : (Array.isArray(tag.ndefRecords) ? tag.ndefRecords : []),
    details: tag.details || null,
    probes: Array.isArray(tag.probes) ? tag.probes : [],
    raw: tag
  };
}

function emptyResult(reason, brand = null) {
  return {
    supported: false,
    brand,
    balance: null,
    history: [],
    reason: reason || 'Kartu/format tidak didukung atau data saldo/riwayat tidak dapat dibaca.',
    confidence: 'none'
  };
}

const parsers = {
  generic() { return emptyResult('Format e-money tidak dikenali atau data saldo/riwayat tidak terbuka tanpa spesifikasi penerbit.'); },
  mandiri() { return emptyResult('Parser Mandiri e-money belum memiliki spesifikasi penerbit resmi. Baca saldo diagnostik (jika ada) bersifat tafsiran belum terverifikasi.', 'mandiri'); },
  flazz() { return emptyResult('Parser BCA Flazz belum memiliki spesifikasi penerbit (AID/struktur/akses).', 'flazz'); },
  tapcash() { return emptyResult('Parser BNI TapCash belum memiliki spesifikasi penerbit (AID/struktur/akses).', 'tapcash'); },
  brizzi() { return emptyResult('Parser BRI Brizzi belum memiliki spesifikasi penerbit (AID/struktur/akses).', 'brizzi'); }
};

function runParser(tag, brandKey) {
  const key = brandKey && parsers[brandKey] ? brandKey : 'generic';
  try {
    const result = parsers[key](tag) || emptyResult();
    result.brand = result.brand || (key !== 'generic' ? key : null);
    // Jika probing diagnostik native menghasilkan tafsiran saldo read-only (belum terverifikasi),
    // tampilkan sebagai info saldo (parser tetap best-effort).
    const probes = Array.isArray(tag?.probes) ? tag.probes : [];
    for (const p of probes) {
      if (p && p.accepted && p.balanceOk && p.balanceInterpretation && typeof p.balanceInterpretation.value === 'number') {
        if (result.balance == null) {
          result.balance = p.balanceInterpretation.value;
          result.balanceRawHex = p.balanceRawHex || p.balanceResponseHex || '';
          result.balanceInterpretationNote = 'tafsiran, belum terverifikasi';
          result.balanceSource = p.label || '';
        }
      }
    }
    result.history = Array.isArray(result.history) ? result.history.slice(0, 10) : [];
    return result;
  } catch (e) {
    return emptyResult(`Gagal membaca kartu: ${e?.message || 'error'}`, key !== 'generic' ? key : null);
  }
}

let scanListeners = [];
let active = false;

function getNativeDiag() {
  try { return Capacitor.isNativePlatform() ? Capacitor.registerPlugin('NfcDiagnostic') : null; } catch { return null; }
}

async function isSupported() {
  if (!Capacitor.isNativePlatform()) {
    return { supported: false, status: 'NO_NFC', reason: 'NFC hanya tersedia di aplikasi Android dengan perangkat ber-NFC.' };
  }
  const native = getNativeDiag();
  if (native && native.getStatus) {
    try {
      const st = await native.getStatus();
      const supported = Boolean(st?.supported);
      const status = st?.status || (supported ? 'NFC_OK' : 'NO_NFC');
      return { supported, status, reason: supported ? '' : 'Perangkat tidak memiliki NFC.' };
    } catch {}
  }
  try {
    const res = await CapacitorNfc.isSupported();
    let status = 'NFC_OK';
    try { const st = await CapacitorNfc.getStatus(); status = st?.status || status; } catch {}
    const supported = Boolean(res?.supported);
    return { supported, status, reason: supported ? '' : 'Perangkat tidak memiliki NFC.' };
  } catch (e) {
    return { supported: false, status: 'NO_NFC', reason: e?.message || 'NFC tidak tersedia.' };
  }
}

function friendlyScanError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  if (msg.includes('tag was lost') || msg.includes('taglost') || msg.includes('tag lost') || msg.includes('transceive failed')) {
    return 'Kartu terlepas saat dibaca (TagLost). Tempelkan kembali kartu dan tahan stabil hingga pembacaan selesai.';
  }
  if (msg.includes('timeout') || msg.includes('timed out')) {
    return 'Waktu baca habis (timeout). Tempelkan kembali kartu dan coba lagi.';
  }
  if (msg.includes('cancel')) {
    return 'Scan dibatalkan.';
  }
  if (msg.includes('disabled')) {
    return 'NFC nonaktif. Aktifkan NFC di pengaturan perangkat, lalu tempelkan kartu kembali.';
  }
  if (msg.includes('no nfc') || msg.includes('not supported')) {
    return 'Perangkat/NFC tidak tersedia. Pastikan perangkat mendukung NFC dan aktif.';
  }
  return err?.message || 'Terjadi kesalahan saat membaca NFC. Coba tempelkan kartu kembali.';
}

async function startScan(onTag, onError, options = {}) {
  const support = await isSupported();
  if (!support.supported) throw new Error(support.reason || 'NFC tidak didukung pada perangkat ini.');
  if (support.status === 'NFC_DISABLED') throw new Error('NFC nonaktif. Aktifkan NFC di pengaturan perangkat.');

  await stopScan();
  active = true;

  // Mode diagnostik / probing: gunakan plugin native (IsoDep transceive, detail tag) bila tersedia.
  const native = getNativeDiag();
  if (options && options.diagnostic && native && native.startDiagnosticScan) {
    try {
      const result = await native.startDiagnosticScan({
        flags: Number.isInteger(options.androidReaderModeFlags) ? options.androidReaderModeFlags : (0x01|0x02|0x04|0x08|0x80),
        timeoutMs: Number.isInteger(options.timeoutMs) ? options.timeoutMs : 30000,
        probes: Array.isArray(options.probes) ? options.probes : PUBLIC_PROBES
      });
      if (!active) return;
      active = false;
      const tag = normalizeTag(result);
      onTag && onTag(tag);
      return;
    } catch (e) {
      active = false;
      const err = new Error(friendlyScanError(e));
      err.code = e?.code;
      throw err;
    }
  }

  const handler = (event) => {
    if (!active) return;
    try { onTag && onTag(normalizeTag(event)); } catch (e) { onError && onError(new Error(friendlyScanError(e))); }
  };
  const listeners = [];
  for (const name of ['nfcEvent', 'tagDiscovered']) {
    try { listeners.push(await CapacitorNfc.addListener(name, handler)); } catch {}
  }
  scanListeners = listeners.filter(Boolean);
  const scanOpts = {
    alertMessage: options.alertMessage || 'Tempelkan kartu e-money ke bagian belakang ponsel.',
    invalidateAfterFirstRead: false
  };
  if (Number.isInteger(options.androidReaderModeFlags)) {
    scanOpts.androidReaderModeFlags = options.androidReaderModeFlags;
  }
  await CapacitorNfc.startScanning(scanOpts);
}

async function stopScan() {
  active = false;
  for (const l of scanListeners) { try { await l.remove(); } catch {} }
  scanListeners = [];
  try { const native = getNativeDiag(); if (native && native.stopDiagnosticScan) await native.stopDiagnosticScan(); } catch {}
  try { await CapacitorNfc.stopScanning(); } catch {}
}

async function showSettings() {
  try { await CapacitorNfc.showSettings(); } catch {}
}

// ==================== MODE DIAGNOSTIK (read-only) ====================
// HANYA BACA: tidak ada tulis ke kartu/top-up/ubah saldo/brute-force kunci.
// Data diagnostik hanya di memori & hasil salin; jangan disimpan/kirim.
// Sumber probe/AID (publik/OSS) dicantumkan di PUBLIC_PROBES & hasil; tidak mengarang AID/spes.

function val(v, na = 'N/A') { return (v === null || v === undefined || v === '') ? na : v; }

function buildDiagnosticReport(tag) {
  const t = tag || {};
  const techs = Array.isArray(t.techTypes) ? t.techTypes : [];
  const ndef = Array.isArray(t.ndefRecords) ? t.ndefRecords : [];
  const d = t.details || {};
  const uidMasked = t.uidMasked || maskUid(t.uid || '');
  const lines = [];
  lines.push('KasKu NFC - Mode Diagnostik (READ-ONLY)');
  lines.push('Waktu: ' + new Date().toISOString());
  lines.push('');
  lines.push('[Tag]');
  lines.push('Teknologi tag: ' + (techs.length ? techs.join(', ') : '(tidak terdeteksi)'));
  lines.push('Tipe tag (plugin): ' + val(t.tagType, 'N/A'));
  lines.push('Event: ' + val(t.eventType, 'tag'));
  lines.push('UID (tersamar, 2 byte awal+akhir): ' + uidMasked);
  lines.push('maxSize (plugin): ' + (t.maxSize != null ? (t.maxSize + ' byte') : 'N/A'));
  lines.push('isWritable: ' + (t.isWritable == null ? 'N/A' : String(t.isWritable)));
  lines.push('canMakeReadOnly: ' + (t.canMakeReadOnly == null ? 'N/A' : String(t.canMakeReadOnly)));
  lines.push('NDEF records: ' + (ndef.length ? (ndef.length + ' record') : '0 / tidak ada'));
  lines.push('');
  lines.push('[NfcA]');
  if (d.nfcA) {
    lines.push('ATQA: ' + val(d.nfcA.atqa, 'N/A'));
    lines.push('SAK: ' + val(d.nfcA.sak, 'N/A'));
    if (d.nfcA.maxTransceiveLength != null) lines.push('Max transceive length (NfcA): ' + d.nfcA.maxTransceiveLength);
    if (d.nfcA.timeout != null) lines.push('Timeout (ms): ' + d.nfcA.timeout);
  } else {
    lines.push('ATQA: N/A (tidak tersedia/tidak diekspos)');
    lines.push('SAK: N/A (tidak tersedia/tidak diekspos)');
  }
  lines.push('');
  lines.push('[IsoDep]');
  if (d.isoDep) {
    lines.push('Historical bytes: ' + val(d.isoDep.historicalBytes, 'N/A'));
    lines.push('Hi-layer response: ' + val(d.isoDep.hiLayerResponse, 'N/A'));
    if (d.isoDep.maxTransceiveLength != null) lines.push('Max transceive length (IsoDep): ' + d.isoDep.maxTransceiveLength);
    if (d.isoDep.isExtendedLengthApduSupported != null) lines.push('Extended length APDU: ' + d.isoDep.isExtendedLengthApduSupported);
    if (d.isoDep.timeout != null) lines.push('Timeout (ms): ' + d.isoDep.timeout);
  } else {
    const hasIso = techs.some(x => /IsoDep/i.test(x));
    lines.push('Historical bytes / hi-layer response: ' + (hasIso ? 'N/A' : 'N/A (IsoDep tidak terdeteksi)'));
    lines.push('Max transceive length: N/A');
  }
  lines.push('');
  lines.push('[MifareClassic]');
  if (d.mifareClassic) {
    lines.push('Tipe: ' + val(d.mifareClassic.typeName, val(d.mifareClassic.type, 'N/A')));
    lines.push('Ukuran: ' + (d.mifareClassic.size != null ? (d.mifareClassic.size + ' byte') : 'N/A'));
    lines.push('Jumlah sektor: ' + val(d.mifareClassic.sectorCount, 'N/A'));
    lines.push('Jumlah blok: ' + val(d.mifareClassic.blockCount, 'N/A'));
    lines.push('Kunci/autentikasi: tidak dicoba (read-only; tanpa kunci tebakan/brute-force).');
  } else {
    lines.push('Tipe / jumlah sektor / ukuran: N/A (tidak terdeteksi/tidak diekspos; tanpa percobaan kunci).');
  }
  lines.push('');
  lines.push('[SELECT AID - IsoDep] (read-only, sumber publik/OSS tercantum)');
  const probes = Array.isArray(t.probes) ? t.probes : [];
  if (!probes.length) {
    const hasIso = techs.some(x => /IsoDep/i.test(x));
    if (!hasIso) {
      lines.push('Status: TIDAK DILAKUKAN (tag tidak mengekspos IsoDep).');
    } else if (!d.isoDep && !d.nfcA) {
      lines.push('Status: TIDAK DILAKUKAN (detail/probing native tidak tersedia; plugin transceive IsoDep terbatas).');
    } else {
      lines.push('Status: TIDAK DILAKUKAN (tidak ada probe yang dieksekusi).');
    }
    lines.push('AID kandidat diuji: tidak ada. SW1 SW2: - . Panjang FCI: - . AID diterima: tidak ada.');
    lines.push('Sumber AID/spesifikasi: tidak ada yang dieksekusi (tidak mengarang AID).');
  } else {
    let anyAccepted = false;
    probes.forEach((p, i) => {
      if (p.error && !p.aidHex) { lines.push('- ' + p.error); return; }
      const sw = p.sw1sw2 || '-';
      const fciLen = (p.fciLength != null) ? p.fciLength : '-';
      const accepted = p.accepted ? 'YA' : 'TIDAK';
      if (p.accepted) anyAccepted = true;
      lines.push((i+1) + '. ' + (p.label || 'Probe'));
      if (p.aidHex) lines.push('   AID (APDU): ' + p.aidHex);
      lines.push('   SW1SW2: ' + sw + ' | Panjang respons/FCI: ' + fciLen + ' | Diterima: ' + accepted);
      if (p.balanceOk && p.balanceRawHex) {
        lines.push('   [Baca saldo read-only]');
        lines.push('   Hasil mentah (hex): ' + p.balanceRawHex);
        if (p.balanceInterpretation && p.balanceInterpretation.formatted) {
          lines.push('   Tafsiran saldo (belum terverifikasi): ' + p.balanceInterpretation.formatted + ' (nilai: ' + p.balanceInterpretation.value + ', ' + (p.balanceInterpretation.currency||'IDR') + ', encoding: ' + (p.balanceInterpretation.type||'-') + ')');
        } else if (p.balanceInterpretation && p.balanceInterpretation.value != null) {
          lines.push('   Tafsiran saldo (belum terverifikasi): ' + p.balanceInterpretation.value);
        } else {
          lines.push('   Tafsiran saldo (belum terverifikasi): -');
        }
      } else if (p.balanceResponseHex) {
        lines.push('   Baca saldo SW: ' + (p.balanceSw1sw2||'-') + ' | Raw: ' + p.balanceResponseHex);
      } else if (p.balanceError) {
        lines.push('   Baca saldo: gagal (' + p.balanceError + ')');
      }
      if (p.error) lines.push('   Catatan: ' + p.error);
    });
    if (!anyAccepted) lines.push('Ringkasan: tidak ada AID yang diterima pada probe yang diuji.');
    lines.push('Sumber: Proxmark3 aidlist (BNI TapCash AID), agusibrahim/emoney_reader_demo (Mandiri e-money contoh APDU) — publik/OSS, dikutip di kode.');
  }
  lines.push('');
  lines.push('[Baca saldo (read-only)]');
  const balProbe = probes.find(p => p && p.balanceOk && p.balanceRawHex);
  if (balProbe) {
    lines.push('Hasil mentah (hex): ' + balProbe.balanceRawHex);
    if (balProbe.balanceInterpretation && balProbe.balanceInterpretation.formatted) {
      lines.push('Tafsiran saldo (belum terverifikasi): ' + balProbe.balanceInterpretation.formatted + ' (sumber probe: ' + (balProbe.label||'-') + ')');
    } else {
      lines.push('Tafsiran saldo (belum terverifikasi): -');
    }
  } else {
    lines.push('Status: belum ada saldo terbaca terverifikasi dari probe publik. Lihat hasil SELECT AID/baca saldo di atas.');
    lines.push('Hasil mentah (hex): -');
    lines.push('Tafsiran saldo (belum terverifikasi): -');
  }
  lines.push('');
  lines.push('[Catatan]');
  lines.push('- READ-ONLY: tidak menulis ke kartu, tidak top-up, tidak mengubah saldo/data, tidak brute-force/tebak kunci.');
  lines.push('- UID lengkap/nomor kartu tidak disertakan dalam salinan ini.');
  lines.push('- Flazz/Brizzi: belum ada AID/spes baca saldo publik jelas yang dieksekusi (tidak mengarang).');
  return { text: lines.join('\n'), uidMasked };
}

window.KasKuNfcEmoney = {
  NFC_BRANDS,
  PUBLIC_PROBES,
  isSupported,
  startScan,
  stopScan,
  showSettings,
  parseTag: runParser,
  normalizeTag,
  maskUid,
  buildDiagnosticReport,
  friendlyScanError
};
