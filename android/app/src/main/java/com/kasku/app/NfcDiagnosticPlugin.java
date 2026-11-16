package com.kasku.app;

import android.app.Activity;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.tech.IsoDep;
import android.nfc.tech.MifareClassic;
import android.nfc.tech.NfcA;
import android.nfc.tech.NfcB;
import android.nfc.tech.NfcF;
import android.nfc.tech.NfcV;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * NFC diagnostik & probing read-only untuk KasKu.
 * - Hanya BACA: tidak menulis ke kartu, tidak top-up, tidak mengubah saldo.
 * - Tidak brute-force/menebak kunci autentikasi. MifareClassic: info tipe/sektor/ukuran saja
 *   (tanpa autentikasi). Tidak mencoba kunci (termasuk default).
 * - IsoDep: SELECT AID & perintah baca saldo read-only hanya dari kandidat bersumber publik/OSS
 *   yang diberikan pemanggil (sumber dicatat di sisi JS/kode pemanggil). Tidak mengarang AID.
 */
@CapacitorPlugin(name = "NfcDiagnostic")
public class NfcDiagnosticPlugin extends Plugin {

    private NfcAdapter nfcAdapter;
    private PluginCall activeCall;
    private final AtomicBoolean reading = new AtomicBoolean(false);
    private Handler timeoutHandler;
    private Runnable timeoutRunnable;

    private NfcAdapter getAdapter() {
        if (nfcAdapter == null) {
            nfcAdapter = NfcAdapter.getDefaultAdapter(getContext());
        }
        return nfcAdapter;
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        NfcAdapter adapter = getAdapter();
        if (adapter == null) {
            ret.put("supported", false);
            ret.put("status", "NO_NFC");
            call.resolve(ret);
            return;
        }
        ret.put("supported", true);
        ret.put("status", adapter.isEnabled() ? "NFC_OK" : "NFC_DISABLED");
        call.resolve(ret);
    }

    @PluginMethod
    public void stopDiagnosticScan(PluginCall call) {
        disableReaderMode();
        PluginCall prev = activeCall;
        activeCall = null;
        reading.set(false);
        if (prev != null) {
            prev.reject("Scan dibatalkan", "CANCELLED");
        }
        call.resolve();
    }

    @PluginMethod
    public void startDiagnosticScan(PluginCall call) {
        if (activeCall != null) {
            call.reject("Scan sudah berjalan");
            return;
        }
        NfcAdapter adapter = getAdapter();
        if (adapter == null) {
            call.reject("Perangkat tidak memiliki NFC", "NO_NFC");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("NFC nonaktif. Aktifkan NFC di pengaturan perangkat.", "NFC_DISABLED");
            return;
        }
        activeCall = call;
        reading.set(false);
        int flags = call.getInt("flags", NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B
            | NfcAdapter.FLAG_READER_NFC_F | NfcAdapter.FLAG_READER_NFC_V
            | NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK);
        int timeoutMs = call.getInt("timeoutMs", 30000);
        JSArray probes = call.getArray("probes", new JSArray());

        Activity activity = getActivity();
        Handler main = new Handler(Looper.getMainLooper());

        timeoutHandler = new Handler(Looper.getMainLooper());
        timeoutRunnable = () -> {
            PluginCall c = activeCall;
            if (c != null) {
                activeCall = null;
                disableReaderMode();
                c.reject("Waktu baca habis (timeout). Tempelkan kembali kartu dan tahan stabil.", "TIMEOUT");
            }
        };
        timeoutHandler.postDelayed(timeoutRunnable, Math.max(5000, timeoutMs));

        NfcAdapter.ReaderCallback callback = tag -> {
            if (!reading.compareAndSet(false, true)) return; // proses satu tag
            try {
                if (timeoutHandler != null && timeoutRunnable != null) timeoutHandler.removeCallbacks(timeoutRunnable);
                JSObject result = readTag(tag, probes);
                disableReaderMode();
                PluginCall c = activeCall;
                activeCall = null;
                if (c != null) {
                    PluginCall finalC = c;
                    main.post(() -> finalC.resolve(result));
                }
            } catch (Exception e) {
                disableReaderMode();
                PluginCall c = activeCall;
                activeCall = null;
                if (c != null) {
                    String msg = friendlyError(e);
                    String code = isTagLost(e) ? "TAG_LOST" : "READ_ERROR";
                    PluginCall finalC = c;
                    main.post(() -> finalC.reject(msg, code));
                }
            }
        };

        Bundle extras = new Bundle();
        main.post(() -> {
            try {
                adapter.enableReaderMode(activity, callback, flags, extras);
            } catch (Exception e) {
                if (timeoutHandler != null && timeoutRunnable != null) timeoutHandler.removeCallbacks(timeoutRunnable);
                activeCall = null;
                call.reject("Gagal memulai reader mode NFC: " + e.getMessage(), "START_ERROR");
            }
        });
    }

    private void disableReaderMode() {
        try {
            if (timeoutHandler != null && timeoutRunnable != null) timeoutHandler.removeCallbacks(timeoutRunnable);
        } catch (Exception ignored) {}
        try {
            NfcAdapter adapter = getAdapter();
            Activity activity = getActivity();
            if (adapter != null && activity != null) {
                activity.runOnUiThread(() -> {
                    try { adapter.disableReaderMode(activity); } catch (Exception ignored) {}
                });
            }
        } catch (Exception ignored) {}
    }

    private boolean isTagLost(Exception e) {
        String m = String.valueOf(e.getMessage()).toLowerCase();
        return (e instanceof android.nfc.TagLostException)
            || m.contains("tag was lost") || m.contains("tag lost") || m.contains("transceive failed");
    }

    private String friendlyError(Exception e) {
        if (e instanceof android.nfc.TagLostException || isTagLost(e)) {
            return "Kartu terlepas saat dibaca (TagLost). Tempelkan kembali kartu dan tahan stabil.";
        }
        String m = String.valueOf(e.getMessage()).toLowerCase();
        if (m.contains("timeout")) {
            return "Waktu baca habis (timeout). Tempelkan kembali kartu dan tahan stabil.";
        }
        return "Gagal membaca kartu: " + e.getMessage();
    }

    private JSObject readTag(Tag tag, JSArray probes) {
        JSObject out = new JSObject();
        byte[] id = tag.getId();
        out.put("id", bytesToHex(id));
        out.put("idBytes", bytesToJsonArray(id));

        String[] techsArr = tag.getTechList();
        JSArray techs = new JSArray();
        if (techsArr != null) for (String t : techsArr) techs.put(t);
        out.put("techTypes", techs);

        JSObject details = new JSObject();

        // NfcA
        NfcA nfca = NfcA.get(tag);
        if (nfca != null) {
            JSObject a = new JSObject();
            try { a.put("atqa", bytesToHex(nfca.getAtqa())); } catch (Exception e) { a.put("atqa", null); }
            try { a.put("sak", byteToHex((byte)(nfca.getSak() & 0xFF))); } catch (Exception e) { a.put("sak", null); }
            try { a.put("maxTransceiveLength", nfca.getMaxTransceiveLength()); } catch (Exception e) {}
            try { a.put("timeout", nfca.getTimeout()); } catch (Exception e) {}
            details.put("nfcA", a);
        }

        // IsoDep
        IsoDep iso = IsoDep.get(tag);
        if (iso != null) {
            JSObject d = new JSObject();
            try { d.put("historicalBytes", bytesToHex(iso.getHistoricalBytes())); } catch (Exception e) { d.put("historicalBytes", null); }
            try { d.put("hiLayerResponse", bytesToHex(iso.getHiLayerResponse())); } catch (Exception e) { d.put("hiLayerResponse", null); }
            try { d.put("maxTransceiveLength", iso.getMaxTransceiveLength()); } catch (Exception e) {}
            try { d.put("isExtendedLengthApduSupported", iso.isExtendedLengthApduSupported()); } catch (Exception e) {}
            try { d.put("timeout", iso.getTimeout()); } catch (Exception e) {}
            details.put("isoDep", d);
        }

        // MifareClassic - info saja, TANPA autentikasi & TANPA baca blok/sektor, TANPA kunci.
        MifareClassic mc = MifareClassic.get(tag);
        if (mc != null) {
            JSObject m = new JSObject();
            try {
                int type = mc.getType();
                m.put("type", type);
                m.put("typeName", mifareTypeName(type));
            } catch (Exception e) {}
            try { m.put("size", mc.getSize()); } catch (Exception e) {}
            try { m.put("sectorCount", mc.getSectorCount()); } catch (Exception e) {}
            try { m.put("blockCount", mc.getBlockCount()); } catch (Exception e) {}
            try { m.put("maxTransceiveLength", mc.getMaxTransceiveLength()); } catch (Exception e) {}
            try { m.put("timeout", mc.getTimeout()); } catch (Exception e) {}
            details.put("mifareClassic", m);
        }

        out.put("details", details);

        // Probing IsoDep read-only (SELECT AID, baca saldo publik jika diminta & AID diterima)
        JSArray probeResults = new JSArray();
        if (iso != null && probes != null && probes.length() > 0) {
            try {
                iso.connect();
                try { iso.setTimeout(Math.max(iso.getTimeout(), 3000)); } catch (Exception ignored) {}
                for (int i = 0; i < probes.length(); i++) {
                    try {
                        org.json.JSONObject p = probes.getJSONObject(i);
                        probeResults.put(runIsoProbe(iso, p));
                    } catch (Exception pe) {
                        JSObject err = new JSObject();
                        err.put("label", "");
                        err.put("error", "probe error: " + pe.getMessage());
                        probeResults.put(err);
                    }
                }
            } catch (Exception ce) {
                JSObject err = new JSObject();
                err.put("error", "IsoDep connect/transceive gagal: " + friendlyError(ce instanceof Exception ? (Exception) ce : new Exception(String.valueOf(ce))));
                probeResults.put(err);
            } finally {
                try { iso.close(); } catch (Exception ignored) {}
            }
        } else if ((iso == null) && probes != null && probes.length() > 0) {
            JSObject err = new JSObject();
            err.put("error", "Tag tidak mengekspos IsoDep; probing AID IsoDep tidak dapat dilakukan.");
            probeResults.put(err);
        }
        out.put("probes", probeResults);

        return out;
    }

    private JSObject runIsoProbe(IsoDep iso, org.json.JSONObject p) throws Exception {
        String label = p.optString("label", "");
        String aidHex = p.optString("aidHex", "");
        String readBalanceCmdHex = p.optString("readBalanceCmdHex", "");
        String balanceEncoding = p.optString("balanceEncoding", "");

        JSObject r = new JSObject();
        r.put("label", label);
        r.put("aidHex", aidHex);
        byte[] selectApdu = hexToBytes(aidHex);
        byte[] resp = iso.transceive(selectApdu);
        String respHex = bytesToHex(resp);
        r.put("selectResponseHex", respHex);
        r.put("selectResponseLength", resp != null ? resp.length : 0);
        String[] sw = swFrom(resp);
        r.put("sw1sw2", sw[0]);
        r.put("fciLength", resp != null && resp.length > 2 ? (resp.length - 2) : 0);
        boolean accepted = "9000".equalsIgnoreCase(sw[0]) || (sw[0] != null && sw[0].toUpperCase().startsWith("61"));
        r.put("accepted", accepted);

        // Baca saldo read-only HANYA jika AID diterima dan command baca saldo publik disediakan.
        if (accepted && readBalanceCmdHex != null && !readBalanceCmdHex.isEmpty()) {
            try {
                byte[] balResp = iso.transceive(hexToBytes(readBalanceCmdHex));
                String balHex = bytesToHex(balResp);
                String[] balSw = swFrom(balResp);
                r.put("balanceResponseHex", balHex);
                r.put("balanceSw1sw2", balSw[0]);
                r.put("balanceRawHex", balHex);
                r.put("balanceOk", "9000".equalsIgnoreCase(balSw[0]));
                if ("9000".equalsIgnoreCase(balSw[0])) {
                    r.put("balanceInterpretation", interpretBalance(balResp, balanceEncoding));
                    r.put("balanceInterpretationNote", "tafsiran, belum terverifikasi");
                } else {
                    r.put("balanceInterpretation", null);
                }
            } catch (Exception e) {
                r.put("balanceError", friendlyError(e));
            }
        }
        return r;
    }

    // Tafsiran saldo best-effort (belum terverifikasi). Tidak mengubah data apa pun.
    private JSObject interpretBalance(byte[] resp, String encoding) {
        JSObject out = new JSObject();
        if (resp == null || resp.length <= 2) return out;
        byte[] data = Arrays.copyOf(resp, resp.length - 2); // tanpa SW
        try {
            if ("bcd_le_4".equalsIgnoreCase(encoding)) {
                // Contoh komunitas (e-money demo): 4 byte BCD little-endian, nilai rupiah.
                if (data.length >= 4) {
                    long val = bcdLeToLong(data, 4);
                    out.put("type", "bcd_le_4");
                    out.put("value", val);
                    out.put("currency", "IDR");
                    out.put("formatted", "Rp " + String.format(java.util.Locale.US, "%,d", val).replace(',', '.'));
                }
            } else if ("uint_be".equalsIgnoreCase(encoding)) {
                long val = 0;
                for (byte b : data) val = (val << 8) | (b & 0xFF);
                out.put("type", "uint_be");
                out.put("value", val);
            } else {
                out.put("type", "raw");
                out.put("valueHex", bytesToHex(data));
            }
        } catch (Exception e) {
            out.put("type", "raw");
            out.put("valueHex", bytesToHex(data));
            out.put("error", String.valueOf(e.getMessage()));
        }
        return out;
    }

    private long bcdLeToLong(byte[] data, int len) {
        StringBuilder sb = new StringBuilder();
        for (int i = len - 1; i >= 0; i--) {
            int b = data[i] & 0xFF;
            sb.append((b >> 4) & 0x0F);
            sb.append(b & 0x0F);
        }
        String s = sb.toString().replaceFirst("^0+(?!$)", "");
        if (s.isEmpty()) return 0;
        return Long.parseLong(s);
    }

    private String[] swFrom(byte[] resp) {
        if (resp == null || resp.length < 2) return new String[]{null};
        int n = resp.length;
        String sw = byteToHex(resp[n - 2]) + byteToHex(resp[n - 1]);
        return new String[]{sw};
    }

    private String mifareTypeName(int type) {
        switch (type) {
            case MifareClassic.TYPE_CLASSIC: return "Classic";
            case MifareClassic.TYPE_PLUS: return "Plus";
            case MifareClassic.TYPE_PRO: return "Pro";
            default: return "Unknown(" + type + ")";
        }
    }

    private String bytesToHex(byte[] bytes) {
        if (bytes == null) return null;
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(String.format("%02X", b));
        return sb.toString();
    }

    private String byteToHex(byte b) {
        return String.format("%02X", b);
    }

    private JSArray bytesToJsonArray(byte[] bytes) {
        JSArray arr = new JSArray();
        if (bytes != null) for (byte b : bytes) arr.put(b & 0xFF);
        return arr;
    }

    private byte[] hexToBytes(String s) {
        if (s == null) return new byte[0];
        String clean = s.replaceAll("[^0-9A-Fa-f]", "");
        if (clean.length() % 2 != 0) clean = "0" + clean;
        int len = clean.length();
        byte[] data = new byte[len / 2];
        for (int i = 0; i < len; i += 2) {
            data[i / 2] = (byte) ((Character.digit(clean.charAt(i), 16) << 4)
                + Character.digit(clean.charAt(i + 1), 16));
        }
        return data;
    }
}
