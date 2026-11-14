import { Capacitor } from '@capacitor/core';
import { Camera } from '@capacitor/camera';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Script, TextRecognition } from '@capacitor-mlkit/text-recognition';

const RECEIPT_CACHE_FILE = 'receipt-scan.jpg';

// ML Kit di Android memanggil InputImage.fromFilePath(context, Uri.parse(path)),
// jadi path tanpa skema (mis. /data/user/0/...) gagal dibuka. Pastikan selalu file://.
function toFileUri(path) {
  if (!path) return path;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(path)) return path;
  return path.startsWith('/') ? `file://${path}` : `file:///${path}`;
}

function pickImageFile() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.setAttribute('aria-hidden', 'true');
    input.style.cssText = 'position:fixed;top:0;left:-10000px;width:1px;height:1px;opacity:0;';

    let settled = false;
    const cleanup = () => {
      window.removeEventListener('focus', onWindowFocus);
      input.remove();
    };
    const settle = (callback, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback(value);
    };
    const cancel = () => settle(reject, new Error('Pemilihan foto dibatalkan.'));

    // WebView lama tidak mengirim event 'cancel'; jika app kembali fokus tanpa berkas, anggap batal.
    const onWindowFocus = () => {
      setTimeout(() => {
        if (!settled && (!input.files || input.files.length === 0)) cancel();
      }, 700);
    };

    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      if (file) settle(resolve, file);
      else cancel();
    });
    input.addEventListener('cancel', cancel);

    document.body.appendChild(input);
    window.addEventListener('focus', onWindowFocus);
    input.click();
  });
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca foto yang dipilih.'));
    reader.readAsDataURL(file);
  });
}

async function readReceiptText(path) {
  const { text } = await TextRecognition.processImage({
    path: toFileUri(path),
    script: Script.Latin
  });
  return text || '';
}

async function scanFromCamera() {
  const media = await Camera.takePhoto({ quality: 90 });
  if (!media) return null;

  const path = media.uri || media.path;
  if (!Capacitor.isNativePlatform()) {
    return { webPath: media.webPath, text: '' };
  }
  if (!path) {
    throw new Error('Lokasi foto tidak tersedia untuk OCR. Coba ambil foto lagi.');
  }
  return { webPath: media.webPath || toFileUri(path), text: await readReceiptText(path) };
}

async function scanFromGallery() {
  const file = await pickImageFile();
  const dataUrl = await fileToDataUrl(file);
  const separator = dataUrl.indexOf(',');
  if (separator === -1) {
    throw new Error('Gagal membaca foto yang dipilih.');
  }

  if (!Capacitor.isNativePlatform()) {
    return { webPath: dataUrl, text: '' };
  }

  // Galeri mengembalikan path shared storage (kolom _data MediaStore) yang tidak bisa dibaca
  // app tanpa izin media, jadi salin isi berkas ke cache app lalu OCR dari sana.
  const { uri } = await Filesystem.writeFile({
    path: RECEIPT_CACHE_FILE,
    data: dataUrl.slice(separator + 1),
    directory: Directory.Cache,
    recursive: true
  });
  return { webPath: dataUrl, text: await readReceiptText(uri) };
}

window.KasKuReceiptScanner = {
  async scan(source) {
    return source === 'camera' ? scanFromCamera() : scanFromGallery();
  }
};
