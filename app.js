/*
 * MOTAHA Inspeksi — aplikasi HP (PWA) untuk form Inspeksi dan Tindak Lanjut.
 * - Semua isian disimpan dulu di HP (IndexedDB), lalu dikirim ke Web App MOTAHA saat ada sinyal.
 * - Kiriman membawa ID buatan HP (idKlien) sehingga kiriman ulang tidak tercatat dua kali.
 * - Pilihan form & temuan terbuka disimpan di HP agar form tetap jalan tanpa sinyal.
 */
'use strict';

var VERSI_PWA = '2026-10-18.14';
var VERSI_SERVER_MIN = '2026-10-12.10'; // script MOTAHA (Apps Script) paling lama yang punya aksi untuk aplikasi HP (menu ROW)
// Berjalan sebagai APK (Capacitor)? Berkas aplikasi sudah ada di dalam APK -> tanpa service worker;
// pembaruan dicek ke rilis GitHub (window.MOTAHA_REPO diisi saat APK dibangun).
var DI_APK = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
var KUNCI = { api: 'motaha-api', sesi: 'motaha-sesi', data: 'motaha-data', tema: 'motaha-tema', dataRow: 'motaha-data-row', wo: 'motaha-wo',
  user: 'motaha-user-terakhir', simpanSandi: 'motaha-simpan-sandi', siap: 'motaha-siap', konf: 'motaha-konfirmasi-wo', izinNotif: 'motaha-izin-notif' };
var IKON_MATA = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
/** Pengelola password HP (Google Password Manager di Chrome Android) — dipakai bila tersedia. */
function bisaSimpanSandi() { return !!(window.PasswordCredential && navigator.credentials && navigator.credentials.store); }

var S = {
  api: '', sesi: null, data: null, antrean: [], tab: 'input', draf: null, detail: null, eks: null,
  mengirim: false, memuatData: false, pesan: null, gantiAntre: null, lembar: false, pasang: null,
  cari: '', saringPy: '', terakhirKirim: null, pembaruan: null, tlMode: 'belum', foto: {},
  dataRow: null, drafRow: null, drafRows: [], pesanRow: '', absenForm: null, wo: null, formRow: false, detailReal: null, saringRegu: '',
  woIns: null, insForm: false, woForm: null, woGardu: null, drafGardu: {}, drafGarduKirim: {}, drafAset: null,
  siap: null, siapMuat: false, siapGalat: '', siapDraf: null, siapUlang: false, sesiBerakhir: false, subIns: 'jtm', subRow: 'wo',
  peta: null, asetForm: false, konfWo: null, konfLokal: {}, modal: null
};

/* ---------- Util ---------- */
function $(s) { return document.querySelector(s); }
function esc(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function bacaLokal(k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
function tulisLokal(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* penuh/diblokir */ } }
function hariIni() {
  var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}
function hex(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('').toUpperCase(); }
function tglTampil(iso) {
  if (!iso) return '';
  var b = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); if (!m) return iso;
  return +m[3] + ' ' + b[+m[2] - 1] + ' ' + m[1];
}
function jamTampil(iso) { var d = new Date(iso); return isNaN(d) ? '' : tglTampil(iso.slice(0, 10)) + ' ' + ('0' + d.getHours()).slice(-2) + '.' + ('0' + d.getMinutes()).slice(-2); }
function galat(pesan, kode) { var e = new Error(pesan); e.kode = kode; return e; }
function koordinatSah(t) {
  var m = /^\s*(-?\d{1,2}(?:[.,]\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:[.,]\d+)?)\s*$/.exec(String(t || ''));
  if (!m) return false;
  var a = parseFloat(m[1].replace(',', '.')), b = parseFloat(m[2].replace(',', '.'));
  return a >= -90 && a <= 90 && b >= -180 && b <= 180;
}
var IKON = {
  beranda: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/></svg>',
  input: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="4" width="12" height="16" rx="2"/><path d="M9 4V3h4v1"/><path d="m8.5 11 1.8 1.8L14 9"/><circle cx="17.5" cy="16.5" r="2.8"/><path d="m19.6 18.6 2 2"/></svg>',
  tl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 11l3 3 8-8"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></svg>',
  antre: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5"/><path d="M12 12v8M9 15l3-3 3 3"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  row: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21v-6"/><path d="M12 15c-4 0-6-2.2-6-5 0-2.4 1.8-4 3.5-4.2C10.2 3.8 11 3 12 3s1.8.8 2.5 2.8C16.2 6 18 7.6 18 10c0 2.8-2 5-6 5z"/><path d="M4 20l4-4M6 21l-2-2"/></svg>',
  real: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  aset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18"/><path d="M6 6h12M7.5 9.5h9"/><path d="M6 6l-1.5 2M18 6l1.5 2"/><path d="M9 21h6"/></svg>',
  kamera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="4"/></svg>',
  helm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15a8 8 0 0 1 16 0"/><path d="M3 15h18v2.5H3z"/><path d="M12 7v4"/><path d="M9 8.2 10 11M15 8.2 14 11"/></svg>',
  tambah: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  lapis: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/></svg>',
  saya: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7"/></svg>',
  jam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M5 3 2 6M19 3l3 3"/></svg>',
  lonceng: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg>'
};

/* ---------- Penyimpanan di HP (IndexedDB) ---------- */
var DB = (function () {
  var janji = null;
  function buka() {
    if (!janji) janji = new Promise(function (ok, gagal) {
      var r = indexedDB.open('motaha-inspeksi', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('antrean', { keyPath: 'idAntre' }); r.result.createObjectStore('kv'); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { gagal(r.error); };
    });
    return janji;
  }
  function tx(nama, mode, kerja) {
    return buka().then(function (db) {
      return new Promise(function (ok, gagal) {
        var t = db.transaction(nama, mode), q = kerja(t.objectStore(nama)), hasil;
        if (q) q.onsuccess = function () { hasil = q.result; };
        t.oncomplete = function () { ok(hasil); };
        t.onerror = t.onabort = function () { gagal(t.error || new Error('Penyimpanan HP gagal.')); };
      });
    });
  }
  return {
    semua: function () { return tx('antrean', 'readonly', function (s) { return s.getAll(); }); },
    simpan: function (x) { return tx('antrean', 'readwrite', function (s) { return s.put(x); }); },
    hapus: function (id) { return tx('antrean', 'readwrite', function (s) { return s.delete(id); }); },
    ambil: function (k) { return tx('kv', 'readonly', function (s) { return s.get(k); }); },
    taruh: function (k, v) { return tx('kv', 'readwrite', function (s) { return s.put(v, k); }); }
  };
})();

/* ---------- Server ---------- */
async function panggil(aksi, muatan) {
  var r;
  try {
    r = await fetch(S.api, {
      method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // tanpa preflight CORS
      body: JSON.stringify({ action: aksi, payload: muatan || {} })
    });
  } catch (e) { throw galat('Tidak ada koneksi ke server.', 'JARINGAN'); }
  if (!r.ok) throw galat('Server tidak menjawab (HTTP ' + r.status + ').', 'JARINGAN');
  var teks = await r.text();
  try { return JSON.parse(teks); } catch (e) {
    throw galat('Jawaban server tidak dikenali. Periksa alamat Web App (berakhiran /exec, akses "Anyone").', 'SERVER');
  }
}

async function api(aksi, muatan) {
  if (!S.sesi || S.sesi.habis) throw galat('Silakan masuk lagi.', 'MASUK');
  var j = await panggil(aksi, Object.assign({}, muatan, { token: S.sesi.token }));
  if (!j.ok && j.kode === 'SESI_HABIS') {
    await perbaruiSesi();
    j = await panggil(aksi, Object.assign({}, muatan, { token: S.sesi.token }));
  }
  if (!j.ok) {
    if (/^Unknown action/.test(j.error || '')) throw galat('Script MOTAHA di server belum diperbarui ke versi ' + VERSI_SERVER_MIN + '. Hubungi admin.', 'VERSI');
    if (j.kode === 'PERLU_KESIAPAN') { if (S.siap) { S.siap.kesiapan = null; S.siap.wajib = true; tulisLokal(KUNCI.siap, S.siap); } else setTimeout(muatSiap, 0); setTimeout(gambar, 0); }
    throw galat(j.error || 'Permintaan ditolak server.', j.kode || 'DITOLAK');
  }
  return j;
}

async function perbaruiSesi() {
  var j = await panggil('masukPerangkat', { kunciPerangkat: S.sesi.kunci });
  if (!j.ok) {
    if (/^Unknown action/.test(j.error || '')) throw galat('Script MOTAHA di server belum diperbarui ke versi ' + VERSI_SERVER_MIN + '. Hubungi admin.', 'VERSI');
    S.sesi.habis = true; tulisLokal(KUNCI.sesi, S.sesi);
    if (j.sesiHarian) { S.sesiBerakhir = true; S.siap = null; tulisLokal(KUNCI.siap, null); }
    throw galat(j.error || 'Silakan masuk lagi.', 'MASUK');
  }
  S.sesi.token = j.token; S.sesi.pengguna = j.pengguna; tulisLokal(KUNCI.sesi, S.sesi);
}

async function muatData(diam) {
  if (S.memuatData || !navigator.onLine) return;
  S.memuatData = true; if (!diam) gambar();
  try {
    var d = await api('dataInspeksiMobile');
    S.data = d; tulisLokal(KUNCI.data, d);
    if (d.woGardu && d.woGardu.ok !== false) {   // simpan salinan kiriman hanya untuk WO yang masih WREVIEW / dikembalikan
      var aktifG = {}; (d.woGardu.wo || []).forEach(function (w) { if (w.status === 'WREVIEW' || w.status === 'INPRG') aktifG[w.id] = 1; });
      var ubah = false; Object.keys(S.drafGarduKirim).forEach(function (id) { if (!aktifG[id]) { delete S.drafGarduKirim[id]; ubah = true; } });
      if (ubah) DB.taruh('drafGarduKirim', S.drafGarduKirim).catch(function () {});
    }
    try {
      var r = await api('dataRowMobile');
      S.dataRow = r; S.pesanRow = ''; tulisLokal(KUNCI.dataRow, r);
    } catch (e2) { S.pesanRow = e2.message; }
  } catch (e) {
    if (!diam || e.kode === 'VERSI' || e.kode === 'MASUK') S.pesan = { jenis: 'galat', teks: e.message };
  } finally { S.memuatData = false; gambar(); jadwalPengingatWo(); }
}

/* ---------- Antrean kiriman ---------- */
async function muatAntrean() {
  try { S.antrean = (await DB.semua()).sort(function (a, b) { return a.dibuat < b.dibuat ? -1 : 1; }); }
  catch (e) { S.antrean = []; S.pesan = { jenis: 'galat', teks: 'Penyimpanan HP tidak bisa dibuka: ' + e.message }; }
}

async function kirimAntrean() {
  if (S.mengirim || !navigator.onLine || !S.sesi || S.sesi.habis) return;
  var tunggu = S.antrean.filter(function (x) { return x.status !== 'ditolak'; });
  if (!tunggu.length) return;
  S.mengirim = true; gambar();
  var terkirim = 0;
  try {
    for (var i = 0; i < tunggu.length; i++) {
      var item = tunggu[i];
      try {
        if (item.aksi === 'inspeksiGardu') { await kirimInspeksiGardu(item); S.drafGarduKirim[item.muatan.id] = item.draf; DB.taruh('drafGarduKirim', S.drafGarduKirim).catch(function () {}); }
        else await api(item.aksi, Object.assign({}, item.muatan, { ringkas: true }));
        await DB.hapus(item.idAntre); terkirim++;
      } catch (e) {
        if (e.kode === 'SUDAH_EKSEKUSI') { await DB.hapus(item.idAntre); terkirim++; continue; }
        if (item.aksi === 'inspeksiGardu' && /sudah diisi/i.test(e.message || '')) { await DB.hapus(item.idAntre); terkirim++; continue; }
        if (e.kode === 'JARINGAN' || e.kode === 'SERVER' || e.kode === 'MASUK' || e.kode === 'VERSI' || e.kode === 'PERLU_KESIAPAN') {
          item.pesan = e.message; item.percobaan = (item.percobaan || 0) + 1; await DB.simpan(item);
          if (e.kode !== 'JARINGAN' && e.kode !== 'PERLU_KESIAPAN') S.pesan = { jenis: 'galat', teks: e.message };
          break;
        }
        item.status = 'ditolak'; item.pesan = e.message; await DB.simpan(item);
      }
    }
  } finally {
    S.mengirim = false;
    await muatAntrean();
    if (terkirim) {
      S.terakhirKirim = new Date().toISOString();
      toast(terkirim + ' data terkirim ke MOTAHA.');
      muatData(true);
    }
    gambar();
  }
}

/* ---------- Foto ---------- */
/* ---------- Foto + cap waktu & koordinat ----------
 * Setiap foto diberi cap di pojok kiri bawah: waktu foto diambil, titik koordinat, dan nama aplikasi.
 * - Waktu: dari EXIF kamera (DateTimeOriginal) bila ada, kalau tidak = saat foto dipilih.
 * - Koordinat: dari GPS di EXIF foto bila ada; kalau tidak, dari GPS HP saat itu — hanya bila foto baru
 *   diambil (≤ 10 menit), supaya foto lama dari galeri tidak diberi lokasi tempat petugas berdiri sekarang.
 */
var NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function zonaWaktu(d) {
  var m = -d.getTimezoneOffset();
  return { 420: 'WIB', 480: 'WITA', 540: 'WIT' }[m] || ('GMT' + (m >= 0 ? '+' : '-') + Math.floor(Math.abs(m) / 60));
}
function teksCapWaktu(d) {
  var dua = function (n) { return (n < 10 ? '0' : '') + n; };
  return dua(d.getDate()) + ' ' + NAMA_BULAN[d.getMonth()] + ' ' + d.getFullYear() + '  ' +
    dua(d.getHours()) + '.' + dua(d.getMinutes()) + '.' + dua(d.getSeconds()) + ' ' + zonaWaktu(d);
}

function lokasiHp(batasMs) {
  return new Promise(function (ok) {
    if (!navigator.geolocation) { ok(null); return; }
    var selesai = false, akhiri = function (x) { if (!selesai) { selesai = true; ok(x); } };
    setTimeout(function () { akhiri(null); }, batasMs);
    navigator.geolocation.getCurrentPosition(function (p) {
      akhiri({ koordinat: p.coords.latitude.toFixed(6) + ', ' + p.coords.longitude.toFixed(6), akurasi: Math.round(p.coords.accuracy) });
    }, function () { akhiri(null); }, { enableHighAccuracy: true, timeout: batasMs, maximumAge: 60000 });
  });
}

function bacaBerkas(berkas) {
  return new Promise(function (ok, gagal) {
    var r = new FileReader();
    r.onload = function () { ok(r.result); };
    r.onerror = function () { gagal(new Error('Berkas tidak bisa dibaca.')); };
    r.readAsArrayBuffer(berkas);
  });
}
function muatGambar(berkas) {
  return new Promise(function (ok, gagal) {
    var url = URL.createObjectURL(berkas), img = new Image();
    img.onload = function () { URL.revokeObjectURL(url); ok(img); };
    img.onerror = function () { URL.revokeObjectURL(url); gagal(new Error('Gambar tidak bisa dibaca.')); };
    img.src = url;
  });
}

function gambarCap(c, baris) {
  var ctx = c.getContext('2d');
  var uk = Math.max(15, Math.round(Math.min(c.width, c.height) * 0.032));
  var pad = Math.round(uk * 0.7), jarak = Math.round(uk * 1.32);
  ctx.font = '600 ' + uk + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textBaseline = 'top';
  var lebar = 0; baris.forEach(function (b) { lebar = Math.max(lebar, ctx.measureText(b.teks).width); });
  var w = Math.ceil(lebar + pad * 2 + uk * 0.4), h = jarak * baris.length + pad * 2 - (jarak - uk);
  var x = pad, y = c.height - h - pad;
  ctx.fillStyle = 'rgba(11, 46, 74, 0.72)';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.round(uk * 0.45)); else ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.fillStyle = '#F5C518'; ctx.fillRect(x, y, Math.max(3, Math.round(uk * 0.22)), h); // garis kuning khas MOTAHA
  baris.forEach(function (b, i) {
    ctx.font = (b.tebal ? '700 ' : '500 ') + uk + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.fillStyle = b.warna || '#FFFFFF';
    ctx.fillText(b.teks, x + pad + uk * 0.2, y + pad + i * jarak);
  });
}

/** ArrayBuffer JPEG -> akurasi posisi GPS dalam meter dari EXIF GPSHPositioningError (tag 0x1F), atau null bila tidak ada. */
function akurasiDariExif(buffer) {
  try {
    var v = new DataView(buffer);
    if (v.getUint16(0) !== 0xFFD8) return null;
    var p = 2;
    while (p + 4 < v.byteLength) {
      var penanda = v.getUint16(p), panjang = v.getUint16(p + 2);
      if (penanda === 0xFFE1 && v.getUint32(p + 4) === 0x45786966) {
        var t = p + 10, le = v.getUint16(t) === 0x4949;
        var u16 = function (o) { return v.getUint16(t + o, le); }, u32 = function (o) { return v.getUint32(t + o, le); };
        var cariTag = function (ifd, tag) { var n = u16(ifd); for (var i = 0; i < n; i++) { var e = ifd + 2 + i * 12; if (u16(e) === tag) return e; } return -1; };
        var eGps = cariTag(u32(4), 0x8825); if (eGps < 0) return null;
        var e = cariTag(u32(eGps + 8), 0x1F); if (e < 0) return null;
        var o = u32(e + 8), b = u32(o + 4);
        return b ? Math.round(u32(o) / b) : null;
      }
      if ((penanda & 0xFF00) !== 0xFF00) return null;
      p += 2 + panjang;
    }
  } catch (err) { /* abaikan */ }
  return null;
}

async function siapkanFoto(berkas, label, lokasi) {
  if (!berkas || !/^image\//.test(berkas.type)) throw new Error('Berkas harus berupa gambar.');
  var dipilih = new Date();
  var mintaLokasi = lokasiHp(12000); // jalan bersamaan dengan membaca foto
  var buf = await bacaBerkas(berkas);
  var koorExif = koordinatDariExif(buf), waktuExif = waktuDariExif(buf), akurasiExif = koorExif ? akurasiDariExif(buf) : null;
  var waktu = waktuExif ? new Date(waktuExif) : dipilih;
  if (isNaN(waktu)) waktu = dipilih;
  var baru = !waktuExif || Math.abs(dipilih - waktu) <= 10 * 60000;
  var koordinat = koorExif, akurasi = koorExif ? akurasiExif : null, sumber = koorExif ? 'foto' : '';
  if (!koordinat && baru) {
    toast('Mengambil lokasi untuk cap foto…');
    var l = await mintaLokasi;
    if (l) { koordinat = l.koordinat; akurasi = l.akurasi; sumber = 'hp'; }
  }
  var img = await muatGambar(berkas);
  var maks = 1600, s = Math.min(1, maks / Math.max(img.naturalWidth, img.naturalHeight));
  var c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  gambarCap(c, [
    { teks: teksCapWaktu(waktu), tebal: true },
    { teks: koordinat ? koordinat + (akurasi !== null ? '  ±' + akurasi + ' m' : '') : 'Koordinat tidak tersedia', warna: koordinat ? '#FFFFFF' : '#F2C76A' },
    lokasi ? { teks: lokasi, tebal: true } : null,
    { teks: label || 'MOTAHA Inspeksi · ULP Kolaka Utara', warna: '#B9CCDD' }
  ].filter(Boolean));
  var data = c.toDataURL('image/jpeg', 0.82);
  return { mime: 'image/jpeg', data: data, koordinat: koordinat, akurasi: akurasi, sumberKoordinat: sumber, waktu: waktu.toISOString(),
    kb: Math.round(data.length * 0.75 / 1024) };
}

function htmlFoto(id, label, wajib, ada) {
  return '<div class="medan"><span class="label">' + label + (wajib ? ' <span class="wajib">*</span>' : '') + '</span>' +
    '<label class="unggah" for="' + id + '"><input id="' + id + '" type="file" accept="image/*" capture="environment">' +
    (ada ? '<img src="' + ada.data + '" alt="' + esc(label) + '">' :
      '<span class="kosong">' + IKON.kamera + '<b>Ambil / pilih foto</b><small class="catatan">Kamera atau galeri</small></span>') + '</label>' +
    (ada ? '<p class="catatan">Foto siap (' + ada.kb + ' KB), sudah diberi cap waktu' + (ada.koordinat ? ' &amp; koordinat' : '') + '. Ketuk foto untuk mengganti.</p>' : '') + '</div>';
}

function pasangFoto(id, saatSiap, label, lokasi) {
  var inp = document.getElementById(id); if (!inp) return;
  inp.onchange = function () {
    var berkas = inp.files && inp.files[0]; if (!berkas) return;
    toast('Memproses foto…');
    siapkanFoto(berkas, label, lokasi).then(saatSiap).catch(function (e) { toast(e.message); }).then(function () { inp.value = ''; });
  };
}

/* ---------- Koordinat: akurasi GPS wajib ≤ AKURASI_MAKS meter ---------- */
var AKURASI_MAKS = 10;
/** Batas akurasi untuk titik temuan inspeksi (di bawah pohon/hutan GPS jarang ≤ 10 m). */
var AKURASI_TEMUAN = 30;
/** Pantau GPS sampai akurasi ≤ AKURASI_MAKS m. Selesai dengan {koordinat, akurasi}; gagal dengan Error (pesan berisi akurasi terbaik). */
function cariLokasiAkurat(batasMs, saatProses, maks) {
  maks = maks || AKURASI_MAKS;
  return new Promise(function (ok, gagal) {
    if (!navigator.geolocation) { gagal(new Error('HP ini tidak mendukung lokasi.')); return; }
    var terbaik = null, selesai = false, id = null, jam = null;
    var akhiri = function (galat) {
      if (selesai) return; selesai = true; clearTimeout(jam);
      if (id !== null) navigator.geolocation.clearWatch(id);
      if (galat) gagal(galat); else ok(terbaik);
    };
    jam = setTimeout(function () {
      akhiri(new Error(terbaik ? 'Akurasi GPS terbaik ±' + terbaik.akurasi + ' m, belum ≤ ' + maks + ' m. Pindah ke tempat terbuka (jauh dari atap/pohon), tunggu sebentar, lalu coba lagi.'
        : 'Lokasi belum didapat. Pastikan GPS/Lokasi HP aktif dan coba di tempat terbuka.'));
    }, batasMs);
    id = navigator.geolocation.watchPosition(function (p) {
      var a = Math.round(p.coords.accuracy);
      if (!terbaik || a < terbaik.akurasi) terbaik = { koordinat: p.coords.latitude.toFixed(6) + ', ' + p.coords.longitude.toFixed(6), akurasi: a };
      if (saatProses) saatProses(a, terbaik.akurasi);
      if (terbaik.akurasi <= maks) akhiri(null);
    }, function (e) {
      if (e.code === 1) akhiri(new Error('Izin lokasi ditolak. Aktifkan di pengaturan browser/HP.'));
    }, { enableHighAccuracy: true, timeout: batasMs, maximumAge: 0 });
  });
}
/** Tombol "Lokasi saya": hanya mengisi koordinat bila akurasi ≤ AKURASI_MAKS m (maks. 60 detik mencari). */
function ambilLokasi(saatDapat, maks) {
  if (S.cariLokasi) { toast('Masih mencari lokasi…'); return; }
  maks = maks || AKURASI_MAKS;
  S.cariLokasi = true;
  toast('Mencari lokasi (target akurasi ≤ ' + maks + ' m)…');
  cariLokasiAkurat(60000, function (a, terbaik) {
    if (terbaik > maks) toast('Menunggu GPS lebih akurat… sekarang ±' + a + ' m (target ≤ ' + maks + ' m)');
  }, maks).then(function (l) { S.cariLokasi = false; saatDapat(l.koordinat, l.akurasi); })
    .catch(function (e) { S.cariLokasi = false; toast(e.message); });
}
/** Koordinat dari foto hanya dipakai untuk mengisi form bila akurasinya diketahui dan ≤ AKURASI_MAKS m. */
function koordinatFotoLayak(foto, maks) { return !!(foto && foto.koordinat && foto.akurasi !== null && foto.akurasi !== undefined && foto.akurasi <= (maks || AKURASI_MAKS)); }
function pesanKoordinatFoto(foto, maks) {
  maks = maks || AKURASI_MAKS;
  if (!foto.koordinat) return 'Foto siap. Koordinat belum didapat — ketuk Lokasi saya.';
  return 'Foto siap. Koordinat foto tidak dipakai (' + (foto.akurasi === null || foto.akurasi === undefined ? 'akurasi tidak diketahui' : 'akurasi ±' + foto.akurasi + ' m') +
    ', syarat ≤ ' + maks + ' m) — ketuk Lokasi saya.';
}

/* ---------- Pilih titik koordinat di peta (Leaflet, butuh internet) ---------- */
var IKON_PETA = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/></svg>';
function muatLeafletHp() {
  if (window.L && window.L.map) return Promise.resolve(window.L);
  if (S._janjiLeaflet) return S._janjiLeaflet;
  S._janjiLeaflet = new Promise(function (ok, gagal) {
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'; document.head.appendChild(css);
    var js = document.createElement('script'); js.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
    js.onload = function () { window.L ? ok(window.L) : gagal(new Error('Peta tidak termuat.')); };
    js.onerror = function () { S._janjiLeaflet = null; js.remove(); gagal(new Error('Peta butuh internet. Coba lagi saat ada sinyal, atau pakai Lokasi saya.')); };
    document.head.appendChild(js);
  });
  return S._janjiLeaflet;
}
/** Peta layar penuh: titik dipilih dengan menggeser peta sampai tanda + di tengah tepat di tiang (atau ketuk peta). */
function pilihDiPeta(awal, acuan, saatPilih) {
  var latar = document.createElement('div');
  latar.className = 'peta-pilih'; latar.setAttribute('role', 'dialog'); latar.setAttribute('aria-modal', 'true'); latar.setAttribute('aria-label', 'Pilih titik di peta');
  latar.innerHTML = '<div class="pp-kepala"><b>Pilih titik tiang</b><span id="pp-koor">Memuat peta…</span></div>' +
    '<div class="pp-peta"><div id="pp-peta"></div><div class="pp-silang" aria-hidden="true"></div></div>' +
    '<div class="pp-kaki"><p class="catatan">Geser / perbesar peta sampai tanda <b>+</b> tepat di posisi tiang. Ketuk peta untuk melompat ke titik itu.</p>' +
    '<div class="pp-tombol"><button class="tombol" type="button" id="pp-batal">Batal</button><button class="tombol" type="button" id="pp-saya">Ke lokasi saya</button>' +
    '<button class="tombol-utama" type="button" id="pp-pakai" disabled>Pakai titik ini</button></div></div>';
  document.body.appendChild(latar); document.body.classList.add('kunci-gulir');
  var peta = null, tutup = function () { if (peta) peta.remove(); latar.remove(); document.body.classList.remove('kunci-gulir'); };
  latar.querySelector('#pp-batal').onclick = tutup;
  muatLeafletHp().then(function (L) {
    if (!document.body.contains(latar)) return;
    var mulai = koordinatSah(awal) ? awal.split(',').map(Number) : null;
    if (!mulai) { for (var i = acuan.length - 1; i >= 0 && !mulai; i--) if (koordinatSah(acuan[i].k)) mulai = acuan[i].k.split(',').map(Number); }
    peta = L.map('pp-peta', { zoomControl: true, attributionControl: true, maxZoom: 21 }).setView(mulai || [-3.3, 121.0], mulai ? 19 : 11);
    var lapisan = {
      'Peta': L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 19, attribution: '© OpenStreetMap' }),
      'Satelit': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 19, attribution: 'Citra © Esri' })
    };
    var pilihan = S.lapisanPetaAset && lapisan[S.lapisanPetaAset] ? S.lapisanPetaAset : 'Satelit';
    lapisan[pilihan].addTo(peta); L.control.layers(lapisan, null, { position: 'topright' }).addTo(peta);
    peta.on('baselayerchange', function (e) { S.lapisanPetaAset = e.name; });
    acuan.forEach(function (a) {
      if (!koordinatSah(a.k)) return;
      L.circleMarker(a.k.split(',').map(Number), { radius: 6, weight: 2, color: '#fff', fillColor: '#F5C518', fillOpacity: 1 }).addTo(peta).bindTooltip(a.teks);
    });
    var tulis = function () {
      var c = peta.getCenter(), t = c.lat.toFixed(6) + ', ' + c.lng.toFixed(6);
      latar.querySelector('#pp-koor').textContent = t; return t;
    };
    peta.on('move', tulis); tulis();
    peta.on('click', function (e) { peta.panTo(e.latlng); });
    latar.querySelector('#pp-pakai').disabled = false;
    latar.querySelector('#pp-pakai').onclick = function () { var t = tulis(); tutup(); saatPilih(t); };
    var tbSaya = latar.querySelector('#pp-saya');
    tbSaya.onclick = function () {
      if (!navigator.geolocation) { toast('HP ini tidak mendukung lokasi.'); return; }
      tbSaya.disabled = true; toast('Mencari lokasi…');
      navigator.geolocation.getCurrentPosition(function (p) {
        tbSaya.disabled = false; if (!peta) return;
        peta.setView([p.coords.latitude, p.coords.longitude], 19);
        L.circle([p.coords.latitude, p.coords.longitude], { radius: p.coords.accuracy, weight: 1, color: '#1667B0', fillOpacity: 0.08, interactive: false }).addTo(peta);
        toast('Posisi Anda ±' + Math.round(p.coords.accuracy) + ' m. Geser peta bila tiang tidak tepat di tanda +.');
      }, function (e) { tbSaya.disabled = false; toast(e.code === 1 ? 'Izin lokasi ditolak.' : 'Lokasi belum didapat.'); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
    };
    setTimeout(function () { if (peta) peta.invalidateSize(); }, 50);
  }).catch(function (e) { tutup(); toast(e.message); });
}

/* ---------- Tampilan umum ---------- */
var waktuToast = null;
function toast(teks) {
  var t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = teks; t.hidden = false;
  clearTimeout(waktuToast); waktuToast = setTimeout(function () { t.hidden = true; }, 3200);
}

function htmlPesan() {
  if (!S.pesan) return '';
  return '<div class="pesan pesan-' + S.pesan.jenis + '" role="' + (S.pesan.jenis === 'galat' ? 'alert' : 'status') + '">' + esc(S.pesan.teks) + '</div>';
}

function gambar() {
  var akar = $('#aplikasi');
  document.body.classList.remove('layar-masuk');
  if (!S.api) { akar.innerHTML = htmlAturApi(); pasangAturApi(); return; }
  if (!S.sesi || S.sesi.habis) { document.body.classList.add('layar-masuk'); akar.innerHTML = htmlMasuk(); pasangMasuk(); return; }
  if (perluKesiapan()) { gambarKesiapan(akar); return; }
  if (S.tab === 'real') { S.tab = 'row'; S.subRow = 'real'; }   // menu lama
  var menu = menuTim();
  if (['tl', 'antre'].indexOf(S.tab) === -1 && menu.indexOf(S.tab) === -1) S.tab = 'beranda';
  var jumlah = S.antrean.length, py = S.sesi.pengguna || {}, tim = (S.siap && S.siap.tim) || py.nama || py.username || '';
  var info = S.mengirim ? 'Mengirim…' : (S.memuatData ? 'Memperbarui data…' : esc(tim));
  var label = { beranda: 'Beranda', input: 'Inspeksi', aset: 'Aset', row: 'ROW' };
  var aktifNav = S.tab === 'tl' ? (menu.indexOf('input') !== -1 ? 'input' : 'beranda') : S.tab;
  akar.innerHTML =
    '<header class="kepala"><div class="kepala-isi"><img src="ikon-192.png" alt="">' +
    '<div class="kepala-judul"><b>MOTAHA INSPEKSI</b><small><i class="titik-jaringan' + (navigator.onLine ? '' : ' mati') + '" aria-label="' + (navigator.onLine ? 'Online' : 'Offline') + '"></i>' + info + '</small></div>' +
    '<button class="tombol-ikon' + (S.tab === 'antre' ? ' aktif' : '') + '" id="buka-antre" aria-label="Antrean kiriman: ' + jumlah + ' belum terkirim">' + IKON.antre +
    (jumlah ? '<span class="lencana-kepala">' + jumlah + '</span>' : '') + '</button>' +
    '<button class="tombol-ikon" id="buka-menu" aria-label="Menu akun">' + IKON.menu + '</button></div></header>' +
    (S.pembaruan ? '<div class="pembaruan" role="status"><span>Versi baru <b>' + esc(S.pembaruan.versi) + '</b> tersedia.</span>' +
      '<a class="tombol tombol-kecil" href="' + esc(S.pembaruan.url) + '">Unduh</a></div>' : '') +
    '<main id="isi"' + (S.tab === 'aset' && !S.asetForm ? ' class="penuh"' : '') + '></main>' +
    '<nav class="nav" aria-label="Menu utama"><div class="nav-isi" style="grid-template-columns:repeat(' + menu.length + ',1fr)">' +
    menu.map(function (k) { return tombolNav(k, label[k], IKON[k], 0, aktifNav); }).join('') + '</div></nav>' +
    (S.lembar ? htmlMenu() : '') + (S.konfWo ? htmlKonfirmasiWo() : '');
  $('#buka-menu').onclick = function () { S.lembar = true; gambar(); };
  $('#buka-antre').onclick = function () { simpanDrafSekarang(); S.tab = 'antre'; S.pesan = null; gambar(); window.scrollTo(0, 0); };
  Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (b) {
    b.onclick = function () { pindahTab(b.getAttribute('data-tab')); };
  });
  if (S.lembar) pasangMenu();
  if (S.konfWo) pasangKonfirmasiWo();
  var isi = $('#isi');
  if (!S.data && S.tab !== 'antre') {
    isi.innerHTML = htmlPesan() + '<div class="panel"><p>' + (navigator.onLine ? '<span class="putar"></span> Mengambil data WO, penyulang dan temuan…' :
      'Belum ada data form di HP ini. Sambungkan ke internet sekali untuk mengambil daftar penyulang, setelah itu form bisa dipakai tanpa sinyal.') + '</p></div>';
    return;
  }
  if (S.tab === 'beranda') gambarBeranda(isi);
  else if (S.tab === 'input') {
    if (S.woGardu && !S.gantiAntre) gambarFormGardu(isi);
    else if (S.insForm || S.gantiAntre) gambarInput(isi);
    else { gambarInspeksiWo(isi); if (!S.woIns) sisipSubTab(isi, 'ins', [['jtm', 'Inspeksi JTM'], ['gardu', 'Inspeksi Gardu']], S.subIns); }
  }
  else if (S.tab === 'tl') {
    gambarTindakLanjut(isi);
    if (!S.detail) { isi.insertAdjacentHTML('afterbegin', '<button class="tombol-kembali" type="button" id="tl-kembali">‹ Beranda</button>'); $('#tl-kembali').onclick = function () { pindahTab('beranda'); }; }
  }
  else if (S.tab === 'row') {
    var subRow = [['wo', 'WO ROW'], ['real', 'Realisasi'], ['peta', 'Peta ROW']];
    if (S.subRow === 'real' && !S.wo) { gambarRealisasiHp(isi); if (!S.detailReal) sisipSubTab(isi, 'row', subRow, 'real'); }
    else if (S.subRow === 'peta' && !S.wo) { gambarPetaRow(isi); sisipSubTab(isi, 'row', subRow, 'peta'); }
    else { gambarRowHp(isi); if (!S.wo && S.dataRow) sisipSubTab(isi, 'row', subRow, 'wo'); }
  }
  else if (S.tab === 'aset') { if (S.asetForm) { gambarAset(isi); sisipKembaliAset(isi); } else gambarPetaAset(isi); }
  else gambarAntrean(isi);
}

function pindahTab(ke, sub) {
  simpanDrafSekarang();
  if (ke === 'input' && S.tab === 'input' && !S.gantiAntre && !sub) { S.insForm = false; S.woIns = null; S.woForm = null; S.woGardu = null; } // ketuk lagi = kembali ke daftar WO
  if (ke === 'aset' && S.tab === 'aset' && !sub) S.asetForm = false;
  if (ke === 'row' && S.tab === 'row' && !sub) { S.wo = null; tulisLokal(KUNCI.wo, null); S.formRow = false; }
  if (ke === 'input' && sub) { S.subIns = sub; S.insForm = false; S.woIns = null; S.woForm = null; S.woGardu = null; }
  if (ke === 'row' && sub) { S.subRow = sub; S.detailReal = null; if (sub === 'real' || sub === 'peta') { S.wo = null; tulisLokal(KUNCI.wo, null); S.formRow = false; } }
  S.tab = ke; S.detail = null; S.detailReal = null; S.pesan = null; gambar(); window.scrollTo(0, 0);
}

/** Tab kecil di bawah judul halaman (Inspeksi JTM | Inspeksi Gardu, WO ROW | Realisasi ROW). */
function sisipSubTab(isi, jenis, daftar, aktif) {
  var html = '<div class="subtab" role="tablist">' + daftar.map(function (d) {
    return '<button type="button" role="tab" data-sub-' + jenis + '="' + d[0] + '" aria-selected="' + (d[0] === aktif) + '"' + (d[0] === aktif ? ' class="aktif"' : '') + '>' + esc(d[1]) + '</button>';
  }).join('') + '</div>';
  var sub = isi.querySelector('p.sub'), h1 = isi.querySelector('h1');
  if (sub) sub.insertAdjacentHTML('afterend', html); else if (h1) h1.insertAdjacentHTML('afterend', html); else isi.insertAdjacentHTML('afterbegin', html);
  Array.prototype.forEach.call(isi.querySelectorAll('[data-sub-' + jenis + ']'), function (b) {
    b.onclick = function () { pindahTab(jenis === 'ins' ? 'input' : 'row', b.getAttribute('data-sub-' + jenis)); };
  });
}

function tombolNav(kunci, label, ikon, lencana, aktif) {
  var on = (aktif || S.tab) === kunci;
  return '<button data-tab="' + kunci + '"' + (on ? ' aria-current="page"' : '') + '>' + ikon + label +
    (lencana ? '<span class="lencana" aria-label="' + lencana + ' belum terkirim">' + lencana + '</span>' : '') + '</button>';
}

function htmlMenu() {
  var py = S.sesi.pengguna || {};
  var dataInfo = S.data ? 'Data form: ' + jamTampil(S.data.diambil) : 'Data form belum ada';
  return '<div class="lembar-latar" id="latar"><div class="lembar" role="dialog" aria-label="Menu akun">' +
    '<b>' + esc(py.nama || py.username) + '</b><p class="catatan">' + esc(py.username) + ' · ' + esc(dataInfo) + ' · versi ' + VERSI_PWA + (DI_APK ? ' (APK)' : '') + '</p>' +
    '<button class="tombol" id="m-data">Perbarui daftar penyulang, temuan &amp; rencana ROW</button>' +
    (S.siap && S.siap.wajib && S.siap.kesiapan ? '<button class="tombol" id="m-tim">Ubah tim hari ini</button>' : '') +
    (DI_APK ? '<button class="tombol" id="m-notif">Notifikasi HP: ' + (bacaLokal(KUNCI.izinNotif) === 'granted' ? 'aktif' : 'belum diizinkan') + '</button>' : '') +
    (S.pasang ? '<button class="tombol" id="m-pasang">Pasang aplikasi di layar utama</button>' : '') +
    (DI_APK ? '<button class="tombol" id="m-cek">Cek pembaruan aplikasi</button>' : '') +
    '<button class="tombol" id="m-tema">Tema: ' + ({ light: 'Terang', dark: 'Gelap' }[bacaLokal(KUNCI.tema)] || 'Ikuti HP') + '</button>' +
    '<button class="tombol tombol-bahaya" id="m-keluar">Keluar</button>' +
    '<button class="tombol" id="m-tutup">Tutup</button></div></div>';
}

function pasangMenu() {
  var tutup = function () { S.lembar = false; gambar(); };
  $('#latar').onclick = function (e) { if (e.target.id === 'latar') tutup(); };
  $('#m-tutup').onclick = tutup;
  if ($('#m-tim')) $('#m-tim').onclick = function () { S.lembar = false; S.siapUlang = true; S.siapDraf = null; gambar(); window.scrollTo(0, 0); };
  if ($('#m-notif')) $('#m-notif').onclick = function () { S.lembar = false; gambar(); siapkanNotifikasi(true); };
  if ($('#m-cek')) $('#m-cek').onclick = function () { S.lembar = false; gambar(); cekPembaruan(true); };
  $('#m-data').onclick = function () { S.lembar = false; if (!navigator.onLine) { toast('Sedang offline.'); gambar(); return; } muatData(); };
  if ($('#m-pasang')) $('#m-pasang').onclick = function () { S.pasang.prompt(); S.pasang = null; tutup(); };
  $('#m-tema').onclick = function () {
    var urut = [null, 'light', 'dark'], kini = bacaLokal(KUNCI.tema), baru = urut[(urut.indexOf(kini) + 1) % 3];
    tulisLokal(KUNCI.tema, baru); terapkanTema(); gambar();
  };
  $('#m-keluar').onclick = function () {
    var n = S.antrean.length;
    if (!confirm(n ? 'Masih ada ' + n + ' data belum terkirim. Data itu tetap tersimpan di HP ini dan dikirim setelah ada yang masuk lagi. Keluar?' : 'Keluar dari aplikasi?')) return;
    keluarSesi(false); S.lembar = false; gambar();
  };
}

function terapkanTema() {
  var t = bacaLokal(KUNCI.tema);
  if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme');
}

/* ---------- Atur alamat & masuk ---------- */
function htmlAturApi() {
  return '<div class="masuk">' + htmlLogo() + '<div class="panel"><h1>Hubungkan ke MOTAHA</h1>' +
    '<p class="sub">Tempel alamat Web App MOTAHA (dari admin). Alamatnya berakhiran <b>/exec</b>.</p>' +
    htmlPesan() + '<form id="f-api"><div class="medan"><label for="api">Alamat Web App</label>' +
    '<input id="api" type="url" inputmode="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec" required></div>' +
    '<button class="tombol-utama" type="submit">Simpan</button></form></div></div>';
}
function pasangAturApi() {
  $('#f-api').onsubmit = function (e) {
    e.preventDefault();
    var v = $('#api').value.trim();
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(v)) { S.pesan = { jenis: 'galat', teks: 'Alamat harus berbentuk https://script.google.com/macros/s/…/exec' }; gambar(); return; }
    S.api = v; tulisLokal(KUNCI.api, v); S.pesan = null; gambar();
  };
}

function htmlLogo() {
  return '<div class="masuk-logo"><img src="ikon-192.png" alt=""><div><b>MOTAHA INSPEKSI</b><small>Inspeksi jaringan · PLN ULP Kolaka Utara</small></div></div>';
}
/** Latar halaman masuk "Senja jaringan": langit senja, tiang & kabel, matahari terbenam (SVG, tanpa berkas gambar). */
var LATAR_MASUK = '<svg class="latar-masuk" viewBox="0 0 344 724" preserveAspectRatio="xMidYMax slice" aria-hidden="true">' +
  '<defs><linearGradient id="lm-langit" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B2E4A"/><stop offset=".55" stop-color="#1667B0"/><stop offset="1" stop-color="#F2C76A"/></linearGradient></defs>' +
  '<rect width="344" height="724" fill="url(#lm-langit)"/><circle cx="262" cy="560" r="62" fill="#F7D98B" opacity=".85"/>' +
  '<path d="M0 560C60 530 120 548 180 535 240 522 300 540 344 528V724H0Z" fill="#46617A" opacity=".75"/>' +
  '<path d="M0 600C70 575 140 598 210 585 270 574 310 590 344 582V724H0Z" fill="#26405A"/>' +
  '<path d="M0 640C80 620 170 642 250 628 300 620 330 628 344 624V724H0Z" fill="#0B2E4A"/>' +
  '<g stroke="#082236" stroke-width="3" fill="none"><path d="M40 482V640"/><path d="M168 442V650"/><path d="M290 467V640"/></g>' +
  '<g stroke="#082236" stroke-width="2.4"><path d="M24 484H56M28 496H52"/><path d="M146 444H190M152 457H184"/><path d="M272 469H308M276 481H304"/></g>' +
  '<g stroke="#082236" stroke-width="1.4" fill="none" opacity=".9"><path d="M40 482 Q125 520 168 442"/><path d="M80 482 Q145 515 212 442"/><path d="M168 442 Q250 500 290 467"/><path d="M212 442 Q270 495 330 467"/></g></svg>';
var IKON_PENGINGAT = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M5 3 2 6M19 3l3 3"/></svg>';

function htmlMasuk() {
  var habis = S.sesi && S.sesi.habis;
  var userAwal = habis && S.sesi.pengguna ? S.sesi.pengguna.username : (bacaLokal(KUNCI.user) || '');
  var simpan = bacaLokal(KUNCI.simpanSandi) !== false;
  var pengingat = '<div class="pengingat-masuk" role="note">' + IKON_PENGINGAT + '<div><b>Pengingat</b>Aplikasi keluar otomatis setiap hari pukul <em>08.00 WITA</em>. ' +
    'Setelah masuk, isi <em>Kesiapan Tim</em>: kondisi kesehatan &amp; foto tim dengan APD lengkap.</div></div>';
  var kaki = '<p class="kaki-masuk">Versi ' + VERSI_PWA + ' · PLN ULP Kolaka Utara · <a href="#" id="ganti-api">Ganti alamat server</a></p>';
  if (S.sesiBerakhir) {
    return LATAR_MASUK + '<div class="masuk">' + htmlLogo() + '<div class="panel kartu-masuk"><div class="ikon-habis">' + IKON.jam + '</div>' +
      '<h1 style="text-align:center">Sesi hari ini berakhir</h1><p class="sub" style="text-align:center">Pukul 08.00 WITA aplikasi keluar otomatis. Masuk kembali lalu isi kesiapan tim hari ini.</p>' +
      (S.antrean.length ? '<div class="pesan pesan-info">Data yang belum terkirim (<b>' + S.antrean.length + '</b>) tetap aman di HP dan dikirim setelah masuk.</div>' : '') +
      '<button class="tombol-utama" type="button" id="masuk-lagi">Masuk kembali</button></div>' + pengingat + kaki + '</div>';
  }
  return LATAR_MASUK + '<div class="masuk">' + htmlLogo() + '<div class="panel kartu-masuk"><h1>Masuk</h1>' +
    '<p class="sub">Akun MOTAHA yang sama dengan dashboard.</p>' +
    (habis ? '<div class="pesan pesan-info">Masuk lagi untuk melanjutkan' + (S.antrean.length ? ' — <b>' + S.antrean.length + ' data</b> di HP akan dikirim setelah masuk.' : '.') + '</div>' : '') +
    htmlPesan() +
    '<form id="f-masuk"><div class="medan"><label for="u">Username</label><input id="u" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" value="' + esc(userAwal) + '" required></div>' +
    '<div class="medan"><label for="p">Password</label><div class="isian-sandi"><input id="p" name="password" type="password" autocomplete="current-password" required>' +
    '<button type="button" class="lihat-sandi" id="lihat-sandi" aria-label="Tampilkan password" aria-pressed="false">' + IKON_MATA + '</button></div></div>' +
    '<label class="simpan-sandi"><input type="checkbox" id="simpan-sandi"' + (simpan ? ' checked' : '') + '><span>Simpan password di HP ini' +
    '<small>' + (bisaSimpanSandi() ? 'Disimpan di pengelola password HP (Google Password Manager) dan terisi otomatis saat masuk lagi.' : 'Browser ini akan menawarkan menyimpan password bila didukung.') + '</small></span></label>' +
    '<button class="tombol-utama" type="submit" id="t-masuk">Masuk</button></form>' +
    (navigator.onLine ? '' : '<p class="catatan" style="margin-top:10px">Sedang offline — masuk butuh sinyal.</p>') + '</div>' + pengingat + kaki + '</div>';
}

function pasangMasuk() {
  if ($('#masuk-lagi')) $('#masuk-lagi').onclick = function () { S.sesiBerakhir = false; gambar(); };
  $('#ganti-api').onclick = function (e) {
    e.preventDefault();
    if (S.antrean.length && !confirm('Masih ada data belum terkirim. Tetap ganti alamat server?')) return;
    S.api = ''; tulisLokal(KUNCI.api, null); gambar();
  };
  if (!$('#f-masuk')) return;
  $('#lihat-sandi').onclick = function () {
    var p = $('#p'), lihat = p.type === 'password';
    p.type = lihat ? 'text' : 'password'; this.setAttribute('aria-pressed', lihat ? 'true' : 'false');
    this.setAttribute('aria-label', lihat ? 'Sembunyikan password' : 'Tampilkan password'); p.focus();
  };
  // Isi otomatis dari pengelola password HP (password yang pernah disimpan lewat aplikasi ini).
  if (bisaSimpanSandi() && $('#simpan-sandi').checked && !$('#p').value && navigator.credentials.get) {
    navigator.credentials.get({ password: true, mediation: 'optional' }).then(function (c) {
      if (!c || !c.password || !$('#p') || $('#p').value) return;
      $('#u').value = c.id; $('#p').value = c.password; $('#t-masuk').focus();
    }).catch(function () { /* dibatalkan / tidak didukung */ });
  }
  if ($('#u').value) $('#p').focus();
  $('#f-masuk').onsubmit = async function (e) {
    e.preventDefault();
    var tombol = $('#t-masuk'); tombol.disabled = true; tombol.innerHTML = '<span class="putar"></span> Masuk…';
    var user = $('#u').value.trim(), sandi = $('#p').value, simpan = $('#simpan-sandi').checked;
    try {
      var j = await panggil('login', { username: user, password: sandi, perangkat: true });
      if (!j.ok) throw galat(j.error || 'Gagal masuk.');
      if (j.pengguna && j.pengguna.wajibGanti) throw galat('Akun ini wajib mengganti password dulu. Buka dashboard MOTAHA, ganti password, lalu masuk lagi di sini.');
      if (!j.kunciPerangkat) throw galat('Script MOTAHA di server belum diperbarui ke versi ' + VERSI_SERVER_MIN + '. Hubungi admin.');
      S.sesi = { token: j.token, kunci: j.kunciPerangkat, pengguna: j.pengguna };
      tulisLokal(KUNCI.sesi, S.sesi); S.pesan = null; S.sesiBerakhir = false;
      if (!S.siap || S.siap.username !== j.pengguna.username) { S.siap = null; tulisLokal(KUNCI.siap, null); }
      S.tab = 'beranda';
      tulisLokal(KUNCI.user, user.toLowerCase()); tulisLokal(KUNCI.simpanSandi, simpan);
      if (simpan && bisaSimpanSandi()) {
        try { navigator.credentials.store(new PasswordCredential({ id: user, password: sandi, name: (j.pengguna && j.pengguna.nama) || user })).catch(function () {}); } catch (e2) { /* abaikan */ }
      }
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
      gambar(); await muatSiap(); muatData(true); kirimAntrean(); siapkanNotifikasi(false);
    } catch (err) {
      var u = $('#u').value;
      S.pesan = { jenis: 'galat', teks: err.message }; gambar();
      $('#u').value = u; $('#p').focus();
    }
  };
}

/* ---------- Form input temuan ---------- */
/** Petugas eksekusi selalu = nama akun yang sedang masuk. */
function namaLogin() { var p = (S.sesi && S.sesi.pengguna) || {}; return p.nama || p.username || ''; }

function drafBaru(lama) {
  var py = (S.sesi && S.sesi.pengguna) || {};
  return {
    tanggal: hariIni(), penyulang: lama ? lama.penyulang : '', section: '', sectionManual: false,
    jenis: '', tindakan: '', izin: '', rencana: '', material: '', koordinat: '', keterangan: '', status: '',
    petugasInspeksi: namaLogin(), petugasEksekusi: namaLogin(), tanggalEksekusi: hariIni(),
    fotoTemuan: null, fotoEksekusi: null, idRencana: ''
  };
}

var tundaDraf = null;
function simpanDrafSekarang() {
  if (S.tab !== 'input' || !S.draf || !$('#f-ins')) return;
  ambilIsian();
  DB.taruh('draf', S.draf).catch(function () {});
}
function simpanDraf() { DB.taruh('draf', S.draf).catch(function () {}); } // tanpa membaca isian (state sudah diubah)
function simpanDrafNanti() { clearTimeout(tundaDraf); tundaDraf = setTimeout(simpanDrafSekarang, 400); }

function ambilIsian() {
  var f = S.draf, nilai = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : undefined; };
  var radio = function (n) { var el = document.querySelector('input[name="' + n + '"]:checked'); return el ? el.value : ''; };
  if (!f.idRencana) {  // temuan dari WO: tanggal, penyulang, section terkunci sesuai WO
    f.tanggal = nilai('i-tgl'); f.penyulang = nilai('i-py') || '';
    var sec = nilai('i-sec') || '';
    f.sectionManual = sec === '__lain';
    f.section = f.sectionManual ? (nilai('i-sec-lain') || '') : sec;
  }
  f.jenis = radio('i-jenis'); f.rencana = radio('i-rencana'); f.material = radio('i-material'); f.status = radio('i-status');
  f.tindakan = radio('i-tindakan'); f.izin = radio('i-izin');
  f.koordinat = nilai('i-koor') || ''; f.keterangan = nilai('i-ket') || ''; f.petugasInspeksi = namaLogin();
  if (document.getElementById('i-pe')) { f.petugasEksekusi = namaLogin(); f.tanggalEksekusi = nilai('i-tgl-eks'); }
  return f;
}

/* Isian lanjutan per jenis temuan: ROW → Pemangkasan/Penebangan + izin pemilik; Konstruksi & Material/Peralatan → Perbaikan/Penggantian.
 * Pilihan dari server (pilihan.tindakan / pilihan.izin); cadangan bawaan bila script server masih versi lama. */
var TINDAKAN_BAWAAN = { 'ROW': ['Pemangkasan', 'Penebangan'], 'Konstruksi': ['Perbaikan', 'Penggantian'], 'Material/Peralatan': ['Perbaikan', 'Penggantian'] };
var IZIN_BAWAAN = ['Sudah Diizinkan', 'Belum Diizinkan'];
function opsiTindakan(jenis) { var p = (S.data && S.data.pilihan) || {}; return (p.tindakan || TINDAKAN_BAWAAN)[jenis] || []; }
function opsiIzin() { var p = (S.data && S.data.pilihan) || {}; return p.izin || IZIN_BAWAAN; }
function htmlTindakan(f) {
  var t = opsiTindakan(f.jenis);
  if (!t.length) return '';
  return '<div class="blok-tindakan">' +
    '<div class="medan"><span class="label">' + (f.jenis === 'ROW' ? 'Pemangkasan / penebangan' : 'Perbaikan / penggantian') + ' <span class="wajib">*</span></span>' + radio('i-tindakan', t, f.tindakan) + '</div>' +
    (f.jenis === 'ROW' ? '<div class="medan"><span class="label">Izin pemilik <span class="wajib">*</span></span>' + radio('i-izin', opsiIzin(), f.izin) + '</div>' : '') + '</div>';
}

function radio(nama, daftar, pilih) {
  return '<div class="pilih-segmen" role="radiogroup">' + daftar.map(function (v) {
    return '<label><input type="radio" name="' + nama + '" value="' + esc(v) + '"' + (v === pilih ? ' checked' : '') + '><span>' + esc(v) + '</span></label>';
  }).join('') + '</div>';
}

function gambarInput(isi) {
  var d = S.data, p = d.pilihan, m = d.master || { penyulang: [], keypoint: {} }, f = S.draf;
  var daftarKp = (m.keypoint || {})[f.penyulang] || [];
  var manual = f.sectionManual || (f.section && daftarKp.indexOf(f.section) === -1);
  var opsi = function (v, pilih, label) { return '<option value="' + esc(v) + '"' + (v === pilih ? ' selected' : '') + '>' + esc(label || v) + '</option>'; };
  var daftarPy = m.penyulang.slice(); if (f.penyulang && daftarPy.indexOf(f.penyulang) === -1) daftarPy.push(f.penyulang);
  var sudah = f.status === p.status[1];
  var woF = f.idRencana ? cariWoIns(f.idRencana) : null;
  isi.innerHTML = (S.gantiAntre ? '' : '<button class="tombol-kembali" type="button" id="i-kembali">‹ ' + (f.idRencana ? 'Kembali ke WO' : 'Daftar WO inspeksi') + '</button>') +
    '<h1>' + (S.gantiAntre ? 'Perbaiki temuan' : f.idRencana ? 'Tambah temuan' : 'Input temuan di luar WO') + '</h1>' +
    '<p class="sub">Tersimpan di HP dulu, lalu terkirim otomatis saat ada sinyal. <span class="wajib">*</span> wajib diisi.</p>' + htmlPesan() +
    (m.peringatan && !f.idRencana ? '<div class="pesan pesan-info">' + esc(m.peringatan) + '</div>' : '') +
    '<form id="f-ins" class="panel" novalidate>' +
    (f.idRencana ? '<div class="wo-kunci"><small>WO ' + esc(f.idRencana) + (woF ? ' · ' + esc(woF['JENIS INSPEKSI']) : '') + '</small>' +
      '<dl class="rinci"><dt>Tanggal</dt><dd>' + esc(tglTampil(f.tanggal)) + '</dd><dt>Penyulang</dt><dd>' + esc(f.penyulang) + '</dd>' +
      '<dt>Section / segmen</dt><dd>' + esc(f.section) + '</dd></dl><p class="catatan">Terisi otomatis sesuai WO.</p></div>' :
    '<div class="medan"><label for="i-tgl">Tanggal inspeksi <span class="wajib">*</span></label><input id="i-tgl" type="date" max="' + hariIni() + '" value="' + esc(f.tanggal) + '"></div>' +
    '<div class="medan"><label for="i-py">Nama penyulang <span class="wajib">*</span></label><select id="i-py">' +
    opsi('', f.penyulang, '— Pilih penyulang —') + daftarPy.map(function (v) { return opsi(v, f.penyulang); }).join('') + '</select></div>' +
    '<div class="medan"><label for="i-sec">Nama section / segmen <span class="wajib">*</span></label><select id="i-sec"' + (f.penyulang ? '' : ' disabled') + '>' +
    opsi('', manual ? '__lain' : f.section, f.penyulang ? '— Pilih section / segmen (' + daftarKp.length + ') —' : '— Pilih penyulang dulu —') +
    daftarKp.map(function (v) { return opsi(v, manual ? '' : f.section); }).join('') +
    (f.penyulang ? opsi('__lain', manual ? '__lain' : '', 'Lainnya (ketik manual)…') : '') + '</select>' +
    (manual && f.penyulang ? '<input id="i-sec-lain" type="text" value="' + esc(f.section) + '" placeholder="Ketik nama section / segmen">' : '') + '</div>') +
    '<div class="medan"><span class="label">Jenis temuan <span class="wajib">*</span></span>' + radio('i-jenis', p.jenis, f.jenis) + '</div>' +
    htmlTindakan(f) +
    '<div class="medan"><span class="label">Rencana tindak lanjut <span class="wajib">*</span></span>' + radio('i-rencana', p.rencana, f.rencana) + '</div>' +
    '<div class="medan"><span class="label">Kebutuhan material <span class="wajib">*</span></span>' + radio('i-material', p.material, f.material) + '</div>' +
    htmlFoto('i-foto', 'Foto temuan', true, f.fotoTemuan) +
    '<div class="medan"><label for="i-koor">Titik koordinat <span class="wajib">*</span></label><div class="baris-isian"><input id="i-koor" type="text" inputmode="decimal" value="' + esc(f.koordinat) + '" placeholder="-3.123456, 121.123456">' +
    '<button class="tombol" type="button" id="i-gps">Lokasi saya</button></div><p class="catatan" id="i-koor-ket">Wajib. Terisi otomatis dari foto bila akurasi GPS ≤ ' + AKURASI_TEMUAN + ' m; bila belum, ketuk Lokasi saya.</p></div>' +
    '<div class="medan"><label for="i-ket">Keterangan</label><textarea id="i-ket" placeholder="Uraian temuan, lokasi detail, risiko…">' + esc(f.keterangan) + '</textarea></div>' +
    htmlPetugasLogin('i-pi', 'Nama petugas inspeksi') +
    '<div class="medan"><span class="label">Status temuan <span class="wajib">*</span></span>' + radio('i-status', p.status, f.status || p.status[0]) + '</div>' +
    (sudah ? '<div class="blok-eksekusi"><p class="catatan" style="margin-bottom:10px"><b>Sudah eksekusi:</b> foto setelah eksekusi dan petugas eksekusi wajib diisi.</p>' +
      htmlFoto('i-foto2', 'Foto setelah eksekusi', true, f.fotoEksekusi) +
      htmlPetugasEksekusi('i-pe') +
      '<div class="medan"><label for="i-tgl-eks">Tanggal eksekusi</label><input id="i-tgl-eks" type="date" max="' + hariIni() + '" value="' + esc(f.tanggalEksekusi || hariIni()) + '"></div></div>' : '') +
    '<button class="tombol-utama" type="submit">' + (S.gantiAntre ? 'Simpan perbaikan' : 'Simpan temuan') + '</button>' +
    (S.gantiAntre ? '<button class="tombol" type="button" id="i-batal" style="width:100%;margin-top:8px">Batal</button>' : '') +
    '<button class="tombol tombol-kecil" type="button" id="i-kosong" style="width:100%;margin-top:8px">Kosongkan form</button>' +
    '</form>';
  pasangInput();
}

function pasangInput() {
  var f = S.draf, ulang = function () { ambilIsian(); simpanDrafSekarang(); gambar(); };
  $('#f-ins').addEventListener('input', simpanDrafNanti);
  $('#f-ins').addEventListener('change', simpanDrafNanti);
  if ($('#i-kembali')) $('#i-kembali').onclick = function () { ambilIsian(); simpanDraf(); S.insForm = false; S.pesan = null; gambar(); window.scrollTo(0, 0); };
  if ($('#i-py')) $('#i-py').onchange = function () { ambilIsian(); f.section = ''; f.sectionManual = false; simpanDraf(); gambar(); };
  if ($('#i-sec')) $('#i-sec').onchange = function () {
    var lain = $('#i-sec').value === '__lain'; ulang();
    if (lain && $('#i-sec-lain')) $('#i-sec-lain').focus();
  };
  Array.prototype.forEach.call(document.querySelectorAll('input[name="i-status"]'), function (el) { el.onchange = ulang; });
  Array.prototype.forEach.call(document.querySelectorAll('input[name="i-jenis"]'), function (el) {
    el.onchange = function () { ambilIsian(); if (opsiTindakan(f.jenis).indexOf(f.tindakan) === -1) f.tindakan = ''; if (f.jenis !== 'ROW') f.izin = ''; simpanDrafSekarang(); gambar(); };
  });
  pasangFoto('i-foto', function (foto) {
    ambilIsian(); f.fotoTemuan = foto;
    if (koordinatFotoLayak(foto, AKURASI_TEMUAN) && !f.koordinat) { f.koordinat = foto.koordinat; toast('Koordinat diisi dari ' + (foto.sumberKoordinat === 'foto' ? 'lokasi foto' : 'GPS HP') + ' (±' + foto.akurasi + ' m).'); }
    else if (!f.koordinat) { S.pesan = { jenis: 'galat', teks: pesanKoordinatFoto(foto, AKURASI_TEMUAN) + ' Titik koordinat wajib sebelum disimpan.' }; }
    else toast('Foto siap (' + foto.kb + ' KB).');
    simpanDraf(); gambar();
  });
  pasangFoto('i-foto2', function (foto) { ambilIsian(); f.fotoEksekusi = foto; simpanDraf(); gambar(); });
  $('#i-gps').onclick = function () {
    ambilLokasi(function (k, akurasi) { ambilIsian(); f.koordinat = k; simpanDraf(); gambar(); toast('Lokasi didapat (±' + akurasi + ' m).'); }, AKURASI_TEMUAN);
  };
  $('#i-kosong').onclick = function () {
    if (!confirm('Kosongkan semua isian form?')) return;
    var wo = f.idRencana ? cariWoIns(f.idRencana) : null;
    S.draf = wo ? drafDariWo(wo) : drafBaru(); S.gantiAntre = null; DB.taruh('draf', S.draf).catch(function () {}); gambar();
  };
  if ($('#i-batal')) $('#i-batal').onclick = function () { S.gantiAntre = null; S.draf = drafBaru(); DB.taruh('draf', S.draf).catch(function () {}); S.tab = 'antre'; gambar(); };
  $('#f-ins').onsubmit = async function (e) {
    e.preventDefault();
    ambilIsian();
    var p = S.data.pilihan, sudah = f.status === p.status[1];
    var salah = !f.tanggal ? 'Tanggal inspeksi wajib diisi.' : f.tanggal > hariIni() ? 'Tanggal inspeksi tidak boleh di masa depan.' :
      !f.penyulang ? 'Pilih nama penyulang.' : !f.section ? 'Nama section/segmen wajib diisi.' :
      !f.jenis ? 'Pilih jenis temuan.' :
      opsiTindakan(f.jenis).length && !f.tindakan ? 'Pilih ' + opsiTindakan(f.jenis).join(' / ').toLowerCase() + '.' :
      f.jenis === 'ROW' && !f.izin ? 'Pilih izin pemilik: sudah / belum diizinkan.' :
      !f.rencana ? 'Pilih rencana tindak lanjut.' : !f.material ? 'Pilih kebutuhan material.' :
      !f.fotoTemuan ? 'Foto temuan wajib dilampirkan.' : !f.koordinat ? 'Titik koordinat wajib diisi — ketuk Lokasi saya (akurasi ≤ ' + AKURASI_TEMUAN + ' m).' :
      !koordinatSah(f.koordinat) ? 'Titik koordinat tidak sah (contoh: -3.123456, 121.123456).' :
      !namaLogin() ? 'Nama akun tidak terbaca — keluar lalu masuk lagi.' : !f.status ? 'Pilih status temuan.' :
      sudah && !f.fotoEksekusi ? 'Foto setelah eksekusi wajib dilampirkan.' : sudah && !namaLogin() ? 'Nama akun tidak terbaca — keluar lalu masuk lagi.' :
      sudah && f.tanggalEksekusi && f.tanggalEksekusi < f.tanggal ? 'Tanggal eksekusi tidak boleh sebelum tanggal inspeksi.' : '';
    if (salah) { S.pesan = { jenis: 'galat', teks: salah }; gambar(); window.scrollTo(0, 0); return; }
    var lama = S.gantiAntre && S.antrean.filter(function (x) { return x.idAntre === S.gantiAntre; })[0];
    var idKlien = lama && lama.muatan.tanggal === f.tanggal ? lama.idAntre : 'INS-' + f.tanggal.replace(/-/g, '') + '-' + hex(4);
    var item = {
      idAntre: idKlien, aksi: 'simpanInspeksi', dibuat: lama ? lama.dibuat : new Date().toISOString(), status: 'menunggu', pesan: '', percobaan: 0,
      ringkasan: { judul: f.penyulang + ' · ' + f.section, sub: f.jenis + (f.tindakan ? ' (' + f.tindakan + ')' : '') + ' · ' + f.status + (f.idRencana ? ' · WO' : ''), tanggal: f.tanggal },
      muatan: {
        idKlien: idKlien, tanggal: f.tanggal, penyulang: f.penyulang, section: f.section, jenis: f.jenis, rencana: f.rencana, material: f.material,
        tindakan: f.tindakan || '', izin: f.jenis === 'ROW' ? (f.izin || '') : '',
        koordinat: f.koordinat, keterangan: f.keterangan, status: f.status, petugasInspeksi: namaLogin(),
        fotoTemuan: { mime: f.fotoTemuan.mime, data: f.fotoTemuan.data },
        fotoEksekusi: sudah ? { mime: f.fotoEksekusi.mime, data: f.fotoEksekusi.data } : null,
        petugasEksekusi: sudah ? namaLogin() : '', tanggalEksekusi: sudah ? (f.tanggalEksekusi || hariIni()) : '',
        idRencana: f.idRencana || ''
      }
    };
    try {
      if (lama && lama.idAntre !== idKlien) await DB.hapus(lama.idAntre);
      await DB.simpan(item);
    } catch (err) { S.pesan = { jenis: 'galat', teks: 'Gagal menyimpan di HP: ' + err.message }; gambar(); return; }
    var dariWo = f.idRencana && cariWoIns(f.idRencana);
    S.draf = drafBaru(f); S.gantiAntre = null; DB.taruh('draf', S.draf).catch(function () {});
    if (dariWo) { S.insForm = false; S.woIns = dariWo.ID; }
    await muatAntrean();
    S.pesan = { jenis: 'ok', teks: (navigator.onLine ? 'Temuan tersimpan dan sedang dikirim.' : 'Temuan tersimpan di HP. Akan dikirim otomatis saat ada sinyal.') +
      (dariWo ? ' Tambah temuan lain atau tekan Selesai inspeksi bila sudah selesai.' : '') };
    gambar(); window.scrollTo(0, 0);
    kirimAntrean();
  };
}

/* ---------- Pendataan Aset Jaringan (tiang JTM) ----------
 * Satu form = satu tiang. Pilihan dari server (S.data.aset); cadangan bawaan bila script server masih versi lama.
 * Jumlah sirkit menentukan berapa blok sirkit (1–3) yang muncul. Tersimpan di HP dulu, lalu dikirim lewat antrean.
 */
var ASET_BAWAAN = {
  jenisTiang: ['Beton', 'Besi'], tinggi: ['7 m', '9 m', '11 m', '12 m', '13 m'], sirkit: ['Single Sirkit', 'Double Sirkit', 'Triple Sirkit'],
  kabel: ['A3C', 'A3CS'], besar: ['35 mm²', '50 mm²', '70 mm²', '150 mm²', '240 mm²'], fasa: ['1P', '3P'],
  konstruksi: ['Tumpu Tunggal (T1)', 'Tumpu Ganda (T2)', 'Double Aspan (A2)', 'Tumpu Tunggal+Aspan (T1+A1)', 'Aspan Ganda+Aspan (A2+A1)', 'Tumpu Ganda+Aspan (T2+A1)'],
  peralatan: ['Gardu', 'LBS Manual', 'SECT', 'REC'], kondisi: ['Baik', 'Baik, Tiang Miring', 'Ada Retak Rambut', 'Retak Parah']
};
function opsiAset() { return Object.assign({}, ASET_BAWAAN, (S.data && S.data.aset) || {}); }
function drafAsetBaru(lama) {
  // Tiang berikutnya menyalin isian tiang sebelumnya (jenis, tinggi, sirkit, kabel, konstruksi, penyulang, peralatan, kondisi);
  // petugas cukup mengecek & menyesuaikan, lalu mengambil foto dan koordinat baru.
  if (lama && lama.jenisTiang) {
    return { jenisTiang: lama.jenisTiang, tinggi: lama.tinggi, sirkit: lama.sirkit,
      sirkitData: [0, 1, 2].map(function (i) { return Object.assign({}, (lama.sirkitData || [])[i] || {}); }),
      peralatan: (lama.peralatan || []).slice(), kondisi: lama.kondisi, koordinat: '', fotoAtas: null, fotoBawah: null, keterangan: '', salinan: true };
  }
  return { jenisTiang: '', tinggi: '', sirkit: '', sirkitData: [{ kabel: '', besar: '', fasa: '', konstruksi: '', penyulang: '' }, {}, {}],
    peralatan: [], kondisi: '', koordinat: '', fotoAtas: null, fotoBawah: null, keterangan: '' };
}
function jumlahSirkitAset(f) { return Math.max(0, opsiAset().sirkit.indexOf(f.sirkit) + 1); }
function simpanDrafAset() { DB.taruh('drafAset', S.drafAset).catch(function () {}); }
function ambilIsianAset() {
  var f = S.drafAset, rd = function (n) { var el = document.querySelector('input[name="' + n + '"]:checked'); return el ? el.value : ''; };
  if (!$('#f-aset')) return;
  f.jenisTiang = rd('a-jenis'); f.tinggi = rd('a-tinggi'); f.sirkit = rd('a-sirkit'); f.kondisi = rd('a-kondisi');
  for (var i = 0; i < 3; i++) {
    if (!$('#a-s' + i + '-py')) continue;
    var x = f.sirkitData[i] = f.sirkitData[i] || {};
    x.kabel = rd('a-s' + i + '-kabel'); x.besar = rd('a-s' + i + '-besar'); x.fasa = rd('a-s' + i + '-fasa');
    x.konstruksi = $('#a-s' + i + '-kons').value; x.penyulang = $('#a-s' + i + '-py').value;
  }
  f.peralatan = Array.prototype.map.call(document.querySelectorAll('input[name="a-alat"]:checked'), function (el) { return el.value; });
  f.koordinat = $('#a-koor').value.trim(); f.keterangan = $('#a-ket').value;
}
function gambarAset(isi) {
  if (!S.drafAset) S.drafAset = drafAsetBaru();
  var f = S.drafAset, o = opsiAset(), n = jumlahSirkitAset(f), m = (S.data && S.data.master) || { penyulang: [] };
  var opsi = function (v, pilih, label) { return '<option value="' + esc(v) + '"' + (v === pilih ? ' selected' : '') + '>' + esc(label || v) + '</option>'; };
  var blokSirkit = function (i) {
    var x = f.sirkitData[i] || {}, py = m.penyulang.slice(); if (x.penyulang && py.indexOf(x.penyulang) === -1) py.push(x.penyulang);
    return '<fieldset class="blok-sirkit"><legend>Sirkit ' + (i + 1) + '</legend>' +
      '<div class="medan"><span class="label">Jenis kabel <span class="wajib">*</span></span>' + radio('a-s' + i + '-kabel', o.kabel, x.kabel) + '</div>' +
      '<div class="medan"><span class="label">Besar kabel <span class="wajib">*</span></span>' + radio('a-s' + i + '-besar', o.besar, x.besar) + '</div>' +
      '<div class="medan"><span class="label">Jumlah fasa <span class="wajib">*</span></span>' + radio('a-s' + i + '-fasa', o.fasa, x.fasa) + '</div>' +
      '<div class="medan"><label for="a-s' + i + '-kons">Jenis konstruksi <span class="wajib">*</span></label><select id="a-s' + i + '-kons">' +
        opsi('', x.konstruksi, '— Pilih konstruksi —') + o.konstruksi.map(function (v) { return opsi(v, x.konstruksi); }).join('') + '</select></div>' +
      '<div class="medan"><label for="a-s' + i + '-py">Nama penyulang <span class="wajib">*</span></label><select id="a-s' + i + '-py">' +
        opsi('', x.penyulang, '— Pilih penyulang —') + py.map(function (v) { return opsi(v, x.penyulang); }).join('') + '</select></div></fieldset>';
  };
  var saya = (S.data && S.data.asetSaya) || null;
  var antre = S.antrean.filter(function (x) { return x.aksi === 'simpanAsetJaringan'; });
  isi.innerHTML = '<h1>Pendataan Aset Jaringan</h1>' +
    '<p class="sub">Satu form untuk satu tiang. Tersimpan di HP dulu, lalu terkirim otomatis saat ada sinyal. <span class="wajib">*</span> wajib diisi.</p>' +
    (saya || antre.length ? '<div class="ringkas-aset"><div><b>' + ((saya ? saya.hariIni : 0) + antre.length) + '</b><small>tiang hari ini</small></div>' +
      '<div><b>' + ((saya ? saya.total : 0) + antre.length) + '</b><small>total oleh Anda</small></div>' +
      (antre.length ? '<div><b>' + antre.length + '</b><small>menunggu terkirim</small></div>' : '') + '</div>' : '') +
    htmlPesan() +
    (f.salinan ? '<div class="pesan pesan-info">Isian disalin dari tiang sebelumnya — <b>periksa kembali</b> dan sesuaikan bila berbeda, lalu ambil <b>foto atas, foto bawah, dan koordinat</b> tiang ini.</div>' : '') +
    '<form id="f-aset" class="panel" novalidate>' +
    '<h2 class="judul-blok">Tiang</h2>' +
    '<div class="medan"><span class="label">Jenis tiang <span class="wajib">*</span></span>' + radio('a-jenis', o.jenisTiang, f.jenisTiang) + '</div>' +
    '<div class="medan"><span class="label">Tinggi tiang <span class="wajib">*</span></span>' + radio('a-tinggi', o.tinggi, f.tinggi) + '</div>' +
    '<div class="medan"><span class="label">Jumlah sirkit <span class="wajib">*</span></span>' + radio('a-sirkit', o.sirkit, f.sirkit) + '</div>' +
    (n ? [0, 1, 2].slice(0, n).map(blokSirkit).join('') : '<p class="catatan">Pilih jumlah sirkit untuk mengisi data kabel, konstruksi, dan penyulang.</p>') +
    '<h2 class="judul-blok">Informasi tambahan</h2>' +
    '<div class="medan"><span class="label">Ada Gardu / LBS Manual / SECT / REC</span><div class="pilih-segmen pilih-cek">' + o.peralatan.map(function (v) {
      return '<label><input type="checkbox" name="a-alat" value="' + esc(v) + '"' + (f.peralatan.indexOf(v) !== -1 ? ' checked' : '') + '><span>' + esc(v) + '</span></label>'; }).join('') + '</div>' +
      '<p class="catatan">Centang yang terpasang di tiang ini; kosongkan bila tidak ada.</p></div>' +
    '<div class="medan"><span class="label">Kondisi tiang <span class="wajib">*</span></span>' + radio('a-kondisi', o.kondisi, f.kondisi) + '</div>' +
    htmlFoto('a-foto-atas', 'Foto tiang (atas)', true, f.fotoAtas) +
    htmlFoto('a-foto-bawah', 'Foto tiang (bawah)', true, f.fotoBawah) +
    '<div class="medan"><label for="a-koor">Titik koordinat <span class="wajib">*</span></label><div class="baris-isian"><input id="a-koor" type="text" inputmode="decimal" value="' + esc(f.koordinat) + '" placeholder="-3.123456, 121.123456">' +
    '<button class="tombol" type="button" id="a-gps">Lokasi saya</button></div>' +
    '<button class="tombol tombol-peta" type="button" id="a-peta">' + IKON_PETA + ' Pilih di peta</button>' +
    '<p class="catatan">Lokasi saya: GPS dengan akurasi ≤ ' + AKURASI_MAKS + ' m. Pilih di peta: geser peta sampai tanda + tepat di tiang (butuh internet).</p></div>' +
    '<div class="medan"><label for="a-ket">Keterangan</label><textarea id="a-ket" placeholder="Catatan tambahan (opsional)">' + esc(f.keterangan) + '</textarea></div>' +
    '<button class="tombol-utama" type="submit">Simpan data tiang</button>' +
    '<button class="tombol tombol-kecil" type="button" id="a-kosong" style="width:100%;margin-top:8px">Kosongkan form</button></form>' +
    (saya && saya.terakhir && saya.terakhir.length ? '<h2 class="judul-blok">Terakhir terkirim</h2><div class="panel daftar-aset">' + saya.terakhir.map(function (t) {
      return '<div class="kartu-aset"><b>' + esc(t.penyulang) + '</b> · ' + esc(t.tiang) + '<small>' + esc(t.sirkit) + ' · ' + esc(t.kondisi) + ' · ' + esc(jamTampil(String(t.waktu).replace(' ', 'T'))) + '</small></div>'; }).join('') + '</div>' : '');
  pasangAset();
}
function pasangAset() {
  var f = S.drafAset, ulang = function () { ambilIsianAset(); simpanDrafAset(); gambar(); };
  var form = $('#f-aset');
  form.addEventListener('change', function () { ambilIsianAset(); simpanDrafAset(); });
  form.addEventListener('input', function () { clearTimeout(tundaDraf); tundaDraf = setTimeout(function () { ambilIsianAset(); simpanDrafAset(); }, 400); });
  Array.prototype.forEach.call(document.querySelectorAll('input[name="a-sirkit"]'), function (el) {
    el.onchange = function () {
      ambilIsianAset();
      // Sirkit tambahan mewarisi penyulang sirkit 1 sebagai titik awal.
      for (var i = 1; i < jumlahSirkitAset(f); i++) { f.sirkitData[i] = f.sirkitData[i] || {}; if (!f.sirkitData[i].penyulang && f.sirkitData[0]) f.sirkitData[i].penyulang = f.sirkitData[0].penyulang; }
      simpanDrafAset(); gambar();
    };
  });
  var pakaiFoto = function (kunci) {
    return function (foto) {
      ambilIsianAset(); f[kunci] = foto;
      if (koordinatFotoLayak(foto) && !f.koordinat) { f.koordinat = foto.koordinat; toast('Koordinat diisi dari ' + (foto.sumberKoordinat === 'foto' ? 'lokasi foto' : 'GPS HP') + ' (±' + foto.akurasi + ' m).'); }
      else if (!f.koordinat) toast(pesanKoordinatFoto(foto));
      else toast('Foto siap (' + foto.kb + ' KB).');
      simpanDrafAset(); gambar();
    };
  };
  var pyCap = function () { var x = f.sirkitData[0] || {}; return x.penyulang ? 'Penyulang ' + x.penyulang : ''; };
  pasangFoto('a-foto-atas', pakaiFoto('fotoAtas'), 'MOTAHA Aset Jaringan · Foto tiang (atas)', pyCap());
  pasangFoto('a-foto-bawah', pakaiFoto('fotoBawah'), 'MOTAHA Aset Jaringan · Foto tiang (bawah)', pyCap());
  $('#a-gps').onclick = function () { ambilLokasi(function (k, akurasi) { ambilIsianAset(); f.koordinat = k; simpanDrafAset(); gambar(); toast('Lokasi didapat (±' + akurasi + ' m).'); }); };
  $('#a-peta').onclick = function () {
    ambilIsianAset();
    // Titik acuan: tiang yang masih di antrean HP + tiang terakhir yang sudah terkirim.
    var acuan = S.antrean.filter(function (x) { return x.aksi === 'simpanAsetJaringan' && x.muatan && x.muatan.koordinat; })
      .map(function (x) { return { k: x.muatan.koordinat, teks: (x.ringkasan && x.ringkasan.judul) || 'Tiang (antrean)' }; })
      .concat(((S.data && S.data.asetSaya && S.data.asetSaya.terakhir) || []).filter(function (x) { return x.koordinat; })
        .map(function (x) { return { k: x.koordinat, teks: x.tiang + ' · ' + x.penyulang + ' · ' + String(x.waktu).slice(0, 16) }; }));
    pilihDiPeta(f.koordinat, acuan, function (k) { f.koordinat = k; simpanDrafAset(); gambar(); toast('Koordinat diisi dari peta.'); });
  };
  $('#a-kosong').onclick = function () { if (!confirm('Kosongkan semua isian form?')) return; S.drafAset = drafAsetBaru(null); simpanDrafAset(); gambar(); };
  form.onsubmit = async function (e) {
    e.preventDefault(); ambilIsianAset();
    var n = jumlahSirkitAset(f), salah = !f.jenisTiang ? 'Pilih jenis tiang.' : !f.tinggi ? 'Pilih tinggi tiang.' : !n ? 'Pilih jumlah sirkit.' : '';
    for (var i = 0; i < n && !salah; i++) {
      var x = f.sirkitData[i] || {}, t = 'Sirkit ' + (i + 1) + ': ';
      salah = !x.kabel ? t + 'pilih jenis kabel.' : !x.besar ? t + 'pilih besar kabel.' : !x.fasa ? t + 'pilih jumlah fasa.' : !x.konstruksi ? t + 'pilih jenis konstruksi.' : !x.penyulang ? t + 'pilih nama penyulang.' : '';
    }
    if (!salah) salah = !f.kondisi ? 'Pilih kondisi tiang.' : !f.fotoAtas ? 'Foto tiang (atas) wajib.' : !f.fotoBawah ? 'Foto tiang (bawah) wajib.' :
      !f.koordinat ? 'Titik koordinat wajib diisi — ketuk Lokasi saya.' : !koordinatSah(f.koordinat) ? 'Titik koordinat tidak sah (contoh: -3.123456, 121.123456).' : '';
    if (salah) { S.pesan = { jenis: 'galat', teks: salah }; gambar(); window.scrollTo(0, 0); return; }
    var idKlien = 'AST-' + hariIni().replace(/-/g, '') + '-' + hex(4), sd = f.sirkitData.slice(0, n);
    var item = {
      idAntre: idKlien, aksi: 'simpanAsetJaringan', dibuat: new Date().toISOString(), status: 'menunggu', pesan: '', percobaan: 0,
      ringkasan: { judul: 'Tiang ' + f.jenisTiang + ' ' + f.tinggi + ' · ' + sd[0].penyulang, sub: f.sirkit + ' · ' + f.kondisi, tanggal: hariIni() },
      muatan: { idKlien: idKlien, waktu: waktuLokal(new Date()), jenisTiang: f.jenisTiang, tinggi: f.tinggi, sirkit: f.sirkit, sirkitData: sd,
        peralatan: f.peralatan, kondisi: f.kondisi, koordinat: f.koordinat, keterangan: f.keterangan,
        fotoAtas: { mime: f.fotoAtas.mime, data: f.fotoAtas.data }, fotoBawah: { mime: f.fotoBawah.mime, data: f.fotoBawah.data } }
    };
    try { await DB.simpan(item); } catch (err) { S.pesan = { jenis: 'galat', teks: 'Gagal menyimpan di HP: ' + err.message }; gambar(); return; }
    S.drafAset = drafAsetBaru(f); simpanDrafAset();
    await muatAntrean();
    S.pesan = { jenis: 'ok', teks: (navigator.onLine ? 'Data tiang tersimpan dan sedang dikirim.' : 'Data tiang tersimpan di HP, dikirim otomatis saat ada sinyal.') + ' Form tiang berikutnya sudah terisi sama — cek, lalu ambil foto & koordinat baru.' };
    gambar(); window.scrollTo(0, 0);
    kirimAntrean();
  };
}

/* ---------- Inspeksi: WO rencana inspeksi → Start · Tambah temuan · Selesai ----------
 * WO dibuat admin di dashboard (Rencana Inspeksi). Petugas memilih WO hari ini → Start (foto awal + koordinat)
 * → Tambah temuan (penyulang & section terisi otomatis) → Selesai (foto finish + koordinat; bila tidak ada temuan
 * wajib konfirmasi "tidak ada temuan").
 */
var LABEL_STATUS_INS = { belum: 'Belum dimulai', berjalan: 'Sedang inspeksi', selesai: 'Selesai', terlewat: 'Terlewat', nanti: 'Terjadwal' };
var KELAS_STATUS_INS = { belum: 'tag-belum', berjalan: 'tag-jalan', selesai: 'tag-sudah', terlewat: 'tag-tolak', nanti: '' };

function daftarWoIns() { return (S.data && S.data.wo) || []; }
function cariWoIns(id) { return daftarWoIns().filter(function (w) { return w.ID === id; })[0] || null; }
function apakahPascaIns(w) { return (S.data.jenisInspeksi || [])[1] === w['JENIS INSPEKSI']; }

function drafDariWo(wo) {
  return Object.assign(drafBaru(), { tanggal: wo.TANGGAL, penyulang: wo.PENYULANG, section: wo['SECTION/SEGMEN'], sectionManual: false,
    idRencana: wo.ID, petugasInspeksi: namaLogin() });
}

/** Status WO dari data server + antrean HP (yang ditolak server tidak ikut). */
function statusWoIns(wo) {
  var antre = S.antrean.filter(function (x) { return aktif(x) && x.muatan && x.muatan.idRencana === wo.ID; });
  var ambil = function (aksi) { return antre.filter(function (x) { return x.aksi === aksi; })[0]; };
  var am = ambil('mulaiInspeksi'), as = ambil('selesaiInspeksi');
  var mulai = wo['WAKTU MULAI'] ? { waktu: wo['WAKTU MULAI'], koordinat: wo['KOORDINAT MULAI'], oleh: wo['DIMULAI OLEH'] } :
    am ? { waktu: am.muatan.waktu, koordinat: am.muatan.koordinat, antre: true } : null;
  var selesai = wo['WAKTU SELESAI'] ? { waktu: wo['WAKTU SELESAI'], koordinat: wo['KOORDINAT SELESAI'], oleh: wo['DISELESAIKAN OLEH'], tanpaTemuan: wo['TANPA TEMUAN'] === 'Ya' } :
    as ? { waktu: as.muatan.waktu, koordinat: as.muatan.koordinat, tanpaTemuan: !!as.muatan.tanpaTemuan, antre: true } : null;
  var t = hariIni();
  var status = selesai ? 'selesai' : mulai ? 'berjalan' : wo.TANGGAL < t ? 'terlewat' : wo.TANGGAL > t ? 'nanti' : 'belum';
  var temuanAntre = antre.filter(function (x) { return x.aksi === 'simpanInspeksi'; }).length;
  return { status: status, mulai: mulai, selesai: selesai, temuan: (wo.jumlahTemuan || 0) + temuanAntre };
}

/** Temuan milik satu WO: dari server (terbuka & selesai) + antrean HP. */
function temuanWo(id) {
  var antre = S.antrean.filter(function (x) { return x.aksi === 'simpanInspeksi' && aktif(x) && x.muatan.idRencana === id; }).map(function (x) {
    var m = x.muatan; return { ID: x.idAntre, 'JENIS TEMUAN': m.jenis, 'KETERANGAN': m.keterangan, 'STATUS': m.status, 'KOORDINAT': m.koordinat, _lokal: true };
  });
  var ada = {}; antre.forEach(function (x) { ada[x.ID] = 1; });
  var server = (S.data.terbuka || []).concat(S.data.selesai || []).filter(function (x) { return x['ID RENCANA'] === id && !ada[x.ID]; });
  return antre.concat(server);
}

function kartuWoIns(w) {
  var s = statusWoIns(w);
  return '<button type="button" class="kartu kartu-wo st-' + s.status + '" data-wo-ins="' + esc(w.ID) + '">' +
    '<div class="kartu-judul">' + esc(w.PENYULANG + ' · ' + w['SECTION/SEGMEN']) + '</div>' +
    '<div class="kartu-ket">' + esc(w.PETUGAS) + '</div>' +
    '<div class="tags"><span class="tag ' + (KELAS_STATUS_INS[s.status] || '') + '">' + LABEL_STATUS_INS[s.status] + (s.mulai && s.status === 'berjalan' ? ' · ' + esc(String(s.mulai.waktu).slice(11, 16)) : '') + '</span>' +
    '<span class="tag' + (apakahPascaIns(w) ? ' tag-tolak' : '') + '">' + esc(apakahPascaIns(w) ? 'Pasca gangguan' : 'Rutin') + '</span>' +
    (w.TANGGAL !== hariIni() ? '<span class="tag">' + esc(tglTampil(w.TANGGAL)) + '</span>' : '') +
    (s.status === 'selesai' || s.status === 'berjalan' ? '<span class="tag">' + (s.temuan ? s.temuan + ' temuan' : s.status === 'selesai' ? 'Tidak ada temuan' : '0 temuan') + '</span>' : '') +
    (s.status === 'berjalan' && konfirmasiWo(w) ? '<span class="tag tag-jalan">' + esc(teksKonfirmasi(konfirmasiWo(w))) + '</span>' : '') +
    '</div></button>';
}

function gambarInspeksiWo(isi) {
  var wo = S.woIns ? cariWoIns(S.woIns) : null;
  if (S.woIns && !wo) S.woIns = null;
  if (wo) { gambarDetailWoIns(isi, wo); return; }
  var t = hariIni(), semua = daftarWoIns().slice().sort(function (a, b) { return (a.TANGGAL + a.PETUGAS) < (b.TANGGAL + b.PETUGAS) ? -1 : 1; });
  var dgSt = semua.map(function (w) { return { w: w, s: statusWoIns(w) }; });
  var ini = dgSt.filter(function (x) { return x.w.TANGGAL === t; });
  var tertunda = dgSt.filter(function (x) { return x.w.TANGGAL < t && x.s.status !== 'selesai'; });
  var selesaiLalu = dgSt.filter(function (x) { return x.w.TANGGAL < t && x.s.status === 'selesai'; }).reverse();
  var depan = dgSt.filter(function (x) { return x.w.TANGGAL > t; });
  var nSelesai = ini.filter(function (x) { return x.s.status === 'selesai'; }).length;
  var nJalan = ini.filter(function (x) { return x.s.status === 'berjalan'; }).length;
  var daftar = function (arr) { return arr.map(function (x) { return kartuWoIns(x.w); }).join(''); };
  var tombolLuar = '<button class="tombol tombol-lebar tombol-garis" type="button" id="w-luar-wo" style="margin-top:14px">+ Tambah temuan di luar WO</button>';
  var kepala = '<h1>Inspeksi · ' + esc(tglTampil(t)) + '</h1><p class="sub">' + (S.data.yantek ? 'WO untuk <b>' + esc(S.data.yantek) + '</b>.' : 'WO yang sudah dibuat di dashboard.') + '</p>' + htmlPesan();
  if (S.subIns === 'gardu') {
    var wg = daftarWoGardu(), tg = wg.filter(function (w) { return w.tanggal === t; });
    var gSelesai = tg.filter(function (w) { var st = statusGarduHp(w); return st === 'WREVIEW' || st === 'DONE'; }).length;
    isi.innerHTML = kepala + '<div class="ringkas-wo"><div><small>WO gardu hari ini</small><b>' + tg.length + '</b></div><div class="ok"><small>Selesai</small><b>' + gSelesai + '</b></div>' +
      '<div class="blm"><small>Belum selesai</small><b>' + (tg.length - gSelesai) + '</b></div></div>' + htmlDaftarWoGardu() + tombolLuar;
  } else isi.innerHTML = kepala +
    (S.data.wo !== undefined && !S.data.yantek ? '<div class="pesan pesan-info">Akun ini belum dihubungkan ke petugas Yantek, jadi semua WO ditampilkan. Admin bisa mengaturnya di dashboard (Kelola Pengguna → Petugas yantek).</div>' : '') +
    (S.data.wo === undefined ? '<div class="pesan pesan-galat">Script MOTAHA di server belum diperbarui ke versi ' + VERSI_SERVER_MIN + '. Hubungi admin, lalu buka menu akun → Perbarui data.</div>' : '') +
    '<div class="ringkas-wo"><div><small>WO hari ini</small><b>' + ini.length + '</b></div><div class="ok"><small>Selesai</small><b>' + nSelesai + '</b></div>' +
    '<div class="blm"><small>Belum selesai</small><b>' + (ini.length - nSelesai) + '</b>' + (nJalan ? '<small>' + nJalan + ' sedang inspeksi</small>' : '') + '</div></div>' +
    '<h2 class="judul-bagian">WO hari ini</h2>' + (ini.length ? daftar(ini) : '<div class="kosong-daftar">Belum ada WO inspeksi untuk hari ini.</div>') +
    (tertunda.length ? '<h2 class="judul-bagian">Belum selesai dari hari sebelumnya (' + tertunda.length + ')</h2>' + daftar(tertunda) : '') +
    (selesaiLalu.length ? '<details class="lainnya"><summary>Selesai 7 hari terakhir (' + selesaiLalu.length + ')</summary>' + daftar(selesaiLalu) + '</details>' : '') +
    (depan.length ? '<details class="lainnya"><summary>Jadwal mendatang (' + depan.length + ')</summary>' + daftar(depan) + '</details>' : '') +
    tombolLuar;
  if ($('#g-perbarui')) $('#g-perbarui').onclick = function () { if (!navigator.onLine) { toast('Sedang offline.'); return; } muatData(); };
  Array.prototype.forEach.call(document.querySelectorAll('[data-wo-gardu]'), function (b) {
    b.onclick = function () { S.woGardu = b.getAttribute('data-wo-gardu'); S.pesan = null; gambar(); window.scrollTo(0, 0); };
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-wo-ins]'), function (b) {
    b.onclick = function () { S.woIns = b.getAttribute('data-wo-ins'); S.woForm = null; S.pesan = null; gambar(); window.scrollTo(0, 0); };
  });
  $('#w-luar-wo').onclick = function () {
    if (S.draf && S.draf.idRencana) S.draf = drafBaru();
    S.insForm = true; S.pesan = null; gambar(); window.scrollTo(0, 0);
  };
}

function gambarDetailWoIns(isi, wo) {
  var s = statusWoIns(wo), pasca = apakahPascaIns(wo), daftarT = temuanWo(wo.ID), a = S.woForm, t = hariIni();
  var A = function (f) { var v = wo['ARUS ' + f + ' (A)']; return v === '' || v === null || v === undefined ? '—' : angkaId(v, v % 1 ? 1 : 0); };
  var jam = function (x) { return x ? String(x.waktu).slice(11, 16) + (x.antre ? ' (antre)' : '') : '—'; };
  var form = '';
  if (a) {
    var tanpa = a.jenis === 'selesai' && !s.temuan;
    form = '<div class="form-absen" id="f-wo-ins"><b>' + (a.jenis === 'mulai' ? 'Start inspeksi' : 'Selesai inspeksi') + '</b>' +
      htmlFoto('w-foto', a.jenis === 'mulai' ? 'Foto awal (start)' : 'Foto finish', true, a.foto) +
      '<div class="medan"><label for="w-koor">Titik koordinat ' + (a.jenis === 'mulai' ? 'awal' : 'akhir') + ' <span class="wajib">*</span></label><div class="baris-isian">' +
      '<input id="w-koor" type="text" inputmode="decimal" value="' + esc(a.koordinat) + '" placeholder="-3.123456, 121.123456"><button class="tombol" type="button" id="w-gps">Lokasi saya</button></div>' +
      '<p class="catatan">Terisi otomatis dari foto / GPS HP.</p></div>' +
      (a.jenis === 'selesai' ? (tanpa ? '<label class="cek-hadir konfirmasi"><input type="checkbox" id="w-tanpa"' + (a.yakin ? ' checked' : '') + '>' +
        '<span>Saya mengonfirmasi <b>tidak ada temuan</b> pada inspeksi WO ini.</span></label>' :
        '<p class="pesan pesan-info">' + s.temuan + ' temuan tercatat pada WO ini.</p>') : '') +
      '<div class="absen-tombol"><button class="tombol-utama" type="button" id="w-simpan">' + (a.jenis === 'mulai' ? 'Start inspeksi' : 'Selesai') + '</button>' +
      '<button class="tombol" type="button" id="w-batal">Batal</button></div></div>';
  }
  var tombol = '';
  if (!a) {
    if (s.status === 'belum') tombol = '<button class="tombol-utama" type="button" id="w-mulai">Start inspeksi</button>';
    else if (s.status === 'berjalan') tombol = '<button class="tombol-utama" type="button" id="w-temuan">+ Tambah temuan</button><button class="tombol" type="button" id="w-selesai">Selesai</button>';
  }
  isi.innerHTML = '<button class="tombol-kembali" type="button" id="w-kembali">‹ Daftar WO inspeksi</button>' +
    '<h1>' + esc(wo.PENYULANG + ' · ' + wo['SECTION/SEGMEN']) + '</h1>' + htmlPesan() +
    '<div class="panel"><div class="tags"><span class="tag ' + (KELAS_STATUS_INS[s.status] || '') + '">' + LABEL_STATUS_INS[s.status] + '</span>' +
    '<span class="tag' + (pasca ? ' tag-tolak' : '') + '">' + esc(wo['JENIS INSPEKSI']) + '</span></div>' +
    '<dl class="rinci"><dt>Tanggal</dt><dd>' + esc(tglTampil(wo.TANGGAL)) + '</dd><dt>Petugas</dt><dd>' + esc(wo.PETUGAS) + '</dd>' +
    (pasca ? '<dt>Status gangguan</dt><dd>' + esc(wo['STATUS GANGGUAN'] || '—') + '</dd><dt>Jam trip</dt><dd>' + esc(String(wo['WAKTU TRIP'] || '—')) + '</dd>' +
      '<dt>Arus gangguan</dt><dd>R ' + A('R') + ' · S ' + A('S') + ' · T ' + A('T') + ' · N ' + A('N') + ' A</dd>' : '') +
    (wo.KETERANGAN ? '<dt>Keterangan</dt><dd>' + esc(wo.KETERANGAN) + '</dd>' : '') + '</dl>' +
    (s.mulai ? '<div class="absen-baris"><div><small>Start</small><b>' + jam(s.mulai) + '</b></div><div><small>Selesai</small><b>' + jam(s.selesai) + '</b></div>' +
      '<div><small>Temuan</small><b>' + s.temuan + '</b></div></div>' : '') +
    form + (tombol ? '<div class="absen-tombol">' + tombol + '</div>' : '') +
    (s.status === 'belum' && !a ? '<p class="catatan">Start: ambil foto awal; titik koordinat dicatat otomatis.</p>' : '') +
    (s.status === 'terlewat' ? '<p class="pesan pesan-galat">WO ini tidak di-Start pada tanggalnya (' + esc(tglTampil(wo.TANGGAL)) + ').</p>' : '') +
    (s.status === 'nanti' ? '<p class="pesan pesan-info">Start bisa dilakukan pada tanggal ' + esc(tglTampil(wo.TANGGAL)) + '.</p>' : '') +
    (s.status === 'selesai' ? '<p class="pesan pesan-ok">Inspeksi selesai' + (s.selesai.tanpaTemuan ? ' — dikonfirmasi <b>tidak ada temuan</b>.' : ' dengan ' + s.temuan + ' temuan.') + '</p>' +
      (wo._fotoMulai || wo._fotoSelesai ? '<div class="foto-titik">' + htmlFotoServer(wo._fotoMulai, 'Foto awal') + htmlFotoServer(wo._fotoSelesai, 'Foto finish') + '</div>' : '') : '') +
    '</div>' +
    (s.status !== 'belum' && s.status !== 'nanti' && s.status !== 'terlewat' ? '<h2 class="judul-bagian">Temuan WO ini (' + daftarT.length + ')</h2>' +
      (daftarT.length ? daftarT.map(function (x) {
        return '<div class="kartu"><div class="kartu-judul">' + esc(x['JENIS TEMUAN']) + (x._lokal ? '' : ' · ' + esc(x.ID)) + '</div>' +
          (x['KETERANGAN'] ? '<div class="kartu-ket">' + esc(x['KETERANGAN']) + '</div>' : '') +
          (x['KOORDINAT'] ? '<div class="kartu-ket">📍 ' + esc(x['KOORDINAT']) + '</div>' : '') +
          (x._lokal ? '<div class="tags"><span class="tag tag-tunggu">Belum terkirim</span></div>' : '') + '</div>';
      }).join('') : '<div class="kosong-daftar">Belum ada temuan.' + (s.status === 'berjalan' ? ' Tekan <b>+ Tambah temuan</b> bila ada potensi gangguan.' : '') + '</div>') : '');
  pasangDetailWoIns(wo, s);
}

function pasangDetailWoIns(wo, s) {
  var a = S.woForm;
  $('#w-kembali').onclick = function () { S.woIns = null; S.woForm = null; S.pesan = null; gambar(); window.scrollTo(0, 0); };
  if ($('#w-mulai')) $('#w-mulai').onclick = function () { S.woForm = { jenis: 'mulai', foto: null, koordinat: '' }; S.pesan = null; gambar(); };
  if ($('#w-selesai')) $('#w-selesai').onclick = function () { S.woForm = { jenis: 'selesai', foto: null, koordinat: '', yakin: false }; S.pesan = null; gambar(); };
  if ($('#w-temuan')) $('#w-temuan').onclick = function () {
    if (!S.draf || S.draf.idRencana !== wo.ID) S.draf = drafDariWo(wo);
    DB.taruh('draf', S.draf).catch(function () {});
    S.insForm = true; S.pesan = null; gambar(); window.scrollTo(0, 0);
  };
  pasangFotoServer();
  if (!a) return;
  var lokasi = wo.PENYULANG + ' · ' + wo['SECTION/SEGMEN'];
  pasangFoto('w-foto', function (foto) {
    a.koordinat = $('#w-koor').value.trim(); a.foto = foto;
    if (koordinatFotoLayak(foto) && !a.koordinat) a.koordinat = foto.koordinat; else if (!a.koordinat) toast(pesanKoordinatFoto(foto));
    gambar();
  }, a.jenis === 'mulai' ? 'MOTAHA Inspeksi · Start' : 'MOTAHA Inspeksi · Finish', lokasi);
  $('#w-koor').oninput = function () { a.koordinat = $('#w-koor').value.trim(); };
  $('#w-gps').onclick = function () { ambilLokasi(function (k, ak) { a.koordinat = k; gambar(); toast('Lokasi didapat (±' + ak + ' m).'); }); };
  if ($('#w-tanpa')) $('#w-tanpa').onchange = function () { a.yakin = $('#w-tanpa').checked; };
  $('#w-batal').onclick = function () { S.woForm = null; gambar(); };
  $('#w-simpan').onclick = async function () {
    a.koordinat = $('#w-koor').value.trim();
    var tanpa = a.jenis === 'selesai' && !statusWoIns(wo).temuan;
    if (!a.foto) { toast(a.jenis === 'mulai' ? 'Ambil foto awal dulu.' : 'Ambil foto finish dulu.'); return; }
    if (tanpa && !a.yakin) { toast('Centang konfirmasi tidak ada temuan.'); return; }
    if (a.jenis === 'mulai' && wo.TANGGAL !== hariIni()) { toast('Start hanya bisa pada tanggal WO.'); return; }
    if (!koordinatSah(a.koordinat)) {
      toast('Mencari lokasi GPS (akurasi ≤ ' + AKURASI_MAKS + ' m)…');
      var l = null, galatL = null;
      try { l = await cariLokasiAkurat(30000); } catch (eL) { galatL = eL; }
      if (!l) { S.pesan = { jenis: 'galat', teks: 'Titik koordinat belum didapat. ' + (galatL ? galatL.message : '') + ' Lalu tekan Lokasi saya.' }; gambar(); return; }
      a.koordinat = l.koordinat;
    }
    var waktu = waktuLokal(), id = 'WIN-' + waktu.slice(0, 10).replace(/-/g, '') + '-' + hex(4);
    var aksi = a.jenis === 'mulai' ? 'mulaiInspeksi' : 'selesaiInspeksi';
    var item = { idAntre: id, aksi: aksi, dibuat: new Date().toISOString(), status: 'menunggu', pesan: '', percobaan: 0,
      ringkasan: { judul: (a.jenis === 'mulai' ? 'Start inspeksi · ' : 'Selesai inspeksi · ') + wo.PENYULANG + ' · ' + wo['SECTION/SEGMEN'],
        sub: wo.PETUGAS + ' · ' + waktu.slice(11, 16) + (tanpa ? ' · tidak ada temuan' : ''), tanggal: waktu.slice(0, 10) },
      muatan: { idKlien: id, idRencana: wo.ID, waktu: waktu, koordinat: a.koordinat, foto: { mime: a.foto.mime, data: a.foto.data }, tanpaTemuan: tanpa } };
    try { await DB.simpan(item); } catch (e) { S.pesan = { jenis: 'galat', teks: 'Gagal menyimpan di HP: ' + e.message }; gambar(); return; }
    await muatAntrean();
    S.woForm = null;
    S.pesan = { jenis: 'ok', teks: a.jenis === 'mulai' ? 'Inspeksi dimulai ' + waktu.slice(11, 16) + '. Tekan + Tambah temuan bila ada potensi gangguan.' :
      'Inspeksi selesai ' + waktu.slice(11, 16) + (tanpa ? ' — tidak ada temuan.' : '.') };
    gambar(); window.scrollTo(0, 0); kirimAntrean();
  };
}

/* ---------- Tindak lanjut ---------- */
/* ---------- WO Inspeksi & Pengukuran Gardu ----------
 * WO dibuat admin di dashboard (Distribusi › Inspeksi Gardu Distribusi). Petugas mengisi kondisi gardu, trafo, PHBTR,
 * kabel & skun per jurusan, arus tiap fasa per jurusan dan tegangan pangkal — semua dengan foto.
 * Disimpan di HP dulu (draf + antrean). Saat dikirim, foto diunggah satu per satu (unggahFotoGardu) lalu hasil (simpanHasilInspeksiGardu).
 */
function infoGardu() { return (S.data && S.data.woGardu) || { wo: [] }; }
function daftarWoGardu() { return infoGardu().wo || []; }
function cariWoGardu(id) { return daftarWoGardu().filter(function (w) { return w.id === id; })[0] || null; }
function antreGardu(id) { return S.antrean.filter(function (x) { return x.aksi === 'inspeksiGardu' && x.muatan && x.muatan.id === id; })[0] || null; }
function simpanDrafGardu() { DB.taruh('drafGardu', S.drafGardu).catch(function () {}); }
function fasaArusGardu(w) { return w.satuFasa ? ['R', 'N'] : ['R', 'S', 'T', 'N']; }
function fasaNhGardu(w) { return w.satuFasa ? ['R'] : ['R', 'S', 'T']; }
function ukurVGardu(w) { return w.satuFasa ? ['RN'] : ['RN', 'SN', 'TN', 'RS', 'ST', 'RT']; }
function labelV(k) { return k.charAt(0) + '-' + k.charAt(1); }

function htmlDaftarWoGardu() {
  var g = S.data && S.data.woGardu;
  var kepala = function (n) {
    return '<div class="g-judul-baris"><h2 class="judul-bagian">WO inspeksi & pengukuran gardu' + (n ? ' (' + n + ')' : '') + '</h2>' +
      '<button type="button" class="tombol tombol-kecil" id="g-perbarui"' + (S.memuatData || !navigator.onLine ? ' disabled' : '') + '>' + (S.memuatData ? 'Memuat…' : '⟳ Perbarui') + '</button></div>';
  };
  if (!g) return kepala(0) + '<div class="pesan pesan-galat">Script MOTAHA di server belum versi 2026-10-18.77 atau lebih baru, jadi WO gardu belum bisa tampil. Minta admin men-deploy versi terbaru (Deploy → Manage deployments → New version), lalu ketuk ⟳ Perbarui.</div>';
  if (g.ok === false) return kepala(0) + '<div class="pesan pesan-galat">WO gardu tidak bisa dibaca dari server: ' + esc(g.error || 'galat tidak dikenal') + '</div>';
  var daftar = (g.wo || []).slice().sort(function (a, b) { return a.tanggal < b.tanggal ? -1 : a.tanggal > b.tanggal ? 1 : 0; });
  var info = 'Data diambil ' + esc(jamTampil(S.data.diambil)) + '.';
  if (!daftar.length) {
    var lain = (g.jumlahSemua || 0);
    return kepala(0) + '<div class="kosong-daftar">Belum ada WO inspeksi gardu' + (g.yantek ? ' untuk <b>' + esc(g.yantek) + '</b>' : '') + ' (7 hari ke belakang s.d. 14 hari ke depan).</div>' +
      (lain ? '<p class="catatan">Ada ' + lain + ' WO gardu untuk petugas lain. WO hanya tampil di akun petugas yantek yang dipilih saat WO dibuat.</p>' : '') +
      '<p class="catatan">' + info + ' WO yang baru dibuat di dashboard muncul setelah ⟳ Perbarui.</p>';
  }
  var t = hariIni();
  return kepala(daftar.length) + daftar.map(function (w) {
    var q = antreGardu(w.id), draf = S.drafGardu[w.id], sg = statusGarduHp(w);
    var st = sg === 'TOLAK' ? ['Ditolak server', 'tag-tolak', 'belum'] : sg === 'KIRIM' ? ['Hasil menunggu kirim', 'tag-tunggu', 'berjalan'] :
      sg === 'WREVIEW' ? ['WREVIEW · menunggu review', 'tag-sudah', 'selesai'] :
      sg === 'INPRG' ? [w.catatanReview ? 'INPRG · dikembalikan' : 'INPRG · sedang inspeksi', w.catatanReview ? 'tag-tolak' : 'tag-jalan', 'berjalan'] :
      w.tanggal < t ? ['WINSP · terlewat', 'tag-tolak', 'terlewat'] : w.tanggal === t ? ['WINSP · hari ini', 'tag-belum', 'belum'] : ['WINSP · terjadwal', '', 'nanti'];
    return '<button type="button" class="kartu kartu-wo st-' + st[2] + '" data-wo-gardu="' + esc(w.id) + '">' +
      '<div class="kartu-judul">' + esc((w.kode || w.gardu) + ' · ' + w.penyulang) + '</div>' +
      '<div class="kartu-ket">' + esc([w.alamat, w.kva ? w.kva + ' kVA ' + w.fasa : ''].filter(Boolean).join(' · ')) + '</div>' +
      '<div class="tags"><span class="tag ' + st[1] + '">' + st[0] + '</span>' + (w.tanggal !== t ? '<span class="tag">' + esc(tglTampil(w.tanggal)) + '</span>' : '') +
      (draf && !q && sg !== 'WREVIEW' ? '<span class="tag tag-jalan">Draf tersimpan</span>' : '') + '</div></button>';
  }).join('') + '<p class="catatan">' + info + '</p>';
}

/** Status WO gardu di HP: dari server + antrean (mulai / hasil yang belum terkirim). */
var LABEL_ST_GARDU = { WINSP: 'Menunggu inspeksi', INPRG: 'Sedang inspeksi', WREVIEW: 'Menunggu review', DONE: 'Selesai' };
function statusGarduHp(w) {
  var q = antreGardu(w.id);
  if (q) return q.status === 'ditolak' ? 'TOLAK' : 'KIRIM';
  var m = S.antrean.filter(function (x) { return x.aksi === 'mulaiWoGardu' && x.muatan && x.muatan.id === w.id && x.status !== 'ditolak'; })[0];
  return m && w.status === 'WINSP' ? 'INPRG' : (w.status || 'WINSP');
}

function drafGarduBaru() { return { waktu: '', bersih: '', kunci: '', trafo: '', phbtr: '', jml: 1, jur: {}, v: {}, foto: {}, catatan: '' }; }

/** Baca semua isian form ke draf (foto disimpan saat diambil). */
function ambilIsianGardu(w, f) {
  var nilai = function (id) { var el = document.getElementById(id); return el ? el.value : undefined; };
  var radioV = function (nm) { var r = document.querySelector('input[name="' + nm + '"]:checked'); return r ? r.value : ''; };
  if (!document.getElementById('g-waktu')) return;
  f.waktu = nilai('g-waktu'); f.bersih = radioV('g-bersih'); f.kunci = radioV('g-kunci'); f.trafo = radioV('g-trafo'); f.phbtr = radioV('g-phbtr');
  f.jml = +(radioV('g-jml') || f.jml || 1); f.catatan = nilai('g-cat') || '';
  for (var j = 1; j <= 5; j++) {
    if (!document.getElementById('g-j' + j + '-jk')) continue;
    var o = f.jur[j] = f.jur[j] || { nh: {}, arus: {} };
    fasaNhGardu(w).forEach(function (fs) { o.nh[fs] = nilai('g-j' + j + '-nh' + fs); });
    o.jk = nilai('g-j' + j + '-jk'); o.uk = nilai('g-j' + j + '-uk'); o.skun = radioV('g-j' + j + '-skun');
    fasaArusGardu(w).forEach(function (fs) { o.arus[fs] = nilai('g-j' + j + '-i' + fs); });
  }
  ukurVGardu(w).forEach(function (k) { f.v[k] = nilai('g-v' + k); });
}

function gambarFormGardu(isi) {
  var w = cariWoGardu(S.woGardu), q = w && antreGardu(w.id);
  if (!w) { S.woGardu = null; gambarInspeksiWo(isi); return; }
  var sg = statusGarduHp(w);
  var kepalaWo = '<button class="tombol-kembali" type="button" id="g-kembali">‹ Daftar WO inspeksi</button>' +
    '<h1>Inspeksi gardu ' + esc(w.kode || '') + '</h1><p class="sub">' + esc(w.id + ' · ' + w.penyulang + (w.kva ? ' · ' + w.kva + ' kVA ' + w.fasa : '')) + '</p>' + htmlPesan() +
    '<div class="panel"><div class="wo-kunci"><small>WO ' + esc(w.id) + ' · rencana ' + esc(tglTampil(w.tanggal)) + '</small><dl class="rinci"><dt>Gardu</dt><dd>' + esc((w.kode || '') + ' · ' + w.gardu) + '</dd>' +
    '<dt>Alamat</dt><dd>' + esc(w.alamat || '—') + '</dd><dt>Petugas</dt><dd>' + esc(w.petugas) + '</dd></dl>' +
    (w.lat && w.lng ? '<a class="catatan" href="https://www.google.com/maps/dir/?api=1&destination=' + w.lat + ',' + w.lng + '" target="_blank" rel="noopener">Petunjuk arah ke gardu ›</a>' : '') + '</div>';
  var kembali = function () { $('#g-kembali').onclick = function () { S.woGardu = null; S.pesan = null; gambar(); window.scrollTo(0, 0); }; };
  if (sg === 'WREVIEW' || sg === 'KIRIM') {
    isi.innerHTML = kepalaWo + '<div class="pesan pesan-info">' + (sg === 'KIRIM' ? 'Hasil inspeksi tersimpan di HP dan menunggu dikirim (tab Antrean).' :
      'Hasil inspeksi sudah terkirim' + (w.diinspeksi ? ' (' + esc(w.diinspeksi) + ')' : '') + ' dan <b>menunggu review pegawai</b> (WREVIEW). Bila dikembalikan, WO muncul lagi dengan catatan perbaikan.') + '</div></div>';
    kembali(); return;
  }
  if (sg === 'WINSP') {
    isi.innerHTML = kepalaWo + '<p class="catatan" style="margin:10px 0">Status <b>WINSP</b> (menunggu inspeksi). Tekan <b>Mulai inspeksi</b> saat tiba di gardu — status berubah menjadi <b>INPRG</b>, lalu form inspeksi & pengukuran terbuka.</p>' +
      '<button class="tombol-utama" type="button" id="g-mulai">Mulai inspeksi</button></div>';
    kembali();
    $('#g-mulai').onclick = function () {
      var tb = this; tb.disabled = true; tb.textContent = 'Mencari lokasi…';
      lokasiHp(10000).then(async function (l) {
        var d = new Date(), wkt = hariIni() + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
        var item = { idAntre: 'GDM-' + w.id, aksi: 'mulaiWoGardu', dibuat: new Date().toISOString(), status: 'menunggu', pesan: '', percobaan: 0,
          ringkasan: { judul: 'Mulai inspeksi gardu ' + (w.kode || w.gardu), sub: w.id + ' · ' + wkt, tanggal: hariIni() },
          muatan: { id: w.id, waktu: wkt, koordinat: l ? l.koordinat : '' } };
        try { await DB.simpan(item); } catch (err) { toast('Gagal menyimpan di HP: ' + err.message); tb.disabled = false; tb.textContent = 'Mulai inspeksi'; return; }
        await muatAntrean(); S.pesan = { jenis: 'ok', teks: 'Inspeksi dimulai (INPRG). Isi form di bawah.' }; gambar(); window.scrollTo(0, 0); kirimAntrean();
      });
    };
    return;
  }
  var F = infoGardu().form || {}, at = infoGardu().aturan || { vMin: 198, vMax: 231, vNominal: 220 };
  if (!S.drafGardu[w.id] && w.catatanReview && S.drafGarduKirim[w.id]) { S.drafGardu[w.id] = JSON.parse(JSON.stringify(S.drafGarduKirim[w.id])); S.drafGardu[w.id].dariKirim = true; simpanDrafGardu(); }
  var f = S.drafGardu[w.id] = S.drafGardu[w.id] || drafGarduBaru();
  if (!f.waktu) { var d = new Date(); f.waktu = hariIni() + 'T' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  var opsi = function (daftar, pilih) { return '<option value="">—</option>' + (daftar || []).map(function (v) { return '<option' + (v === pilih ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join(''); };
  var ubin = function (k, label) {
    var ada = f.foto[k];
    return '<label class="g-foto' + (ada ? ' ada' : '') + '" for="gf-' + k + '"><input id="gf-' + k + '" data-gfoto="' + k + '" data-label="' + esc(label) + '" type="file" accept="image/*" capture="environment">' +
      (ada ? '<img src="' + ada.data + '" alt=""><small>✓ ' + esc(label) + '</small>' : IKON.kamera + '<small>' + esc(label) + '</small>') + '</label>';
  };
  var jurusan = function (n) {
    var o = f.jur[n] || { nh: {}, arus: {} };
    return '<fieldset class="g-fs" data-jur="' + n + '"' + (n > f.jml ? ' hidden' : '') + '><legend>Jurusan ' + n + '</legend>' +
      '<div class="medan"><span class="label">NH fuse terpasang <span class="wajib">*</span></span><div class="g-nh">' + fasaNhGardu(w).map(function (fs) {
        return '<label><b>' + fs + '</b><select id="g-j' + n + '-nh' + fs + '">' + opsi(F.nh, o.nh[fs]) + '</select></label>'; }).join('') + '</div></div>' +
      '<div class="g-dua"><div class="medan"><label for="g-j' + n + '-jk">Jenis kabel <span class="wajib">*</span></label><select id="g-j' + n + '-jk">' + opsi(F.jenisKabel, o.jk) + '</select></div>' +
      '<div class="medan"><label for="g-j' + n + '-uk">Ukuran kabel <span class="wajib">*</span></label><input id="g-j' + n + '-uk" list="g-ukuran" value="' + esc(o.uk || '') + '" placeholder="3x70+1x50 mm²"></div></div>' +
      '<div class="medan"><span class="label">Kondisi kabel skun <span class="wajib">*</span></span>' + radio('g-j' + n + '-skun', F.skun || [], o.skun) + '</div>' +
      '<div class="medan"><span class="label">Arus (A) & foto tiap fasa <span class="wajib">*</span></span><div class="g-ukur">' + fasaArusGardu(w).map(function (fs) {
        return '<div class="g-sel"><label for="g-j' + n + '-i' + fs + '">' + fs + '</label><input id="g-j' + n + '-i' + fs + '" type="number" min="0" step="any" inputmode="decimal" value="' + esc(o.arus[fs] || '') + '" placeholder="A">' +
          ubin('j' + n + fs, 'J' + n + ' arus ' + fs) + '</div>'; }).join('') + '</div></div></fieldset>';
  };
  isi.innerHTML = '<button class="tombol-kembali" type="button" id="g-kembali">‹ Daftar WO inspeksi</button>' +
    '<h1>Inspeksi gardu ' + esc(w.kode || '') + '</h1><p class="sub">' + esc(w.id + ' · ' + w.penyulang + (w.kva ? ' · ' + w.kva + ' kVA ' + w.fasa : '')) + '</p>' + htmlPesan() +
    (w.catatanReview ? '<div class="pesan pesan-galat"><b>Dikembalikan reviewer:</b> ' + esc(w.catatanReview) + (/[.!?]$/.test(w.catatanReview) ? ' ' : '. ') +
      (f.dariKirim ? 'Isian & foto terakhir yang dikirim sudah dimuat ulang — perbaiki bagian yang diminta lalu simpan lagi.' : 'Perbaiki lalu simpan lagi.') + '</div>' : '') +
    (q ? '<div class="pesan pesan-' + (q.status === 'ditolak' ? 'galat' : 'info') + '">' + (q.status === 'ditolak' ? 'Hasil ini ditolak server: ' + esc(q.pesan) + ' Perbaiki lalu simpan lagi.' : 'Hasil WO ini sudah tersimpan di HP dan menunggu dikirim. Menyimpan lagi akan mengganti data di antrean.') + '</div>' : '') +
    '<form id="f-gardu" class="panel" novalidate>' +
    '<div class="wo-kunci"><small>WO ' + esc(w.id) + ' · rencana ' + esc(tglTampil(w.tanggal)) + '</small><dl class="rinci"><dt>Gardu</dt><dd>' + esc((w.kode || '') + ' · ' + w.gardu) + '</dd>' +
    '<dt>Alamat</dt><dd>' + esc(w.alamat || '—') + '</dd><dt>Petugas</dt><dd>' + esc(w.petugas) + '</dd></dl>' +
    (w.lat && w.lng ? '<a class="catatan" href="https://www.google.com/maps/dir/?api=1&destination=' + w.lat + ',' + w.lng + '" target="_blank" rel="noopener">Petunjuk arah ke gardu ›</a>' : '') + '</div>' +
    '<div class="medan"><label for="g-waktu">Waktu inspeksi <span class="wajib">*</span></label><input id="g-waktu" type="datetime-local" value="' + esc(f.waktu) + '"></div>' +
    '<h2 class="g-h">Gardu dan trafo</h2>' +
    '<div class="medan"><span class="label">Kebersihan gardu <span class="wajib">*</span></span>' + radio('g-bersih', F.kebersihan || [], f.bersih) + '</div>' +
    '<div class="medan"><span class="label">Kunci gardu <span class="wajib">*</span></span>' + radio('g-kunci', F.kunci || [], f.kunci) + '</div>' +
    '<div class="medan"><span class="label">Kondisi trafo <span class="wajib">*</span></span>' + radio('g-trafo', F.trafo || [], f.trafo) + '</div>' +
    '<h2 class="g-h">PHBTR</h2>' +
    '<div class="medan"><span class="label">Kondisi PHBTR <span class="wajib">*</span></span>' + radio('g-phbtr', F.phbtr || [], f.phbtr) + '</div>' +
    '<div class="medan"><span class="label">Foto PHBTR <span class="wajib">*</span></span><div class="g-dua">' + ubin('luar', 'PHBTR tampak luar') + ubin('dalam', 'PHBTR tampak dalam') + '</div></div>' +
    '<div class="medan"><span class="label">Jumlah jurusan <span class="wajib">*</span></span>' + radio('g-jml', ['1', '2', '3', '4', '5'].slice(0, F.maksJurusan || 5), String(f.jml)) + '</div>' +
    '<datalist id="g-ukuran">' + (F.ukuranKabel || []).map(function (u) { return '<option value="' + esc(u) + '">'; }).join('') + '</datalist>' +
    [1, 2, 3, 4, 5].slice(0, F.maksJurusan || 5).map(jurusan).join('') +
    '<h2 class="g-h">Tegangan pangkal</h2><div class="medan"><span class="label">Tegangan (V) & foto tiap pengukuran <span class="wajib">*</span></span><div class="g-ukur">' + ukurVGardu(w).map(function (k) {
      return '<div class="g-sel"><label for="g-v' + k + '">' + labelV(k) + '</label><input id="g-v' + k + '" type="number" min="0" step="any" inputmode="decimal" value="' + esc(f.v[k] || '') + '" placeholder="' + (k.charAt(1) === 'N' ? at.vNominal : 380) + ' V">' +
        ubin('v' + k, 'Tegangan ' + labelV(k)) + '</div>'; }).join('') + '</div>' +
    '<p class="catatan">' + (w.satuFasa ? 'Trafo 1 fasa: cukup R-N.' : 'Fasa-netral normal ' + at.vMin + '–' + at.vMax + ' V; fasa-fasa ±380 V.') + '</p></div>' +
    '<div class="g-ringkas" id="g-ringkas"></div>' +
    '<div class="medan"><label for="g-cat">Catatan</label><textarea id="g-cat" rows="2" placeholder="opsional">' + esc(f.catatan) + '</textarea></div>' +
    '<button class="tombol-utama" type="submit">Simpan hasil inspeksi</button>' +
    '<p class="catatan" style="margin-top:8px">Isian & foto tersimpan otomatis di HP sebagai draf. Data dikirim saat ada sinyal (' + (ukurVGardu(w).length + 2 + fasaArusGardu(w).length) + '+ foto).</p></form>';
  pasangFormGardu(w, f);
}

function ringkasGardu(w, f) {
  var tot = { R: 0, S: 0, T: 0, N: 0 }, ada = false;
  for (var j = 1; j <= f.jml; j++) { var o = f.jur[j]; if (!o) continue; fasaArusGardu(w).forEach(function (fs) { var v = o.arus[fs]; if (v !== '' && v !== undefined) { tot[fs] += +v; ada = true; } }); }
  var kva = 0, vv = [];
  ['R', 'S', 'T'].forEach(function (fs) { if (w.satuFasa && fs !== 'R') return; var v = f.v[fs + 'N']; if (v) { vv.push(+v); kva += tot[fs] * v / 1000; } });
  var el = document.getElementById('g-ringkas'); if (!el) return;
  el.innerHTML = ada ? '<b>Total arus</b> ' + fasaArusGardu(w).map(function (fs) { return fs + ' ' + angkaId(tot[fs], 1); }).join(' · ') + ' A' +
    (vv.length ? '<br><b>Beban</b> ' + angkaId(kva, 1) + ' kVA' + (w.kva ? ' (' + angkaId(kva / w.kva * 100, 1) + '%)' : '') : '') : '';
}

function pasangFormGardu(w, f) {
  var simpanNanti = (function () { var t; return function () { clearTimeout(t); t = setTimeout(function () { ambilIsianGardu(w, f); simpanDrafGardu(); ringkasGardu(w, f); }, 300); }; })();
  var form = document.getElementById('f-gardu');
  form.addEventListener('input', simpanNanti); form.addEventListener('change', simpanNanti);
  ringkasGardu(w, f);
  $('#g-kembali').onclick = function () { ambilIsianGardu(w, f); simpanDrafGardu(); S.woGardu = null; S.pesan = null; gambar(); window.scrollTo(0, 0); };
  Array.prototype.forEach.call(document.querySelectorAll('input[name="g-jml"]'), function (r) {
    r.addEventListener('change', function () {
      f.jml = +r.value;
      Array.prototype.forEach.call(document.querySelectorAll('[data-jur]'), function (fs) { fs.hidden = +fs.getAttribute('data-jur') > f.jml; });
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('input[data-gfoto]'), function (inp) {
    inp.onchange = function () {
      var berkas = inp.files && inp.files[0]; if (!berkas) return;
      var k = inp.getAttribute('data-gfoto'), label = inp.getAttribute('data-label');
      toast('Memproses foto…');
      siapkanFoto(berkas, (w.kode || '') + ' · ' + label, 'WO ' + w.id).then(function (h) {
        f.foto[k] = { mime: h.mime, data: h.data, kb: h.kb, koordinat: h.koordinat };
        simpanDrafGardu();
        var lbl = inp.parentNode; lbl.classList.add('ada');
        Array.prototype.forEach.call(lbl.querySelectorAll('img,small,svg'), function (x) { x.remove(); });
        lbl.insertAdjacentHTML('beforeend', '<img src="' + h.data + '" alt=""><small>✓ ' + esc(label) + '</small>');
      }).catch(function (e) { toast(e.message); }).then(function () { inp.value = ''; });
    };
  });
  form.onsubmit = async function (e) {
    e.preventDefault();
    ambilIsianGardu(w, f);
    var salah = '', cek = function (k, t) { if (!salah && k) salah = t; };
    cek(!f.waktu, 'Waktu inspeksi wajib diisi.'); cek(f.waktu && f.waktu.slice(0, 10) > hariIni(), 'Waktu inspeksi tidak boleh di masa depan.');
    cek(!f.bersih, 'Pilih kebersihan gardu.'); cek(!f.kunci, 'Pilih kunci gardu.'); cek(!f.trafo, 'Pilih kondisi trafo.'); cek(!f.phbtr, 'Pilih kondisi PHBTR.');
    cek(!f.foto.luar || !f.foto.dalam, 'Ambil foto PHBTR tampak luar & tampak dalam.');
    for (var j = 1; j <= f.jml; j++) {
      var o = f.jur[j] || { nh: {}, arus: {} };
      fasaNhGardu(w).forEach(function (fs) { cek(!o.nh[fs], 'Jurusan ' + j + ': pilih NH fuse fasa ' + fs + '.'); });
      cek(!o.jk, 'Jurusan ' + j + ': pilih jenis kabel.'); cek(!String(o.uk || '').trim(), 'Jurusan ' + j + ': isi ukuran kabel.'); cek(!o.skun, 'Jurusan ' + j + ': pilih kondisi kabel skun.');
      fasaArusGardu(w).forEach(function (fs) { cek(o.arus[fs] === '' || o.arus[fs] === undefined || +o.arus[fs] < 0, 'Jurusan ' + j + ': isi arus fasa ' + fs + '.'); cek(!f.foto['j' + j + fs], 'Jurusan ' + j + ': ambil foto arus fasa ' + fs + '.'); });
    }
    ukurVGardu(w).forEach(function (k) { cek(!f.v[k] || +f.v[k] <= 0, 'Isi tegangan pangkal ' + labelV(k) + '.'); cek(!f.foto['v' + k], 'Ambil foto tegangan ' + labelV(k) + '.'); });
    if (salah) { S.pesan = { jenis: 'galat', teks: salah }; gambar(); window.scrollTo(0, 0); return; }
    var item = { idAntre: 'GDI-' + w.id, aksi: 'inspeksiGardu', dibuat: new Date().toISOString(), status: 'menunggu', pesan: '', percobaan: 0,
      ringkasan: { judul: 'Inspeksi gardu ' + (w.kode || w.gardu) + ' · ' + w.penyulang, sub: f.jml + ' jurusan · trafo ' + f.trafo + ' · PHBTR ' + f.phbtr, tanggal: f.waktu.slice(0, 10) },
      muatan: { id: w.id }, draf: JSON.parse(JSON.stringify(f)), idFoto: {} };
    try { await DB.simpan(item); } catch (err) { S.pesan = { jenis: 'galat', teks: 'Gagal menyimpan di HP: ' + err.message }; gambar(); return; }
    delete S.drafGardu[w.id]; simpanDrafGardu();
    S.woGardu = null; await muatAntrean();
    S.pesan = { jenis: 'ok', teks: (navigator.onLine ? 'Hasil inspeksi gardu tersimpan dan sedang dikirim (foto diunggah satu per satu).' : 'Hasil inspeksi gardu tersimpan di HP. Akan dikirim otomatis saat ada sinyal.') +
      ' Setelah terkirim, status menjadi WREVIEW (menunggu review pegawai).' };
    gambar(); window.scrollTo(0, 0);
    kirimAntrean();
  };
}

/** Kirim satu hasil inspeksi gardu dari antrean: unggah foto yang belum terunggah (ID disimpan agar bisa dilanjutkan), lalu simpan hasil. */
async function kirimInspeksiGardu(item) {
  var f = item.draf, w = { satuFasa: false }, idF = item.idFoto = item.idFoto || {};
  var wo = cariWoGardu(item.muatan.id); if (wo) w = wo;
  var kunci = Object.keys(f.foto).filter(function (k) {
    if (k === 'luar' || k === 'dalam' || k.charAt(0) === 'v') return true;
    var m = /^j(\d)/.exec(k); return m && +m[1] <= f.jml;
  });
  for (var i = 0; i < kunci.length; i++) {
    var k = kunci[i]; if (idF[k]) continue;
    var r = await api('unggahFotoGardu', { foto: { mime: f.foto[k].mime, data: f.foto[k].data }, nama: item.muatan.id + '_' + k });
    idF[k] = r.id; await DB.simpan(item);
  }
  var jurusan = [];
  for (var j = 1; j <= f.jml; j++) {
    var o = f.jur[j] || { nh: {}, arus: {} }, foto = {};
    Object.keys(o.arus).forEach(function (fs) { foto[fs] = idF['j' + j + fs] || ''; });
    jurusan.push({ nh: o.nh, kabelJenis: o.jk, kabelUkuran: o.uk, skun: o.skun, arus: o.arus, foto: foto });
  }
  var fotoTegangan = {}; Object.keys(f.v).forEach(function (k) { fotoTegangan[k] = idF['v' + k] || ''; });
  var koor = (f.foto.luar && f.foto.luar.koordinat) || '';
  await api('simpanHasilInspeksiGardu', { id: item.muatan.id, waktu: String(f.waktu).replace('T', ' '), koordinat: koor,
    kebersihan: f.bersih, kunci: f.kunci, kondisiTrafo: f.trafo, kondisiPhbtr: f.phbtr, fotoPhbtrLuar: idF.luar, fotoPhbtrDalam: idF.dalam,
    jurusan: jurusan, tegangan: f.v, fotoTegangan: fotoTegangan, catatan: f.catatan });
}

function daftarTemuan() {
  // Temuan terbuka dari server + temuan baru di antrean yang belum terkirim (status Belum Eksekusi).
  var belumEks = S.data.pilihan.status[0];
  var lokal = S.antrean.filter(function (x) { return x.aksi === 'simpanInspeksi' && x.muatan.status === belumEks; }).map(function (x) {
    var m = x.muatan;
    return { 'ID': x.idAntre, 'TANGGAL INSPEKSI': m.tanggal, 'PENYULANG': m.penyulang, 'SECTION/SEGMEN': m.section, 'JENIS TEMUAN': m.jenis,
      'RENCANA TINDAK LANJUT': m.rencana, 'KEBUTUHAN MATERIAL': m.material, 'KOORDINAT': m.koordinat, 'KETERANGAN': m.keterangan,
      'JENIS TINDAKAN': m.tindakan || '', 'STATUS IZIN': m.izin || '',
      'PETUGAS INSPEKSI': m.petugasInspeksi, 'ID RENCANA': m.idRencana || '', _lokal: true };
  });
  var ada = {}; lokal.forEach(function (x) { ada[x.ID] = true; });
  return lokal.concat((S.data.terbuka || []).filter(function (x) { return !ada[x.ID]; }));
}

function eksekusiTertunda(id) { return S.antrean.filter(function (x) { return x.aksi === 'eksekusiInspeksi' && x.muatan.id === id; })[0]; }

/** Nama petugas inspeksi / eksekusi = akun yang login (terkunci; server juga memakai akun login). */
function htmlPetugasLogin(id, label) {
  return '<div class="medan"><label for="' + id + '">' + label + '</label><input id="' + id + '" type="text" value="' + esc(namaLogin()) + '" readonly aria-readonly="true" class="isian-terkunci">' +
    '<p class="catatan">Otomatis sesuai akun yang masuk.</p></div>';
}
function htmlPetugasEksekusi(id) { return htmlPetugasLogin(id, 'Nama petugas eksekusi'); }

function cocokCari(x) {
  if (S.saringPy && x['PENYULANG'] !== S.saringPy) return false;
  var q = S.cari.toUpperCase();
  if (!q) return true;
  return [x.ID, x['PENYULANG'], x['SECTION/SEGMEN'], x['KETERANGAN'], x['JENIS TEMUAN'], x['PETUGAS INSPEKSI'], x['PETUGAS EKSEKUSI']]
    .join(' ').toUpperCase().indexOf(q) !== -1;
}

function gambarTindakLanjut(isi) {
  if (S.detail) { gambarDetail(isi); return; }
  var selesaiMode = S.tlMode === 'selesai';
  var belum = daftarTemuan(), selesai = S.data.selesai || [];
  var semua = selesaiMode ? selesai : belum;
  var py = {}; semua.forEach(function (x) { py[x['PENYULANG']] = (py[x['PENYULANG']] || 0) + 1; });
  if (S.saringPy && !py[S.saringPy]) S.saringPy = '';
  var tampil = semua.filter(cocokCari);
  var nSelesai = S.data.jumlahSelesai !== undefined ? S.data.jumlahSelesai : selesai.length;
  isi.innerHTML = '<h1>Tindak lanjut</h1><p class="sub">' + belum.length + ' belum dieksekusi · ' + nSelesai + ' selesai' +
    (S.data.diambil ? ' · data ' + esc(jamTampil(S.data.diambil)) : '') + '</p>' + htmlPesan() +
    '<div class="segmen" role="tablist">' +
    '<button role="tab" data-tl="belum" aria-selected="' + !selesaiMode + '">Belum eksekusi <b>' + belum.length + '</b></button>' +
    '<button role="tab" data-tl="selesai" aria-selected="' + selesaiMode + '">Selesai <b>' + nSelesai + '</b></button></div>' +
    '<div class="alat"><input id="t-cari" type="text" placeholder="Cari…" value="' + esc(S.cari) + '" aria-label="Cari temuan">' +
    '<select id="t-py" aria-label="Saring penyulang"><option value="">Semua penyulang</option>' +
    Object.keys(py).sort().map(function (k) { return '<option value="' + esc(k) + '"' + (k === S.saringPy ? ' selected' : '') + '>' + esc(k) + ' (' + py[k] + ')</option>'; }).join('') +
    '</select></div>' +
    (selesaiMode && S.data.selesai === undefined ? '<div class="pesan pesan-info">Daftar temuan selesai butuh script MOTAHA versi terbaru di server. Hubungi admin.</div>' : '') +
    (tampil.length ? tampil.map(function (x, i) { return selesaiMode ? kartuSelesai(x, i) : kartuBelum(x, i); }).join('') :
      '<div class="kosong-daftar">' + (semua.length ? 'Tidak ada yang cocok.' : selesaiMode ? 'Belum ada temuan yang selesai.' : 'Tidak ada temuan yang menunggu eksekusi.') + '</div>') +
    (selesaiMode && nSelesai > selesai.length ? '<p class="catatan" style="text-align:center">Menampilkan ' + selesai.length + ' temuan selesai terbaru dari ' + nSelesai + '. Selengkapnya di dashboard MOTAHA.</p>' : '');
  Array.prototype.forEach.call(document.querySelectorAll('[data-tl]'), function (b) {
    b.onclick = function () { S.tlMode = b.getAttribute('data-tl'); S.saringPy = ''; gambar(); };
  });
  var tunda = null;
  $('#t-cari').oninput = function (e) {
    clearTimeout(tunda);
    tunda = setTimeout(function () { S.cari = e.target.value; gambar(); var c = $('#t-cari'); c.focus(); c.setSelectionRange(c.value.length, c.value.length); }, 250);
  };
  $('#t-py').onchange = function (e) { S.saringPy = e.target.value; gambar(); };
  Array.prototype.forEach.call(document.querySelectorAll('.kartu[data-i]'), function (b) {
    b.onclick = function () {
      var x = tampil[+b.getAttribute('data-i')];
      S.detail = x.ID; S.detailSelesai = selesaiMode; S.eks = { foto: null, tanggal: hariIni() }; S.pesan = null; gambar(); window.scrollTo(0, 0);
    };
  });
}

function kartuBelum(x, i) {
  var tunda = eksekusiTertunda(x.ID);
  return '<button class="kartu" data-i="' + i + '"><div class="kartu-atas"><span>' + esc(tglTampil(x['TANGGAL INSPEKSI'])) + '</span><span>' + esc(x.ID) + '</span></div>' +
    '<div class="kartu-judul">' + esc(x['PENYULANG']) + ' · ' + esc(x['SECTION/SEGMEN']) + '</div>' +
    (x['KETERANGAN'] ? '<div class="kartu-ket">' + esc(x['KETERANGAN']) + '</div>' : '') +
    '<div class="tags">' + (tunda ? '<span class="tag tag-tunggu">Eksekusi menunggu kirim</span>' : '<span class="tag tag-belum">Belum eksekusi</span>') +
    '<span class="tag">' + esc(x['JENIS TEMUAN']) + '</span>' +
    (x['JENIS TINDAKAN'] ? '<span class="tag">' + esc(x['JENIS TINDAKAN']) + '</span>' : '') +
    (x['STATUS IZIN'] ? '<span class="tag' + (/belum/i.test(x['STATUS IZIN']) ? ' tag-belum' : '') + '">' + esc(x['STATUS IZIN']) + '</span>' : '') +
    (/butuh padam/i.test(x['RENCANA TINDAK LANJUT']) ? '<span class="tag">Butuh padam</span>' : '') +
    (/^butuh material/i.test(x['KEBUTUHAN MATERIAL']) ? '<span class="tag">Butuh material</span>' : '') +
    (x._lokal ? '<span class="tag tag-tunggu">Belum terkirim</span>' : '') + '</div></button>';
}

function kartuSelesai(x, i) {
  return '<button class="kartu" data-i="' + i + '"><div class="kartu-atas"><span>Selesai ' + esc(tglTampil(x['TANGGAL EKSEKUSI'])) + '</span><span>' + esc(x.ID) + '</span></div>' +
    '<div class="kartu-judul">' + esc(x['PENYULANG']) + ' · ' + esc(x['SECTION/SEGMEN']) + '</div>' +
    (x['KETERANGAN'] ? '<div class="kartu-ket">' + esc(x['KETERANGAN']) + '</div>' : '') +
    '<div class="tags"><span class="tag tag-sudah">Sudah eksekusi</span><span class="tag">' + esc(x['JENIS TEMUAN']) + '</span>' +
    (x['PETUGAS EKSEKUSI'] ? '<span class="tag">' + esc(x['PETUGAS EKSEKUSI']) + '</span>' : '') + '</div></button>';
}

/** Kotak foto dari Drive (lewat server, hanya saat online); disimpan sementara di memori. */
function htmlFotoServer(id, label) {
  if (!id) return '';
  var ada = S.foto[id];
  return '<div class="medan"><span class="label">' + label + '</span>' +
    (ada && ada.data ? '<img class="foto-server" src="' + ada.data + '" alt="' + esc(label) + '">' :
      '<button class="tombol" type="button" data-foto="' + esc(id) + '"' + (ada && ada.memuat ? ' disabled' : '') + '>' +
      (ada && ada.memuat ? '<span class="putar"></span> Memuat foto…' : ada && ada.galat ? 'Coba lagi — ' + esc(ada.galat) : 'Lihat foto') + '</button>') + '</div>';
}

function pasangFotoServer() {
  Array.prototype.forEach.call(document.querySelectorAll('[data-foto]'), function (b) {
    b.onclick = async function () {
      var id = b.getAttribute('data-foto');
      if (!navigator.onLine) { toast('Foto hanya bisa dilihat saat ada sinyal.'); return; }
      S.foto[id] = { memuat: true }; gambar();
      try { var f = await api('fotoInspeksi', { fileId: id }); S.foto[id] = { data: 'data:' + f.mime + ';base64,' + f.data }; }
      catch (e) { S.foto[id] = { galat: e.message }; }
      gambar();
    };
  });
}

function gambarDetail(isi) {
  var sumber = S.detailSelesai ? (S.data.selesai || []) : daftarTemuan();
  var x = sumber.filter(function (t) { return t.ID === S.detail; })[0];
  if (!x) { S.detail = null; gambar(); return; }
  var tunda = !S.detailSelesai && eksekusiTertunda(x.ID), e = S.eks || (S.eks = { foto: null, tanggal: hariIni() });
  var baris = function (k, v) { return v ? '<dt>' + k + '</dt><dd>' + v + '</dd>' : ''; };
  isi.innerHTML = '<button class="kembali" id="d-kembali">‹ Kembali ke daftar</button>' + htmlPesan() +
    '<div class="panel"><div class="kartu-atas"><span>' + esc(x.ID) + '</span>' +
    (x._lokal ? '<span class="tag tag-tunggu">Belum terkirim</span>' : S.detailSelesai ? '<span class="tag tag-sudah">Sudah eksekusi</span>' : '<span class="tag tag-belum">Belum eksekusi</span>') + '</div>' +
    '<h1 style="margin:6px 0 12px">' + esc(x['PENYULANG']) + ' · ' + esc(x['SECTION/SEGMEN']) + '</h1><dl class="rinci">' +
    baris('Tanggal inspeksi', esc(tglTampil(x['TANGGAL INSPEKSI']))) + baris('Jenis temuan', esc(x['JENIS TEMUAN'])) +
    baris(x['JENIS TEMUAN'] === 'ROW' ? 'Pemangkasan / penebangan' : 'Perbaikan / penggantian', esc(x['JENIS TINDAKAN'] || '')) + baris('Izin pemilik', esc(x['STATUS IZIN'] || '')) +
    baris('Rencana', esc(x['RENCANA TINDAK LANJUT'])) + baris('Material', esc(x['KEBUTUHAN MATERIAL'])) +
    baris('Petugas inspeksi', esc(x['PETUGAS INSPEKSI'])) + baris('Keterangan', esc(x['KETERANGAN'])) +
    baris('Koordinat', x['KOORDINAT'] ? esc(x['KOORDINAT']) + ' · <a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(x['KOORDINAT']) + '">Petunjuk arah ↗</a>' : '') +
    (S.detailSelesai ? baris('Tanggal eksekusi', esc(tglTampil(x['TANGGAL EKSEKUSI']))) + baris('Petugas eksekusi', esc(x['PETUGAS EKSEKUSI'])) : '') +
    '</dl>' + (x._lokal ? '' : htmlFotoServer(x._fotoTemuan, 'Foto temuan') + (S.detailSelesai ? htmlFotoServer(x._fotoEksekusi, 'Foto setelah eksekusi') : '')) + '</div>' +
    (S.detailSelesai ? '' : tunda ? '<div class="pesan pesan-info">Eksekusi oleh <b>' + esc(tunda.muatan.petugasEksekusi) + '</b> (' + esc(tglTampil(tunda.muatan.tanggalEksekusi)) + ') sudah tersimpan di HP dan menunggu dikirim.</div>' :
      '<form id="f-eks" class="panel" novalidate><h1 style="font-size:17px">Tandai sudah eksekusi</h1><p class="sub">Tersimpan di HP dulu, lalu terkirim saat ada sinyal.</p>' +
      htmlFoto('e-foto', 'Foto setelah eksekusi', true, e.foto) + htmlPetugasEksekusi('e-pe') +
      '<div class="medan"><label for="e-tgl">Tanggal eksekusi <span class="wajib">*</span></label><input id="e-tgl" type="date" min="' + esc(x['TANGGAL INSPEKSI']) + '" max="' + hariIni() + '" value="' + esc(e.tanggal) + '"></div>' +
      '<button class="tombol-utama" type="submit">Simpan eksekusi</button></form>');
  $('#d-kembali').onclick = function () { S.detail = null; S.pesan = null; gambar(); };
  pasangFotoServer();
  if (S.detailSelesai || tunda) return;
  var ambil = function () { e.tanggal = $('#e-tgl').value; };
  pasangFoto('e-foto', function (foto) { ambil(); e.foto = foto; gambar(); });
  $('#f-eks').onsubmit = async function (ev) {
    ev.preventDefault(); ambil();
    var petugas = namaLogin();
    var salah = !e.foto ? 'Foto setelah eksekusi wajib dilampirkan.' : !petugas ? 'Nama akun tidak terbaca — keluar lalu masuk lagi.' :
      !e.tanggal ? 'Tanggal eksekusi wajib diisi.' : e.tanggal < x['TANGGAL INSPEKSI'] ? 'Tanggal eksekusi tidak boleh sebelum tanggal inspeksi.' :
      e.tanggal > hariIni() ? 'Tanggal eksekusi tidak boleh di masa depan.' : '';
    if (salah) { S.pesan = { jenis: 'galat', teks: salah }; gambar(); window.scrollTo(0, 0); return; }
    var item = {
      idAntre: 'EKS-' + x.ID, aksi: 'eksekusiInspeksi', dibuat: new Date().toISOString(), status: 'menunggu', pesan: '', percobaan: 0,
      ringkasan: { judul: 'Eksekusi ' + x['PENYULANG'] + ' · ' + x['SECTION/SEGMEN'], sub: x.ID + ' · ' + petugas, tanggal: e.tanggal },
      muatan: { id: x.ID, fotoEksekusi: { mime: e.foto.mime, data: e.foto.data }, petugasEksekusi: petugas, tanggalEksekusi: e.tanggal }
    };
    try { await DB.simpan(item); } catch (err) { S.pesan = { jenis: 'galat', teks: 'Gagal menyimpan di HP: ' + err.message }; gambar(); return; }
    await muatAntrean();
    S.detail = null; S.eks = null;
    S.pesan = { jenis: 'ok', teks: navigator.onLine ? 'Eksekusi tersimpan dan sedang dikirim.' : 'Eksekusi tersimpan di HP. Akan dikirim otomatis saat ada sinyal.' };
    gambar(); window.scrollTo(0, 0); kirimAntrean();
  };
}

/* ---------- ROW: WO (rencana) → Mulai · Istirahat · Mulai lagi · Selesai, temuan & realisasi ----------
 * Alur: pilih WO hari ini → Mulai (konfirmasi kehadiran; yang tidak hadir wajib diberi alasan) → temuan inspeksi
 * ROW di penyulang & section WO muncul → input realisasi (dari temuan atau di luar temuan) → Istirahat / Mulai lagi
 * → Selesai (jumlah gawang). Satu regu hanya boleh punya satu WO berjalan; WO lain terkunci sampai Selesai.
 */
var LABEL_ABSEN = { MULAI: 'Mulai', ISTIRAHAT: 'Istirahat', LANJUT: 'Mulai lagi', SELESAI: 'Selesai' };
var LABEL_STATUS_WO = { belum: 'Belum mulai', berjalan: 'Sedang dikerjakan', istirahat: 'Istirahat', selesai: 'Selesai' };

function waktuLokal(d) {
  d = d || new Date();
  var dua = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + dua(d.getMonth() + 1) + '-' + dua(d.getDate()) + ' ' + dua(d.getHours()) + ':' + dua(d.getMinutes()) + ':' + dua(d.getSeconds());
}
function daftarRegu() { return ((S.dataRow && S.dataRow.regu) || []).filter(function (r) { return r.aktif !== false; }); }
function dataRegu(nama) {
  var n = String(nama || '').toUpperCase().trim();
  return daftarRegu().filter(function (r) { return String(r.nama).toUpperCase().trim() === n; })[0] || null;
}
function meterGawang() { return (S.dataRow && S.dataRow.pilihan && S.dataRow.pilihan.meterPerGawang) || 50; }
function alasanTidakHadir() { return (S.dataRow && S.dataRow.pilihan && S.dataRow.pilihan.alasanTidakHadir) || ['Sakit', 'Izin', 'Tidak ada informasi']; }
function angkaId(n, d) { return Number(n).toLocaleString('id-ID', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
function apakahTebang(jenis) { return ((S.dataRow && S.dataRow.pilihan.pengukuran) || []).indexOf(jenis) !== -1; }
function jamDari(w) { return String(w || '').slice(11, 16); }

function drafRowBaru(idRencana, mode, idTemuan) {
  return { kunci: 'D' + Date.now().toString(36) + hex(2), idRencana: idRencana || '', mode: mode || '', idTemuan: idTemuan ? [idTemuan] : [], jenis: '',
    koordinat: '', keterangan: '', fotoSebelum: null, fotoSesudah: null, fotoPengukuran: null, dibuat: waktuLokal() };
}
/*
 * Draf realisasi ROW: beberapa draf boleh berjalan bersamaan (satu per temuan, dan beberapa "di luar temuan"),
 * jadi petugas bisa mulai temuan berikutnya tanpa menyelesaikan / menyimpan temuan pertama. Semua draf disimpan
 * di HP (IndexedDB 'drafRows'); S.drafRow = draf yang sedang dibuka di form.
 */
function drafBerisi(f) { return !!(f && (f.jenis || f.fotoSebelum || f.fotoSesudah || f.fotoPengukuran || f.keterangan)); }
function drafWo(idRencana) { return S.drafRows.filter(function (f) { return f.idRencana === idRencana; }); }
function drafTemuan(idRencana, idTemuan) { return S.drafRows.filter(function (f) { return f.idRencana === idRencana && f.mode === 'temuan' && f.idTemuan[0] === idTemuan; })[0] || null; }
function simpanDrafRow() {
  if (S.drafRow && S.drafRow.idRencana && S.drafRows.indexOf(S.drafRow) === -1) S.drafRows.push(S.drafRow);
  DB.taruh('drafRows', S.drafRows).catch(function () {});
}
function buangDrafRow(f) {
  S.drafRows = S.drafRows.filter(function (x) { return x !== f && x.kunci !== f.kunci; });
  if (S.drafRow === f) S.drafRow = drafRowBaru();
  DB.taruh('drafRows', S.drafRows).catch(function () {});
}
/** Keluar dari form: draf kosong (belum ada isian / foto) tidak disimpan. */
function tutupFormRow() {
  if (S.drafRow && !drafBerisi(S.drafRow)) buangDrafRow(S.drafRow); else simpanDrafRow();
  S.formRow = false;
}

function cariWo(id) { return ((S.dataRow && S.dataRow.rencana) || []).filter(function (r) { return r.ID === id; })[0] || null; }
function woHariIni() {
  var t = hariIni();
  return ((S.dataRow && S.dataRow.rencana) || []).filter(function (r) { return r.TANGGAL === t; })
    .sort(function (a, b) { return (a.REGU + a.PENYULANG + a['SECTION/SEGMEN']) < (b.REGU + b.PENYULANG + b['SECTION/SEGMEN']) ? -1 : 1; });
}
function aktif(x) { return x.status !== 'ditolak'; }

/** Semua catatan Mulai/Istirahat/Mulai lagi/Selesai: dari server + antrean HP (yang ditolak server tidak ikut). */
function absenSemua() {
  return ((S.dataRow && S.dataRow.absen) || []).filter(function (a) { return a['ID RENCANA']; }).map(function (a) {
    return { id: String(a.ID).toUpperCase(), idRencana: a['ID RENCANA'], jenis: a.JENIS, waktu: a.WAKTU, regu: a.REGU, gawang: a.GAWANG, hadir: a.HADIR, tidakHadir: a['TIDAK HADIR'],
      koordinat: a.KOORDINAT, foto: a.foto || '' };
  }).concat(S.antrean.filter(function (x) { return x.aksi === 'absenRow' && aktif(x) && x.muatan.idRencana; }).map(function (x) {
    var m = x.muatan;
    return { id: String(m.idKlien).toUpperCase(), idRencana: m.idRencana, jenis: m.jenis, waktu: m.waktu, regu: m.regu, gawang: m.gawang, antre: true, koordinat: m.koordinat,
      hadir: (m.hadir || []).join(', '), tidakHadir: (m.tidakHadir || []).map(function (t) { return t.nama + ' (' + t.alasan + ')'; }).join(', ') };
  }));
}

/** Status WO: {status, catatan:[urut waktu], mulai, selesai, gawang}. */
function statusWo(id, semua) {
  var catatan = (semua || absenSemua()).filter(function (a) { return a.idRencana === id; });
  var ada = {}; catatan = catatan.filter(function (a) { if (ada[a.id]) return false; ada[a.id] = 1; return true; });
  catatan.sort(function (a, b) { return String(a.waktu) < String(b.waktu) ? -1 : String(a.waktu) > String(b.waktu) ? 1 : 0; });
  var st = 'belum', hasil = { mulai: null, selesai: null, gawang: '' };
  catatan.forEach(function (a) {
    if (st === 'selesai') return;
    if (a.jenis === 'MULAI' && !hasil.mulai) hasil.mulai = a;
    st = a.jenis === 'MULAI' || a.jenis === 'LANJUT' ? 'berjalan' : a.jenis === 'ISTIRAHAT' ? 'istirahat' : a.jenis === 'SELESAI' ? 'selesai' : st;
    if (a.jenis === 'SELESAI') { hasil.selesai = a; hasil.gawang = a.gawang; }
  });
  hasil.status = st; hasil.catatan = catatan;
  return hasil;
}

/** WO lain milik regu yang sama (hari ini) yang sedang berjalan / istirahat — mengunci WO lain. */
function woBerjalanRegu(regu, kecuali) {
  var semua = absenSemua(), n = String(regu || '').toUpperCase().trim();
  return woHariIni().filter(function (r) {
    if (r.ID === kecuali || String(r.REGU).toUpperCase().trim() !== n) return false;
    var s = statusWo(r.ID, semua).status; return s === 'berjalan' || s === 'istirahat';
  })[0] || null;
}

/** Realisasi satu WO: dari server + antrean (yang ditolak tidak ikut), berurut waktu. */
function realisasiWo(id) {
  var ada = {};
  var antre = S.antrean.filter(function (x) { return x.aksi === 'simpanRealisasiRow' && aktif(x) && x.muatan.idRencana === id; }).map(function (x) {
    var m = x.muatan; ada[String(m.idKlien).toUpperCase()] = 1;
    return { id: m.idKlien, jenis: m.jenis, waktu: m.waktu, koordinat: m.koordinat, keterangan: m.keterangan, idTemuan: (m.idTemuan || []).join(', '), antre: true };
  });
  var server = ((S.dataRow && S.dataRow.realisasi) || []).filter(function (x) { return x['ID RENCANA'] === id && !ada[String(x.ID).toUpperCase()]; }).map(function (x) {
    return { id: x.ID, jenis: x['JENIS PEKERJAAN'], waktu: x.WAKTU, koordinat: x.KOORDINAT, keterangan: x.KETERANGAN, idTemuan: x['ID TEMUAN'],
      fotoSebelum: x.fotoSebelum, fotoSesudah: x.fotoSesudah, fotoUkur: x.fotoUkur, petugas: x.PETUGAS };
  });
  return server.concat(antre).sort(function (a, b) { return String(a.waktu) < String(b.waktu) ? -1 : 1; });
}

/* ----- Kategori ROW: Pemangkasan / Penebangan (JENIS TINDAKAN temuan, JENIS PEKERJAAN realisasi) ----- */
var KAT_ROW = [{ k: 'Pemangkasan', warna: '#12804A', ikon: '✂️' }, { k: 'Penebangan', warna: '#C2410C', ikon: '🪓' }];
function katRow(teks) { var t = String(teks || '').toUpperCase(); return t.indexOf('EBANG') !== -1 ? 'Penebangan' : t.indexOf('ANGKAS') !== -1 ? 'Pemangkasan' : ''; }
function infoKat(k) { return KAT_ROW.filter(function (x) { return x.k === k; })[0] || { k: 'Tanpa kategori', warna: '#667085', ikon: '•' }; }
function tagKat(k) { var i = infoKat(k); return k ? '<span class="tag tag-kat" style="color:' + i.warna + ';border-color:' + i.warna + '">' + i.ikon + ' ' + esc(k) + '</span>' : ''; }
function hitungKat(daftar, ambil) {
  var h = { Pemangkasan: 0, Penebangan: 0 };
  daftar.forEach(function (x) { var k = katRow(ambil(x)); if (h[k] !== undefined) h[k]++; });
  return h;
}
/** Kategori WO dari JENIS PEKERJAAN: 'Pemangkasan' / 'Penebangan', atau '' bila keduanya (gabungan). */
function katWo(wo) {
  var t = String((wo || {})['JENIS PEKERJAAN'] || '').toUpperCase(), tebang = t.indexOf('EBANG') !== -1, pangkas = t.indexOf('ANGKAS') !== -1;
  return tebang && !pangkas ? 'Penebangan' : pangkas && !tebang ? 'Pemangkasan' : '';
}
/** Temuan ROW terbuka untuk WO: penyulang & section WO, dan bila WO satu kategori hanya temuan berkategori sama. */
function temuanWo(wo) {
  var k = katWo(wo), semua = temuanRowTerbuka(wo.PENYULANG, wo['SECTION/SEGMEN']);
  return k ? semua.filter(function (t) { return katRow(t['JENIS TINDAKAN']) === k; }) : semua;
}
/** Temuan di lokasi WO yang tidak ikut karena kategorinya lain / kosong (untuk catatan). */
function temuanLuarKatWo(wo) {
  var k = katWo(wo); if (!k) return { lain: 0, kosong: 0 };
  var h = { lain: 0, kosong: 0 };
  temuanRowTerbuka(wo.PENYULANG, wo['SECTION/SEGMEN']).forEach(function (t) { var x = katRow(t['JENIS TINDAKAN']); if (!x) h.kosong++; else if (x !== k) h.lain++; });
  return h;
}
function htmlHitungKat(h) {
  return KAT_ROW.filter(function (x) { return h[x.k]; }).map(function (x) {
    return '<span class="tag tag-kat" style="color:' + x.warna + ';border-color:' + x.warna + '">' + x.ikon + ' ' + h[x.k] + ' ' + x.k.toLowerCase() + '</span>';
  }).join('');
}

/**
 * Temuan inspeksi berjenis ROW yang belum dieksekusi pada penyulang (& section bila diisi) — dari data HP.
 * Temuan yang eksekusinya / realisasi penutupnya masih di antrean tidak ikut.
 */
function temuanRowTerbuka(penyulang, section) {
  if (!S.data || !penyulang) return [];
  var baku = function (t) { return String(t || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); };
  var diantre = {};
  S.antrean.forEach(function (x) {
    if (!aktif(x)) return;
    if (x.aksi === 'eksekusiInspeksi') diantre[x.muatan.id] = 1;
    if (x.aksi === 'simpanRealisasiRow') (x.muatan.idTemuan || []).forEach(function (id) { diantre[id] = 1; });
  });
  return daftarTemuan().filter(function (t) {
    return !t._lokal && !diantre[t.ID] && baku(t['JENIS TEMUAN']) === 'ROW' && baku(t['PENYULANG']) === baku(penyulang) &&
      (!section || baku(t['SECTION/SEGMEN']) === baku(section));
  });
}
function cariTemuan(id) { return daftarTemuan().filter(function (t) { return t.ID === id; })[0] || null; }

function teksTarget(r) {
  var tk = r['TARGET PEMANGKASAN (KMS)'], tb = r['TARGET PENEBANGAN (BTG)'];
  return [tk ? 'Pangkas ' + angkaId(tk, 2) + ' kms' : '', tb ? 'Tebang ' + tb + ' btg' : ''].filter(Boolean).join(' · ') || r['JENIS PEKERJAAN'] || '';
}
function tagStatusWo(st) {
  var kelas = { belum: 'tag-belum', berjalan: 'tag-jalan', istirahat: 'tag-tunggu', selesai: 'tag-sudah' }[st];
  return '<span class="tag ' + kelas + '">' + LABEL_STATUS_WO[st] + '</span>';
}
function htmlLini(catatan) {
  if (!catatan.length) return '';
  return '<div class="lini-wo">' + catatan.map(function (a) {
    return '<span class="lini-' + a.jenis.toLowerCase() + '"><small>' + LABEL_ABSEN[a.jenis] + '</small><b>' + jamDari(a.waktu) + '</b>' + (a.antre ? '<em>antre</em>' : '') + '</span>';
  }).join('') + '</div>';
}

/** Ringkasan realisasi satu WO (form Selesai, WO selesai, menu Realisasi). gawang: angka atau '' (belum diisi). */
function htmlRingkasWo(wo, gawang, judul) {
  var rr = realisasiWo(wo.ID), nTebang = rr.filter(function (x) { return apakahTebang(x.jenis); }).length, nPangkas = rr.length - nTebang;
  var nTemuan = rr.reduce(function (a, x) { return a + (x.idTemuan ? String(x.idTemuan).split(',').filter(function (s) { return s.trim(); }).length : 0); }, 0);
  var tKms = +wo['TARGET PEMANGKASAN (KMS)'] || 0, tBtg = +wo['TARGET PENEBANGAN (BTG)'] || 0;
  var adaG = gawang !== '' && gawang !== null && gawang !== undefined && isFinite(+gawang), kms = adaG ? +gawang * meterGawang() / 1000 : null;
  var persen = function (n, t) { return t ? ' (' + Math.round(n / t * 100) + '%)' : ''; };
  return '<div class="ringkas-realisasi"><b>' + esc(judul) + '</b><div class="rr-angka">' +
    '<div><small>Pemangkasan</small><b>' + (kms === null ? '—' : angkaId(kms, 2) + ' kms') + '</b><small>' + (kms === null ? 'isi jumlah gawang' : angkaId(+gawang) + ' gawang') +
    (tKms ? ' · target ' + angkaId(tKms, 2) + ' kms' + (kms === null ? '' : persen(kms, tKms)) : '') + '</small></div>' +
    '<div><small>Penebangan</small><b>' + nTebang + ' btg</b><small>' + (tBtg ? 'target ' + tBtg + ' btg' + persen(nTebang, tBtg) : 'tanpa target') + '</small></div>' +
    '<div><small>Titik pangkas</small><b>' + nPangkas + '</b><small>' + nTemuan + ' temuan ditutup</small></div></div>' +
    (rr.some(function (x) { return x.antre; }) ? '<p class="catatan">Sebagian realisasi masih di antrean HP — ikut dihitung.</p>' : '') + '</div>';
}

function htmlTitikRealisasi(rr, foto) {
  if (!rr.length) return '<div class="kosong-daftar">Belum ada realisasi.</div>';
  return rr.map(function (x, i) {
    return '<div class="kartu titik-row"><div class="kartu-judul">' + (i + 1) + '. ' + esc(x.jenis) + ' · ' + esc(jamDari(x.waktu)) + '</div>' +
      (x.idTemuan ? '<div class="kartu-ket">✅ Menutup temuan ' + esc(x.idTemuan) + '</div>' : '<div class="kartu-ket">Di luar temuan inspeksi</div>') +
      (x.koordinat ? '<div class="kartu-ket">📍 ' + esc(x.koordinat) + '</div>' : '') + (x.keterangan ? '<div class="kartu-ket">' + esc(x.keterangan) + '</div>' : '') +
      (x.antre ? '<div class="tags"><span class="tag tag-tunggu">Belum terkirim</span></div>' :
        foto ? '<div class="foto-titik">' + htmlFotoServer(x.fotoSebelum, 'Sebelum') + htmlFotoServer(x.fotoSesudah, 'Sesudah') + (x.fotoUkur ? htmlFotoServer(x.fotoUkur, 'Pengukuran batang') : '') + '</div>' : '') +
      '</div>';
  }).join('');
}

/* ----- Tampilan menu ROW ----- */
function gambarRowHp(isi) {
  var d = S.dataRow;
  if (!d) {
    isi.innerHTML = '<h1>ROW</h1>' + htmlPesan() + '<div class="panel"><p>' + (S.pesanRow ? esc(S.pesanRow) : navigator.onLine ? '<span class="putar"></span> Mengambil rencana ROW…' :
      'Data ROW belum ada di HP ini. Sambungkan ke internet sekali.') + '</p></div>';
    return;
  }
  if (!d.pilihan || !d.pilihan.alasanTidakHadir) {
    isi.innerHTML = '<h1>ROW</h1><div class="panel"><p class="pesan pesan-galat">Script MOTAHA di server belum diperbarui ke versi ' + VERSI_SERVER_MIN +
      '. Hubungi admin, lalu buka menu akun → Perbarui data.</p></div>';
    return;
  }
  var wo = S.wo ? cariWo(S.wo) : null;
  if (S.wo && !wo) { S.wo = null; tulisLokal(KUNCI.wo, null); }
  if (wo && S.formRow) gambarFormRealisasi(isi, wo);
  else if (wo) gambarDetailWo(isi, wo);
  else gambarDaftarWo(isi);
  pasangFotoServer();
}

function gambarDaftarWo(isi) {
  var daftar = woHariIni(), semua = absenSemua();
  isi.innerHTML = '<h1>ROW · ' + esc(tglTampil(hariIni())) + '</h1>' +
    '<p class="sub">Pilih WO (rencana kerja hari ini) yang akan dikerjakan.</p>' + htmlPesan() +
    '<h2 class="judul-bagian">Rencana hari ini (' + daftar.length + ' WO)</h2>' +
    (daftar.length ? daftar.map(function (r) {
      var s = statusWo(r.ID, semua), tW = temuanWo(r), nT = tW.length, rg = dataRegu(r.REGU), kW = katWo(r);
      var kunci = s.status === 'belum' ? woBerjalanRegu(r.REGU, r.ID) : null;
      return '<button type="button" class="kartu kartu-rencana kartu-wo st-' + s.status + '" data-wo="' + esc(r.ID) + '">' +
        '<div class="kartu-judul">' + esc(r.PENYULANG + ' · ' + r['SECTION/SEGMEN']) + '</div>' +
        '<div class="kartu-ket">' + esc(teksTarget(r)) + '</div>' +
        '<div class="kartu-ket">' + esc(r.REGU + (rg ? ' · ' + rg.vendor : '')) + '</div>' +
        '<div class="tags">' + (kW ? tagKat(kW) : '<span class="tag">✂️🪓 Pemangkasan &amp; penebangan</span>') + tagStatusWo(s.status) +
        (nT && s.status !== 'selesai' ? '<span class="tag tag-belum">' + nT + ' temuan ' + (kW ? kW.toLowerCase() : 'ROW') + '</span>' +
          (kW ? '' : htmlHitungKat(hitungKat(tW, function (t) { return t['JENIS TINDAKAN']; }))) : '') +
        (kunci ? '<span class="tag">🔒 Tunggu WO ' + esc(kunci['SECTION/SEGMEN']) + ' selesai</span>' : '') + '</div></button>';
    }).join('') : '<div class="kosong-daftar">Belum ada WO yang dijadwalkan hari ini. Admin membuatnya di dashboard (Monitoring ROW → + Rencana ROW).</div>');
  Array.prototype.forEach.call(document.querySelectorAll('[data-wo]'), function (b) {
    b.onclick = function () { S.wo = b.getAttribute('data-wo'); tulisLokal(KUNCI.wo, S.wo); S.absenForm = null; S.formRow = false; S.pesan = null; gambar(); window.scrollTo(0, 0); };
  });
}

function gambarDetailWo(isi, wo) {
  var s = statusWo(wo.ID), rg = dataRegu(wo.REGU), rr = realisasiWo(wo.ID), f = S.drafRow;
  var kunci = s.status === 'belum' ? woBerjalanRegu(wo.REGU, wo.ID) : null, hariLain = wo.TANGGAL !== hariIni();
  var temuanSemua = temuanWo(wo), jalan = s.status === 'berjalan', kW = katWo(wo), luar = temuanLuarKatWo(wo);
  var hKat = hitungKat(temuanSemua, function (t) { return t['JENIS TINDAKAN']; }), sKat = !kW && S.saringKatRow && hKat[S.saringKatRow] ? S.saringKatRow : '';
  var temuan = temuanSemua.filter(function (t) { return !sKat || katRow(t['JENIS TINDAKAN']) === sKat; });
  var tombol = '';
  if (!S.absenForm && !hariLain) {
    if (s.status === 'belum') tombol = '<button class="tombol-utama" type="button" id="w-mulai"' + (kunci || !rg ? ' disabled' : '') + '>Mulai</button>';
    else if (s.status === 'berjalan') tombol = '<button class="tombol-utama tombol-istirahat" type="button" id="w-istirahat">Istirahat</button><button class="tombol" type="button" id="w-selesai">Selesai</button>';
    else if (s.status === 'istirahat') tombol = '<button class="tombol-utama" type="button" id="w-lanjut">Mulai lagi</button><button class="tombol" type="button" id="w-selesai">Selesai</button>';
  }
  var drafIni = drafWo(wo.ID).filter(drafBerisi);
  isi.innerHTML = '<button class="tombol-kembali" type="button" id="w-kembali">‹ Semua WO</button>' +
    '<h1>' + esc(wo.PENYULANG + ' · ' + wo['SECTION/SEGMEN']) + '</h1>' + htmlPesan() +
    '<div class="panel"><div class="tags">' + (kW ? tagKat(kW) : '<span class="tag">✂️🪓 Pemangkasan &amp; penebangan</span>') + tagStatusWo(s.status) + '</div>' +
    '<dl class="rinci"><dt>Target</dt><dd>' + esc(teksTarget(wo)) + '</dd><dt>Regu</dt><dd>' + esc(wo.REGU + (rg ? ' · ' + rg.vendor : '')) + '</dd>' +
    (rg ? '<dt>Koordinator</dt><dd>' + esc(rg.koordinator) + ' · ' + rg.anggota.length + ' anggota</dd>' : '') +
    (wo.KETERANGAN ? '<dt>Keterangan</dt><dd>' + esc(wo.KETERANGAN) + '</dd>' : '') + '</dl>' +
    htmlLini(s.catatan) +
    (s.mulai && s.mulai.hadir ? '<p class="catatan">Hadir: ' + esc(s.mulai.hadir) + (s.mulai.tidakHadir ? ' · Tidak hadir: ' + esc(s.mulai.tidakHadir) : '') + '</p>' : '') +
    (S.absenForm ? htmlFormAbsen(wo) : '') +
    (tombol ? '<div class="absen-tombol">' + tombol + '</div>' : '') +
    (kunci ? '<p class="pesan pesan-info">🔒 ' + esc(wo.REGU) + ' masih mengerjakan WO ' + esc(kunci.PENYULANG + ' · ' + kunci['SECTION/SEGMEN']) + '. Tekan Selesai pada WO itu dulu.</p>' : '') +
    (!rg && s.status === 'belum' ? '<p class="pesan pesan-galat">Regu "' + esc(wo.REGU) + '" tidak ada di daftar regu aktif. Hubungi admin.</p>' : '') +
    (hariLain ? '<p class="catatan">WO ini dijadwalkan ' + esc(tglTampil(wo.TANGGAL)) + '.</p>' : '') +
    (s.status === 'istirahat' && !S.absenForm ? '<p class="pesan pesan-info">Regu sedang istirahat. Tekan <b>Mulai lagi</b> untuk melanjutkan, atau <b>Selesai</b> bila pekerjaan sudah selesai.</p>' : '') +
    (s.status === 'selesai' ? htmlRingkasWo(wo, s.gawang, 'Realisasi WO') + '<p class="catatan">WO selesai. Rinciannya ada di menu <b>Realisasi</b>.</p>' : '') +
    (s.status === 'belum' && !S.absenForm ? '<p class="catatan">Tekan Mulai untuk konfirmasi kehadiran pelaksana. Jam &amp; GPS dicatat otomatis.</p>' : '') + '</div>' +
    (s.status === 'berjalan' || s.status === 'istirahat' ?
      '<h2 class="judul-bagian">Temuan ' + (kW ? kW.toLowerCase() : 'inspeksi ROW') + ' (' + temuanSemua.length + ')</h2>' +
      (kW && (luar.lain || luar.kosong) ? '<p class="catatan">WO ini khusus ' + esc(kW.toLowerCase()) + '. Tidak ditampilkan: ' +
        [luar.lain ? luar.lain + ' temuan ' + (kW === 'Penebangan' ? 'pemangkasan' : 'penebangan') : '', luar.kosong ? luar.kosong + ' temuan tanpa kategori' : ''].filter(Boolean).join(' dan ') + '.</p>' : '') +
      (temuanSemua.length && !kW ? '<div class="saring-kat" role="group" aria-label="Saring kategori temuan">' +
        [['', 'Semua (' + temuanSemua.length + ')']].concat(KAT_ROW.map(function (x) { return [x.k, x.ikon + ' ' + (x.k === 'Penebangan' ? 'Tebang' : 'Pangkas') + ' (' + hKat[x.k] + ')']; })).map(function (o) {
          return '<button type="button" data-kat-row="' + esc(o[0]) + '" aria-pressed="' + (o[0] === sKat) + '"' + (o[0] === sKat ? ' class="aktif"' : '') + '>' + esc(o[1]) + '</button>';
        }).join('') + '</div>' : '') +
      (temuan.length ? temuan.map(function (t) {
        return '<div class="kartu kartu-temuan-row" style="border-left:4px solid ' + infoKat(katRow(t['JENIS TINDAKAN'])).warna + '"><div class="kartu-judul">' + esc(tglTampil(t['TANGGAL INSPEKSI'])) + ' · ' + esc(t.ID) + '</div>' +
          '<div class="tags">' + tagKat(katRow(t['JENIS TINDAKAN'])) + '</div>' +
          (t['KETERANGAN'] ? '<div class="kartu-ket">' + esc(t['KETERANGAN']) + '</div>' : '') +
          '<div class="kartu-ket">' + esc([t['JENIS TINDAKAN'], t['STATUS IZIN'], t['RENCANA TINDAK LANJUT']].filter(Boolean).join(' · ')) + (t['KOORDINAT'] ? ' · ' + esc(t['KOORDINAT']) : '') + '</div>' +
          htmlFotoServer(t._fotoTemuan, 'Foto temuan') +
          (function () {
            var df = drafTemuan(wo.ID, t.ID), ada = drafBerisi(df);
            return (ada ? '<div class="tags"><span class="tag tag-draf">✎ Draf tersimpan di HP</span></div>' : '') +
              (jalan ? '<button class="tombol tombol-kecil" type="button" data-real-temuan="' + esc(t.ID) + '">' + (ada ? 'Lanjutkan realisasi temuan ini' : 'Input realisasi temuan ini') + '</button>' : '');
          })() + '</div>';
      }).join('') : '<div class="kosong-daftar">' + (sKat ? 'Tidak ada temuan ' + esc(sKat.toLowerCase()) + ' yang belum dieksekusi.' : 'Tidak ada temuan inspeksi ROW yang belum dieksekusi di ' + esc(wo.PENYULANG + ' · ' + wo['SECTION/SEGMEN']) + '.') + '</div>') +
      (jalan ? '<button class="tombol tombol-lebar" type="button" id="w-luar">+ Realisasi di luar temuan inspeksi</button>' : '') +
      (drafIni.length ? '<h2 class="judul-bagian">Draf realisasi belum disimpan (' + drafIni.length + ')</h2>' +
        '<p class="catatan">Beberapa temuan boleh dikerjakan bersamaan — draf tersimpan di HP sampai ditekan <b>Simpan realisasi</b>.</p>' +
        drafIni.map(function (df) {
          var nFoto = [df.fotoSebelum, df.fotoSesudah, df.fotoPengukuran].filter(Boolean).length;
          return '<div class="kartu kartu-draf"><div class="kartu-judul">' + esc(df.mode === 'temuan' ? 'Temuan ' + (df.idTemuan[0] || '') : 'Di luar temuan inspeksi') + '</div>' +
            '<div class="kartu-ket">' + esc((df.jenis || 'jenis belum dipilih') + ' · ' + nFoto + ' foto' + (df.dibuat ? ' · dibuat ' + jamDari(df.dibuat) : '')) + '</div>' +
            '<div class="absen-tombol">' + (jalan ? '<button class="tombol tombol-kecil" type="button" data-draf="' + esc(df.kunci) + '">Lanjutkan</button>' : '') +
            '<button class="tombol tombol-kecil" type="button" data-draf-hapus="' + esc(df.kunci) + '">Hapus draf</button></div></div>';
        }).join('') : '')
      : '') +
    (s.status !== 'belum' ? '<h2 class="judul-bagian">Realisasi WO ini (' + rr.length + ')</h2>' + htmlTitikRealisasi(rr, false) : '');
  pasangDetailWo(wo);
}

/** Form Mulai (konfirmasi kehadiran + alasan) atau Selesai (jumlah gawang + ringkasan). */
function htmlFormAbsen(wo) {
  var a = S.absenForm, r = dataRegu(wo.REGU);
  if (a.jenis === 'MULAI') {
    var orang = r ? [r.koordinator].concat(r.anggota) : [];
    return '<div class="form-absen" id="f-absen"><b>Konfirmasi kehadiran pelaksana</b><p class="catatan">Centang yang hadir. Yang tidak hadir wajib diberi alasan.</p>' +
      orang.map(function (n, i) {
        var v = a.hadir[n], hadir = v === 'hadir';
        return '<div class="baris-hadir"><label class="cek-hadir"><input type="checkbox" data-hadir="' + esc(n) + '"' + (hadir ? ' checked' : '') + '><span>' + esc(n) + (i === 0 ? ' <small>(koordinator)</small>' : '') + '</span></label>' +
          (hadir ? '' : '<div class="alasan" role="radiogroup" aria-label="Alasan ' + esc(n) + ' tidak hadir">' + alasanTidakHadir().map(function (al) {
            return '<button type="button" class="pil' + (v === al ? ' aktif' : '') + '" data-alasan="' + esc(n) + '" data-nilai="' + esc(al) + '">' + esc(al) + '</button>';
          }).join('') + '</div>') + '</div>';
      }).join('') +
      htmlFoto('a-foto', 'Foto titik start', true, a.foto) +
      '<label class="cek-hadir konfirmasi"><input type="checkbox" id="a-yakin"' + (a.yakin ? ' checked' : '') + '><span>Saya mengonfirmasi data kehadiran di atas benar.</span></label>' +
      '<div class="absen-tombol"><button class="tombol-utama" type="button" id="a-simpan">Mulai</button><button class="tombol" type="button" id="a-batal">Batal</button></div></div>';
  }
  var g = a.gawang === '' || a.gawang === undefined ? '' : a.gawang;
  return '<div class="form-absen" id="f-absen"><b>Selesai kerja</b>' + htmlRingkasWo(wo, g, 'Realisasi WO ini (sesuai input)') +
    '<div class="medan"><label for="a-gawang">Jumlah gawang dipangkas <span class="wajib">*</span></label>' +
    '<input id="a-gawang" type="number" min="0" step="1" inputmode="numeric" value="' + esc(g) + '" placeholder="0">' +
    '<p class="catatan" id="a-kms">' + meterGawang() + ' m per gawang · isi 0 bila tidak ada pemangkasan</p></div>' +
    htmlFoto('a-foto', 'Foto titik selesai', true, a.foto) +
    '<div class="absen-tombol"><button class="tombol-utama" type="button" id="a-simpan">Selesai</button><button class="tombol" type="button" id="a-batal">Batal</button></div></div>';
}

async function catatAbsen(wo, jenis, tambahan) {
  if (jenis === 'MULAI') {
    var kunci = woBerjalanRegu(wo.REGU, wo.ID);
    if (kunci) { S.pesan = { jenis: 'galat', teks: wo.REGU + ' masih mengerjakan WO ' + kunci.PENYULANG + ' · ' + kunci['SECTION/SEGMEN'] + '. Tekan Selesai pada WO itu dulu.' }; gambar(); return; }
  }
  toast('Mencari lokasi GPS…');
  var l = await lokasiHp(20000);
  if (!l) { S.pesan = { jenis: 'galat', teks: 'Lokasi GPS belum didapat. Aktifkan lokasi lalu coba di tempat terbuka.' }; gambar(); return; }
  var waktu = waktuLokal(), id = 'ABS-' + waktu.slice(0, 10).replace(/-/g, '') + '-' + hex(4);
  var item = { idAntre: id, aksi: 'absenRow', dibuat: new Date().toISOString(), status: 'menunggu', pesan: '', percobaan: 0,
    ringkasan: { judul: LABEL_ABSEN[jenis] + ' · ' + wo.PENYULANG + ' · ' + wo['SECTION/SEGMEN'], sub: wo.REGU + ' · ' + waktu.slice(11, 16) + ' · ' + l.koordinat, tanggal: waktu.slice(0, 10) },
    muatan: Object.assign({ idKlien: id, idRencana: wo.ID, jenis: jenis, waktu: waktu, koordinat: l.koordinat, regu: wo.REGU }, tambahan || {}) };
  try { await DB.simpan(item); } catch (e) { S.pesan = { jenis: 'galat', teks: 'Gagal menyimpan di HP: ' + e.message }; gambar(); return; }
  await muatAntrean();
  S.absenForm = null;
  S.pesan = { jenis: 'ok', teks: LABEL_ABSEN[jenis] + ' tercatat ' + waktu.slice(11, 16) + ' (±' + l.akurasi + ' m).' +
    (jenis === 'MULAI' ? ' Temuan inspeksi ROW di section ini tampil di bawah.' : jenis === 'SELESAI' ? ' WO selesai.' : '') };
  gambar(); window.scrollTo(0, 0); kirimAntrean();
}

/** Buka form realisasi: temuan → draf temuan itu (dibuat bila belum ada); di luar temuan → draf baru. Draf lain tetap tersimpan. */
function bukaFormRealisasi(wo, mode, idTemuan) {
  var f = mode === 'temuan' ? drafTemuan(wo.ID, idTemuan) : null;
  if (!f) {
    f = drafRowBaru(wo.ID, mode, idTemuan);
    if (katWo(wo) && S.dataRow && (S.dataRow.pilihan.jenis || []).indexOf(katWo(wo)) !== -1) f.jenis = katWo(wo);   // WO satu kategori
    if (idTemuan) {
      var t = cariTemuan(idTemuan), k = t ? katRow(t['JENIS TINDAKAN']) : '';
      if (t && t.KOORDINAT) f.koordinat = t.KOORDINAT;
      if (k && S.dataRow && (S.dataRow.pilihan.jenis || []).indexOf(k) !== -1) f.jenis = k;   // kategori temuan → jenis realisasi
    }
  }
  S.drafRow = f; simpanDrafRow();
  S.formRow = true; S.pesan = null; gambar(); window.scrollTo(0, 0);
}

function pasangDetailWo(wo) {
  Array.prototype.forEach.call(document.querySelectorAll('[data-kat-row]'), function (b) {
    b.onclick = function () { S.saringKatRow = b.getAttribute('data-kat-row'); gambar(); };
  });
  $('#w-kembali').onclick = function () { S.wo = null; tulisLokal(KUNCI.wo, null); S.absenForm = null; S.pesan = null; gambar(); window.scrollTo(0, 0); };
  if ($('#w-mulai')) $('#w-mulai').onclick = function () { S.absenForm = { jenis: 'MULAI', hadir: {}, yakin: false }; gambar(); };
  if ($('#w-istirahat')) $('#w-istirahat').onclick = function () { catatAbsen(wo, 'ISTIRAHAT'); };
  if ($('#w-lanjut')) $('#w-lanjut').onclick = function () { catatAbsen(wo, 'LANJUT'); };
  if ($('#w-selesai')) $('#w-selesai').onclick = function () { S.absenForm = { jenis: 'SELESAI', gawang: '' }; gambar(); };
  if ($('#w-luar')) $('#w-luar').onclick = function () { bukaFormRealisasi(wo, 'luar', ''); };
  Array.prototype.forEach.call(document.querySelectorAll('[data-draf]'), function (b) {
    b.onclick = function () {
      var df = S.drafRows.filter(function (x) { return x.kunci === b.getAttribute('data-draf'); })[0];
      if (!df) return;
      S.drafRow = df; S.formRow = true; S.pesan = null; gambar(); window.scrollTo(0, 0);
    };
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-draf-hapus]'), function (b) {
    b.onclick = function () {
      var df = S.drafRows.filter(function (x) { return x.kunci === b.getAttribute('data-draf-hapus'); })[0];
      if (!df || !confirm('Hapus draf realisasi ini beserta fotonya?')) return;
      buangDrafRow(df); gambar();
    };
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-real-temuan]'), function (b) {
    b.onclick = function () { bukaFormRealisasi(wo, 'temuan', b.getAttribute('data-real-temuan')); };
  });
  if (!$('#f-absen')) return;
  var a = S.absenForm;
  Array.prototype.forEach.call(document.querySelectorAll('[data-hadir]'), function (el) {
    el.onchange = function () { a.hadir[el.getAttribute('data-hadir')] = el.checked ? 'hadir' : undefined; gambar(); };
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-alasan]'), function (el) {
    el.onclick = function () { a.hadir[el.getAttribute('data-alasan')] = el.getAttribute('data-nilai'); gambar(); };
  });
  if ($('#a-yakin')) $('#a-yakin').onchange = function () { a.yakin = $('#a-yakin').checked; };
  // Foto titik start / selesai (wajib) — dipakai di laporan PDF Realisasi ROW.
  pasangFoto('a-foto', function (g) { a.foto = g; gambar(); }, 'ROW · ' + (a.jenis === 'MULAI' ? 'Start' : 'Selesai') + ' · ' + wo.REGU, wo.PENYULANG + ' · ' + wo['SECTION/SEGMEN']);
  if ($('#a-gawang')) $('#a-gawang').oninput = function () {
    a.gawang = $('#a-gawang').value;
    var lama = document.querySelector('#f-absen .ringkas-realisasi'), wadah = document.createElement('div');
    wadah.innerHTML = htmlRingkasWo(wo, a.gawang, 'Realisasi WO ini (sesuai input)');
    if (lama) lama.parentNode.replaceChild(wadah.firstChild, lama);
  };
  $('#a-batal').onclick = function () { S.absenForm = null; gambar(); };
  $('#a-simpan').onclick = function () {
    if (a.jenis === 'MULAI') {
      var r = dataRegu(wo.REGU), orang = r ? [r.koordinator].concat(r.anggota) : [];
      var hadir = orang.filter(function (n) { return a.hadir[n] === 'hadir'; });
      var tidak = orang.filter(function (n) { return a.hadir[n] !== 'hadir'; });
      var tanpa = tidak.filter(function (n) { return !a.hadir[n]; });
      if (!hadir.length) { toast('Centang minimal satu pelaksana yang hadir.'); return; }
      if (tanpa.length) { toast('Pilih alasan tidak hadir untuk: ' + tanpa.join(', ')); return; }
      if (!a.foto) { toast('Ambil foto titik start.'); return; }
      if (!a.yakin) { toast('Centang konfirmasi kehadiran.'); return; }
      catatAbsen(wo, 'MULAI', { hadir: hadir, tidakHadir: tidak.map(function (n) { return { nama: n, alasan: a.hadir[n] }; }), foto: { mime: a.foto.mime, data: a.foto.data } });
    } else {
      var g = a.gawang;
      if (g === '' || !(+g >= 0) || +g !== Math.round(+g)) { toast('Isi jumlah gawang (bilangan bulat, 0 bila tidak ada).'); return; }
      if (!a.foto) { toast('Ambil foto titik selesai.'); return; }
      if (!confirm('Selesaikan WO ' + wo.PENYULANG + ' · ' + wo['SECTION/SEGMEN'] + ' dengan ' + g + ' gawang? Setelah Selesai, WO tidak bisa dimulai lagi.')) return;
      catatAbsen(wo, 'SELESAI', { gawang: +g, foto: { mime: a.foto.mime, data: a.foto.data } });
    }
  };
}

/* ----- Form realisasi (satu titik) ----- */
function ambilIsianRow() {
  var f = S.drafRow, nilai = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : undefined; };
  var j = document.querySelector('input[name="r-jenis"]:checked'); if (j) f.jenis = j.value;
  var k = nilai('r-koor'); if (k !== undefined) f.koordinat = k;
  var ket = nilai('r-ket'); if (ket !== undefined) f.keterangan = ket;
  return f;
}

function gambarFormRealisasi(isi, wo) {
  var d = S.dataRow, f = S.drafRow, ukur = apakahTebang(f.jenis), t = f.mode === 'temuan' ? cariTemuan(f.idTemuan[0]) : null;
  isi.innerHTML = '<button class="tombol-kembali" type="button" id="r-kembali">‹ Kembali ke WO</button>' +
    '<h1>Input realisasi</h1><p class="sub">' + esc(wo.PENYULANG + ' · ' + wo['SECTION/SEGMEN'] + ' · ' + wo.REGU) + '</p>' + htmlPesan() +
    (t ? '<div class="temuan-row"><b>Menyelesaikan temuan inspeksi</b><div class="kartu-ket">' + esc(tglTampil(t['TANGGAL INSPEKSI'])) + ' · ' + esc(t.ID) + '</div>' +
      (t.KETERANGAN ? '<div class="kartu-ket">' + esc(t.KETERANGAN) + '</div>' : '') + htmlFotoServer(t._fotoTemuan, 'Foto temuan') +
      '<p class="catatan">Saat realisasi terkirim, temuan ini otomatis menjadi Sudah Eksekusi dengan foto sesudah.</p></div>'
      : f.mode === 'temuan' ? '<p class="pesan pesan-info">Temuan ini sudah ditutup / tidak lagi terbuka. Realisasi tetap bisa disimpan.</p>'
      : '<p class="pesan pesan-info">Realisasi di luar temuan inspeksi.</p>') +
    '<form id="f-row" class="panel" novalidate>' +
    '<div class="medan"><span class="label">Jenis pekerjaan <span class="wajib">*</span></span>' + radio('r-jenis', d.pilihan.jenis, f.jenis) + '</div>' +
    htmlFoto('r-f1', 'Foto sebelum', true, f.fotoSebelum) + htmlFoto('r-f2', 'Foto sesudah', true, f.fotoSesudah) +
    (ukur ? htmlFoto('r-f3', 'Foto pengukuran batang', true, f.fotoPengukuran) : '') +
    '<div class="medan"><label for="r-koor">Titik koordinat <span class="wajib">*</span></label><div class="baris-isian"><input id="r-koor" type="text" inputmode="decimal" value="' + esc(f.koordinat) + '" placeholder="-3.123456, 121.123456">' +
    '<button class="tombol" type="button" id="r-gps">Lokasi saya</button></div><p class="catatan">Terisi otomatis dari foto sesudah.</p></div>' +
    '<div class="medan"><label for="r-ket">Keterangan</label><textarea id="r-ket" placeholder="mis. jenis pohon, jumlah, kondisi…">' + esc(f.keterangan) + '</textarea></div>' +
    '<button class="tombol-utama" type="submit">Simpan realisasi</button></form>';
  pasangFormRealisasi(wo);
}

function pasangFormRealisasi(wo) {
  var f = S.drafRow, ulang = function () { ambilIsianRow(); simpanDrafRow(); gambar(); };
  $('#r-kembali').onclick = function () { ambilIsianRow(); tutupFormRow(); S.pesan = null; gambar(); window.scrollTo(0, 0); };
  $('#f-row').addEventListener('change', function () { ambilIsianRow(); simpanDrafRow(); });
  Array.prototype.forEach.call(document.querySelectorAll('input[name="r-jenis"]'), function (el) { el.onchange = ulang; });
  var lokasiTeks = wo.PENYULANG + ' · ' + wo['SECTION/SEGMEN'];
  pasangFoto('r-f1', function (foto) { ambilIsianRow(); f.fotoSebelum = foto; simpanDrafRow(); gambar(); }, 'MOTAHA ROW · ULP Kolaka Utara', lokasiTeks);
  pasangFoto('r-f2', function (foto) {
    ambilIsianRow(); f.fotoSesudah = foto;
    if (koordinatFotoLayak(foto)) { f.koordinat = foto.koordinat; toast('Koordinat diisi dari foto sesudah (±' + foto.akurasi + ' m).'); } else if (!f.koordinat) toast(pesanKoordinatFoto(foto));
    simpanDrafRow(); gambar();
  }, 'MOTAHA ROW · ULP Kolaka Utara', lokasiTeks);
  pasangFoto('r-f3', function (foto) { ambilIsianRow(); f.fotoPengukuran = foto; simpanDrafRow(); gambar(); }, 'MOTAHA ROW · Pengukuran batang', lokasiTeks);
  $('#r-gps').onclick = function () { ambilLokasi(function (k, ak) { ambilIsianRow(); f.koordinat = k; simpanDrafRow(); gambar(); toast('Lokasi didapat (±' + ak + ' m).'); }); };
  $('#f-row').onsubmit = async function (e) {
    e.preventDefault();
    ambilIsianRow();
    var ukur = apakahTebang(f.jenis), st = statusWo(wo.ID).status;
    var salah = st !== 'berjalan' ? (st === 'istirahat' ? 'Regu sedang istirahat — tekan Mulai lagi dulu.' : 'WO ini tidak sedang berjalan.') :
      !f.jenis ? 'Pilih jenis pekerjaan.' : !f.fotoSebelum ? 'Foto sebelum wajib dilampirkan.' : !f.fotoSesudah ? 'Foto sesudah wajib dilampirkan.' :
      ukur && !f.fotoPengukuran ? 'Penebangan: foto pengukuran batang wajib dilampirkan.' :
      !koordinatSah(f.koordinat) ? 'Titik koordinat wajib (tekan Lokasi saya).' : '';
    if (salah) { S.pesan = { jenis: 'galat', teks: salah }; gambar(); window.scrollTo(0, 0); return; }
    var terbuka = temuanRowTerbuka(wo.PENYULANG, wo['SECTION/SEGMEN']).map(function (t) { return t.ID; });
    var idTemuan = (f.idTemuan || []).filter(function (id) { return terbuka.indexOf(id) !== -1; });
    var waktu = waktuLokal(), id = 'ROW-' + waktu.slice(0, 10).replace(/-/g, '') + '-' + hex(4);
    var item = { idAntre: id, aksi: 'simpanRealisasiRow', dibuat: new Date().toISOString(), status: 'menunggu', pesan: '', percobaan: 0,
      ringkasan: { judul: wo.PENYULANG + ' · ' + wo['SECTION/SEGMEN'], sub: f.jenis + ' · ROW · ' + waktu.slice(11, 16) + (idTemuan.length ? ' · menutup temuan ' + idTemuan.join(', ') : ''), tanggal: waktu.slice(0, 10) },
      muatan: { idKlien: id, waktu: waktu, penyulang: wo.PENYULANG, section: wo['SECTION/SEGMEN'], jenis: f.jenis, koordinat: f.koordinat, keterangan: f.keterangan,
        regu: wo.REGU, idRencana: wo.ID, idTemuan: idTemuan,
        fotoSebelum: { mime: f.fotoSebelum.mime, data: f.fotoSebelum.data }, fotoSesudah: { mime: f.fotoSesudah.mime, data: f.fotoSesudah.data },
        fotoPengukuran: ukur ? { mime: f.fotoPengukuran.mime, data: f.fotoPengukuran.data } : null } };
    try { await DB.simpan(item); } catch (err) { S.pesan = { jenis: 'galat', teks: 'Gagal menyimpan di HP: ' + err.message }; gambar(); return; }
    buangDrafRow(f); S.formRow = false;
    var sisa = drafWo(wo.ID).filter(drafBerisi).length;
    await muatAntrean();
    S.pesan = { jenis: 'ok', teks: (navigator.onLine ? 'Realisasi tersimpan dan sedang dikirim.' : 'Realisasi tersimpan di HP. Dikirim otomatis saat ada sinyal.') +
      (idTemuan.length ? ' Temuan ' + idTemuan.join(', ') + ' ikut ditutup.' : '') + (sisa ? ' Masih ada ' + sisa + ' draf realisasi lain di WO ini.' : '') };
    gambar(); window.scrollTo(0, 0);
    kirimAntrean();
  };
}

/* ----- Unduh laporan PDF Realisasi ROW & foto (ZIP) — format sama dengan dashboard (Monitoring ROW) ----- */
var LOGO_PLN_LAPORAN = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGwAAACRCAIAAACpCMpdAAAO90lEQVR42u2deVRUV5rA79tfvVoo1mJfFUXpEgEhEQWUdozRGDAuARPHSaeTNulOn9PpmZxMejmJne7JSU863W07Oi4dtWNGozExciYq7gFBHUEUhUgpslMWxVJ7vW3+wLahqIVNfKX3O/zDe/fdd9+v7ne/5d53HyKKIoAyPkEhAggRQoQQoUCIECKECCFCcSO499MN9TU8zz7mjDCMmDY9bewQA4il4VHtjznELkM4AB1QneGYCCFCiFAgRAgRQoQQoUCIEOKjGDtPvji/UQhthLcWz7bj6TYI0bNwiOXdMLHPm36oDrZAdfYm7EWZd4J4ph1PcUCIXnX5hNx7AfqFXmhYvIoI2JPeIKIRHFlggRC9jofXaKHT2xhNF/cBTIQQx67LCC1SK/uhn+jLqniFSD5jQtQ8hOhN+NskryM990NAr+2DEcu4dJnIsmHJDghxXLpMvSDdbigViIIe52ppj02M5sgFZgjRly6flAPPrgtd0ifxPAkqcV1GGJFa0Q8AhOg9TulH2Qsyj57N8n5ExUOIvrrhWTlgEX/0bCQE0YtzQ8y1YklOCNGXLjsQ9hzj0aS84AfdEDzopKwgotUm7fm+rBuW5E5nGCdigXh/EnM7J6AqN7ACR1juPCNa3f+QbRrNTs0P2q5G2AVSjZumMrr56vM56vMEwnm+HVZmzD/dM6/JFmsSZBTChpGGZKYxR30hQ1mNIoKfQaw2abe3rTuoX97lDHVbIJzUvxaz45VjBzxNBWyet3ZLa7HLwRCi+/nwL9ZHfJahqnY5dbYn57X639dZprutLZZu2xC9442YrQxmnfCHRby/DNSpiwoPG93SurvO0JJr28qMeT5LYgJ//ZdLQkw9w0+ZaeZ775X20wpP1ybJmr4fdHqGokGJmbrZ4DJj/rHufBEg3u+YJGs6m7kkkuoc1RN1GcI1CR2T2hNb7FEjIQgAyL59xS1BAMBn2cu8EAQA6Gzxurb1rmMo69C2NVyI13q5qsUROVqIkjYsS2tPu7c2CLI9d/Woqpqqb3r/0EfXfvV0WvONR82wDP25BBEggzROXHL1jNuSJ2Y82RgaN5I6SZ5dVntqffnBuTerEVG0kdT+OUseNYhaRV1RWGmeunym4kYI0S0CtMkec7x7webWl0EDGmdwP9puy1udH/jtyrDD2QGX4ukWCrNyAtnqiLrYP/ugfvk33QWCiCZ0t66rOFRS+fXgAeHw7ILQYMPGmN8WBJ2OpttEEel0ampNqceMCw7ol/ew6gf0mBNvWC73p2VdPLFGc+hnsX8ZbkPvuz7Xfp8R/Vc3A6IQL3btI2cqPWglh9SWzm7cPT23/iI6rOWXNyXk5p8hUTf+uYVntrS+tPH2vx5NL8pWXZ5YwzLxENsdEQY2SKuo816sb0UsX+8mlc384i5d4sbHFjpwx4EAx0GVoMfc2/opzoDDzT6NHooIUVSH1K1zJNUR6auVQivhliCiFKhC09CigD0nt+8LYM8xwGsiglrlO9kTQ7f5t2EZSbxMrehHmHtxhaDHHV+oHAdUQrvvRiKUSC03PZphn2eICrf2myrpAyJgzzOOfQHOUwzgkBFWSCw2IwH8YwRRMGJctZvJAFxrZ48pTJ+rhGZitHXSqx5m4vYhQGRPyd2OblwNzdXQY6gQS3I+3MV2DxZimyPyWPeCgSxOlzOMFzEV3v/nrzbOALcn8C7Uyv4BF97ABn/SXnK6Z36TLdYqyAiEDSUN05jGueqqZSFHNaTenyA6BOp/up7b3rauvDfLJSmgcFiTrkykiUQokXrWxIn41taX3tG908epBp/9zppU3pu9s30tgXCrNF9tTPpNoqzJDyA222JyLn3T6oh0e7bgRgXFjiVZXTF19ta84j/vfU9lHTJ9WpGZtq/t305dnefpjvfGEBHf2/nc4btP1TwxP0l2W+oQDWywl+fxlHTwaMdx4sv072/JL74SnRJnbHMhCAD4XcaG8o6MEdZm5uUGNtAPIHrPFyy6Xj7CwkaF+pN5K3bMW9mpupfWndVS71KmURNXMSUdPGyZJIga8m4YeTftWv3wrjRcGiISt+Q//3nmEidJaEjDFEznFOhOZ1hai2tAvWduodtErAy1h1NdAAC9M9TCM34MUY5Zi8KOFIWW5qorQkgDAMByLMwBVJ7KiwhyMuWJLfnF1akp6yL2HdU8N0d1mUbt9xwgETf8LcFF0z/LWupSybKQoz+P25SjrsQRDgAgAkRnTTxmXLC7vbiqP92fIIYQxp/HbXo1eqcaH5RK8Lya2EbS+7OWbM0rtsfhr8fsOBS1RoW7xnA4wlENvDgoi3xkVn63PPD+vxnKK+9P+c3i4LIhthuIUxjdFEb3WvT2E8b8Nxr+wz9SYT2sGkHEIfgGutIVur842jXS03BEsblsYbZVQc+Qf6dV1iHA/Zyc0Eb0LhqSqTVsJmpSppt4eQBu1iquJTONPttmE2i7QAfivVLP4gQSvSNJOuCpDnpdL7nYDAjxWVDqs1ruOjUkSolnk/Mak5HRTQbIULvs7+ODX1pndiDpgAFyoYVe14tnjC5Q4+sot1GKFGSSIPI6UriL0f/cS6/tQ6PHskfMkJ5IiGShhJaKTRJEhBHUJ5sQxdjXIAyGSBZY0CD+8YMYwZs4JceiKtyMe14HMlwsvNwukHK9QzT+Y1aAWu2jG9oF2szLKJRTYGYEiH4M0SFQx40LjnYXnO+bc8OSbOVlAAAMEeLolhx11aqwL58OOYYhbjrUNfOML/TPnOzJvWKa2csFAACeuXryE/DWPYMeyxLZ7peCVPbN+VPLq6eM87ucoQNOOIPak+WNcwOqisJKFwadQYHgNxBv2+I/bt6wp2NNDxfgOjiK6C1b3C1b3J6O1VOZW2/H/6Ek/HMKdQAAjGzQ/q7CHe0vXupPc7lK2/yPgO/jzJe6v5Ot0Rx6IuDi/U7d6oj6te7tv7aXuAQwVoGuMaXWmFI3t/4gRf7dR8nvPDXUkZSon1hvmaatPMeKI81OB+CmVMUNMyevs0zjRPc/6v4tbxRcPw8AYDFc+94RvTIYAKDArMlMoxI3d7NBNyzJvOh7NQcCxJon5mkV16XuJ1p52cgJAgD6OGV5b5b3MvdTD99ocwcIAgDMPHPZpB1V20SA2AR6wh/ZD7YviO7tvL/MYdfcIgm2cDKsczTVnqq4EUreFUTsti3ukinNKZA+r8IQfjrTGCdrybxzdeDInZDIM8lZPi8kEC5NeTWabgMAdDo0dZaUfk7hrxBnyhv+JfLTwrAjLklQIxv4323rP7zzEyMb6PbCdGXtj2O2FYYeGYggbWeDbSAQABBX0rhX+8rHzRsq+zI8RXVvxv3lp7H/FUJ0DzJl2Pm+rF0dxX/rWG0XKP9IQFzuT3ul/uONie8/FVLmxUfrYdV/bNmws31tiz3qnveHOhcFnf5xzLZ/Cj4x+ELTjyLZswzARfWJO2goBwA43r3wTy2vHDfmO/4ORYFZVmq++lXChwmep1Ca7dFvNHzwdsJ/+sFaHLtAk4hzhAukRYC02KP1zlAZaktkmmSom4C6NzdBMGDkIovijx0ufugtW7yFlytxU6KsiUBGEk0iDoEc8KgkbZ3p0aRJECDG0i2xtMcNRoQuXDBgAABqlWtujUIdKfKGUbZOHC3BR8E6c3UUAACN4oi5Vsk2UuoQ+ev0vcSXhFvqDz0RF6kiSb8jKfmeWEeReVY0jIMQxyiCHhcMGLUKvqo7Pl1GIzlingVCHI9Voajn+qUf30sbYj0l/dfupQ4RCeFRDQchjsOq3MXJfAvwB5EuRNGISd+kSB0ilugEGIAQxyeE33yVEe5uDCFCiBAiFAgRQoQQH0Hx9d2+piJdc89jzogT1JoErzE+/NI4VGcIEUKEAiFCiBAihAgFQoQQIUQIEQqE+KDFRxYnc/elLlzlsxYEiMG8RYv0LoukCudnEcRIXwZ6a1/ZXj7WparGlQkkSY7/2RbsrmjEQwYfwYBQmonPTJ7i5aoX9pw8gw3ZISCUN11+MWPsEDtwVbssbCQtbgGgBoDdfSBx/80tidZFT2aO5KoeDmllhtSPiMJEJZa6UHnrsMa/WKmrjHd6+ZGMgHC5irNjk63Ot5jIp9oTtpaekqbqVSuT3v3yrDetGv0v+EDGRAHFXrdryyr/T5ocP8DSKqpr/cCw8Cj2qk7mdErxGxY8iq+7jpnN5ocGUcma0826wX8plmZM4Nzq9cGzF6TZGXVM1JtfVU6SdR4u2fY7x9fluBxsaml9/lRHlXKqy/ED7VyxVP2SbbL05d9eWDovSyrqHB8T/XlBFCG4Km8lHiVZ505E0Jdbggzd3RIaE2OiIudYXbfU66CCpTksDkgnHfJq6VVpGZYQ0fW1ORFF7XbpfvkRAPCFMm3X0bMSgtgGXDfZQwWeYWQSD9p+2ptwp6VVEhCv32ysVrhOccfa9TiOS4dXtE1Pca7DSx+pXH+qWRCEhwzxYm1dUZVNQFzDoxyhQ1KdLpHrfg93MwieVs74w+Gxh1ij7iblssQpnw7ZEsWEUno6CrjbGnFNPCM15X1zef7Xn178Vun6KatfcKmLG26mTps6GRBtuEyHj2iY05pvLX02S2oQMQzblRc5q8psJobsrmHHqBcvmKoSnOjot8V6UGEfxTm2z6JQVFr5Sh6gAIDEuNiPFG52rKxRJP760BmpxM4U59gbqpujnSlZi/zykrylJjeD44f47Fos7OFDTDfrvp3evSJ/rpTdGgRBti1ODnH0Ds9NNDPhD3xMlLOWeKfBtU2iECLatITl2cTgBVnpCIIAyUuERrM5rHx1n/ohJCCetDcNT0D4qaxamLN2z8lPFePdOvrxmqgSh2nIpuUZ0bauye6JkyC/+/qcz5f6SAx5q6hgtDULwyiqAwJ2Jtxc3B4qjsORwKXXWdB3Md+TXHLO+tYE3XHRk5mv7y3bJMuE6jwu+aBw7jRLM4Q4LmEYZtf3UJxnIcRxSfas1LfFKxDiCMI+rw7sLwvzMkyNY6jWh2EpTRNYbsgnpVTyiAl8qn/PnfbDnrF8sgpFUQAivZfZlymzO4dULpcFeilPEMT/Pp3Q1O7aHgL34SzAl4EmQOCYCCFCiBAiFAhxQuX/ARAu4iPXdrdKAAAAAElFTkSuQmCC';
var KOP_LAPORAN_ROW = ['PT PLN (PERSERO)', 'UID SULSELRABAR', 'UP3 KENDARI', 'ULP KOLAKA UTARA'];
var JUDUL_LAPORAN_ROW = ['REALISASI ROW', 'ULP KOLAKA UTARA'];

function htmlTombolUnduh(awal) {
  return '<div class="tombol-unduh"><button class="tombol tombol-kecil" type="button" id="' + awal + '-pdf">⬇ PDF realisasi</button>' +
    '<button class="tombol tombol-kecil" type="button" id="' + awal + '-zip">⬇ Foto (ZIP)</button></div><p class="catatan" id="' + awal + '-status" role="status"></p>';
}
function pasangTombolUnduh(awal, ambilDaftar) {
  ['pdf', 'zip'].forEach(function (j) {
    var b = document.getElementById(awal + '-' + j); if (!b) return;
    b.onclick = function () { unduhLaporanHp(ambilDaftar(), b, document.getElementById(awal + '-status'), j); };
  });
}

/** Isi laporan satu WO selesai ({wo, st}) — bentuk sama dengan isiLaporanRow di dashboard. */
function laporanWoHp(x) {
  var wo = x.wo, s = x.st, rg = dataRegu(wo.REGU), rr = realisasiWo(wo.ID).filter(function (r) { return !r.antre; });
  var hari = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  var bln = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var dt = new Date(wo.TANGGAL + 'T00:00:00');
  var koor = rg ? rg.koordinator : '';
  var hadir = s.mulai && s.mulai.hadir ? String(s.mulai.hadir).split(/\s*,\s*/).filter(Boolean) : null;
  var anggota = (hadir || (rg ? rg.anggota : [])).filter(function (n) { return String(n).toLowerCase() !== String(koor || '').toLowerCase(); });
  var titikAbsen = function (a) { return a ? { koordinat: a.koordinat || '', jam: jamDari(a.waktu), foto: a.foto || '' } : null; };
  var tebang = function (r) { return apakahTebang(r.jenis); };
  var titik = function (r, i) {
    return { no: i + 1, koordinat: r.koordinat || '', jam: jamDari(r.waktu), keterangan: r.keterangan || '', temuan: r.idTemuan || '',
      sebelum: r.fotoSebelum || '', sesudah: r.fotoSesudah || '', ukur: r.fotoUkur || '' };
  };
  var g = s.gawang === '' || s.gawang === null || s.gawang === undefined ? null : +s.gawang;
  return {
    wo: wo,
    info: [['HARI / TANGGAL', isNaN(dt) ? wo.TANGGAL : hari[dt.getDay()] + ', ' + dt.getDate() + ' ' + bln[dt.getMonth()] + ' ' + dt.getFullYear()],
      ['PENYULANG', wo.PENYULANG || ''], ['SECTION / SEGMENT', wo['SECTION/SEGMEN'] || ''], ['PELAKSANA PEKERJAAN', rg ? rg.vendor || '' : ''],
      ['NAMA PELAKSANA', wo.REGU || ''], ['- KOORDINATOR', koor || ''], ['- ANGGOTA', anggota.join(', ')]],
    target: { kms: +wo['TARGET PEMANGKASAN (KMS)'] || 0, btg: +wo['TARGET PENEBANGAN (BTG)'] || 0 },
    realisasi: { kms: g === null ? 0 : g * meterGawang() / 1000, btg: rr.filter(tebang).length, gawang: g },
    start: titikAbsen(s.mulai), selesai: titikAbsen(s.selesai),
    pangkas: rr.filter(function (r) { return !tebang(r); }).map(titik), tebang: rr.filter(tebang).map(titik)
  };
}
function daftarFotoLaporan(lap) {
  var hasil = [], dua = function (n) { return (n < 10 ? '0' : '') + n; };
  if (lap.start && lap.start.foto) hasil.push({ id: lap.start.foto, nama: '00_titik_start' });
  lap.pangkas.forEach(function (t) {
    if (t.sebelum) hasil.push({ id: t.sebelum, nama: 'pemangkasan_' + dua(t.no) + '_sebelum' });
    if (t.sesudah) hasil.push({ id: t.sesudah, nama: 'pemangkasan_' + dua(t.no) + '_sesudah' });
  });
  lap.tebang.forEach(function (t) {
    if (t.sebelum) hasil.push({ id: t.sebelum, nama: 'penebangan_' + dua(t.no) + '_sebelum' });
    if (t.sesudah) hasil.push({ id: t.sesudah, nama: 'penebangan_' + dua(t.no) + '_sesudah' });
    if (t.ukur) hasil.push({ id: t.ukur, nama: 'penebangan_' + dua(t.no) + '_pengukuran' });
  });
  if (lap.selesai && lap.selesai.foto) hasil.push({ id: lap.selesai.foto, nama: '99_titik_selesai' });
  return hasil;
}
function namaBerkasLaporan(wo, awalan) {
  var bersih = function (v) { return String(v || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); };
  return [awalan, wo.TANGGAL, bersih(wo.REGU), bersih(wo.PENYULANG), bersih(wo['SECTION/SEGMEN'])].filter(Boolean).join('_');
}

function muatPustaka(url, ambil) {
  S.pustaka = S.pustaka || {};
  if (ambil()) return Promise.resolve(ambil());
  if (S.pustaka[url]) return S.pustaka[url];
  S.pustaka[url] = new Promise(function (ok, gagal) {
    var js = document.createElement('script'); js.src = url;
    js.onload = function () { ambil() ? ok(ambil()) : gagal(new Error('Pustaka tidak termuat.')); };
    js.onerror = function () { S.pustaka[url] = null; gagal(new Error('Pustaka unduhan tidak bisa dimuat (perlu sinyal internet).')); };
    document.head.appendChild(js);
  });
  return S.pustaka[url];
}
function fotoKeJpeg(url, maks) {
  return new Promise(function (ok, gagal) {
    var img = new Image();
    img.onload = function () {
      var sk = Math.min(1, maks / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * sk)); c.height = Math.max(1, Math.round(img.naturalHeight * sk));
      var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
      ok({ data: c.toDataURL('image/jpeg', 0.82), w: c.width, h: c.height });
    };
    img.onerror = function () { gagal(new Error('Foto tidak bisa dibaca.')); };
    img.src = url;
  });
}
async function ambilFotoLaporan(ids, maks, kemajuan) {
  var unik = ids.filter(function (id, i) { return id && ids.indexOf(id) === i; }), hasil = {}, selesai = 0, antre = unik.slice();
  var pekerja = async function () {
    while (antre.length) {
      var id = antre.shift();
      try {
        var url = S.foto[id] && S.foto[id].data;
        if (!url) { var f = await api('fotoInspeksi', { fileId: id }); url = 'data:' + f.mime + ';base64,' + f.data; S.foto[id] = { data: url }; }
        hasil[id] = await fotoKeJpeg(url, maks);
      } catch (e) { hasil[id] = null; }
      selesai++; kemajuan(selesai, unik.length);
    }
  };
  await Promise.all([pekerja(), pekerja(), pekerja()]);
  return hasil;
}

function teksPdfAman(t) {
  return String(t === null || t === undefined ? '' : t).replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[\r\t]/g, ' ').replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '');
}
function halamanPdfRow(Lib, doc, h) {
  var H = 841.89, page = doc.addPage([595.28, H]), hitam = Lib.rgb(0, 0, 0);
  var lebar = function (t, uk, tebal) { return (tebal ? h.tebal : h.biasa).widthOfTextAtSize(t, uk); };
  return {
    teks: function (t, x, y, o) {
      o = o || {}; t = teksPdfAman(t); if (!t) return;
      var uk = o.uk || 8.5, f = o.tebal ? h.tebal : h.biasa, w = f.widthOfTextAtSize(t, uk);
      page.drawText(t, { x: o.align === 'center' ? x - w / 2 : x, y: H - y, size: uk, font: f, color: o.abu ? Lib.rgb(0.47, 0.47, 0.47) : hitam });
    },
    kotak: function (x, y, w, tg) { page.drawRectangle({ x: x, y: H - y - tg, width: w, height: tg, borderColor: hitam, borderWidth: 0.6 }); },
    gambar: function (img, x, y, w, tg) { page.drawImage(img, { x: x, y: H - y - tg, width: w, height: tg }); },
    pecah: function (t, maks, uk, tebal) {
      var hasil = [];
      teksPdfAman(t).split('\n').forEach(function (par) {
        var baris = '';
        par.split(' ').forEach(function (kata) {
          var coba = baris ? baris + ' ' + kata : kata;
          if (lebar(coba, uk, tebal) <= maks || !baris) baris = coba; else { hasil.push(baris); baris = kata; }
          while (lebar(baris, uk, tebal) > maks && baris.length > 1) {
            var n = baris.length; while (n > 1 && lebar(baris.slice(0, n), uk, tebal) > maks) n--;
            hasil.push(baris.slice(0, n)); baris = baris.slice(n);
          }
        });
        hasil.push(baris);
      });
      return hasil;
    }
  };
}
function gambarLaporanPdf(Lib, doc, h, lap, foto, logo) {
  var L = 40, R = 555, W = R - L, BAWAH = 800, y, hal;
  var halamanBaru = function () {
    hal = halamanPdfRow(Lib, doc, h);
    if (logo) hal.gambar(logo, L, 26, 24, 32);
    KOP_LAPORAN_ROW.forEach(function (t, i) { hal.teks(t, L + 30, 33 + i * 8.6, { tebal: true, uk: 8 }); });
    y = 76;
  };
  halamanBaru();
  JUDUL_LAPORAN_ROW.forEach(function (t, i) { hal.teks(t, (L + R) / 2, 88 + i * 15, { tebal: true, uk: 12, align: 'center' }); });
  y = 130; var yKiri = y;
  lap.info.forEach(function (b) {
    var ind = b[0].charAt(0) === '-' ? 14 : 0;
    hal.teks(b[0], L + 10 + ind, yKiri); hal.teks(':', L + 125, yKiri);
    var baris = hal.pecah(b[1] || '-', 150, 8.5);
    baris.forEach(function (t, i) { hal.teks(t, L + 132, yKiri + i * 11); });
    yKiri += 11 * Math.max(1, baris.length);
  });
  var xk = 320, yk = y;
  var kanan = function (label, nilai, tebal) { hal.teks(label, xk, yk, { tebal: tebal }); if (nilai !== undefined) { hal.teks(':', xk + 128, yk); hal.teks(nilai, xk + 135, yk); } yk += 11; };
  kanan('TARGET', undefined, true);
  kanan('-  PEMANGKASAN (KMS)', angkaId(lap.target.kms, 2)); kanan('-  PENEBANGAN (BTG)', angkaId(lap.target.btg));
  kanan('REALISASI', undefined, true);
  kanan('-  PEMANGKASAN (KMS)', angkaId(lap.realisasi.kms, 2) + (lap.realisasi.gawang !== null ? ' (' + angkaId(lap.realisasi.gawang) + ' gawang)' : ''));
  kanan('-  PENEBANGAN (BTG)', angkaId(lap.realisasi.btg));
  y = Math.max(yKiri, yk) + 12;
  var kotakFoto = function (id, x, yy, w, tg, label) {
    hal.kotak(x, yy, w, tg); hal.teks(label, x + w / 2, yy + 11, { tebal: true, uk: 7.5, align: 'center' });
    var f = id ? foto[id] : null, pad = 5, atas = 16;
    if (f) {
      var mw = w - pad * 2, mh = tg - atas - pad, sk = Math.min(mw / f.width, mh / f.height), iw = f.width * sk, ih = f.height * sk;
      hal.gambar(f, x + (w - iw) / 2, yy + atas + (mh - ih) / 2, iw, ih);
    } else hal.teks(id ? '(foto gagal dimuat)' : '(tidak ada foto)', x + w / 2, yy + tg / 2 + 4, { uk: 7.5, align: 'center', abu: true });
  };
  var kotakTeks = function (x, yy, w, tg, judulSel, isi) {
    hal.kotak(x, yy, w, tg);
    var bj = hal.pecah(judulSel, w - 12, 8, true);
    bj.forEach(function (t, i) { hal.teks(t, x + 6, yy + 14 + i * 10, { tebal: true, uk: 8 }); });
    hal.pecah(isi.filter(Boolean).join('\n') || '-', w - 12, 8).slice(0, Math.floor((tg - 20 - bj.length * 10) / 10))
      .forEach(function (t, i) { hal.teks(t, x + 6, yy + 16 + bj.length * 10 + i * 10, { uk: 8 }); });
  };
  var muat = function (tinggi) { if (y + tinggi > BAWAH) halamanBaru(); };
  var hAbs = 130, kiriW = W / 2;
  [['START', lap.start], ['SELESAI', lap.selesai]].forEach(function (p) {
    muat(hAbs);
    kotakTeks(L, y, kiriW, hAbs, 'TITIK KOORDINAT ' + p[0] + ' :', p[1] ? [p[1].koordinat, p[1].jam ? 'Jam ' + p[1].jam : ''] : ['Belum ada data ' + p[0].toLowerCase()]);
    kotakFoto(p[1] ? p[1].foto : '', L + kiriW, y, W - kiriW, hAbs, 'FOTO TITIK ' + p[0]);
    y += hAbs;
  });
  y += 18;
  var bagian = function (judulB, daftar, kolom) {
    muat(40);
    hal.teks(judulB, L, y, { tebal: true, uk: 9 }); y += 6;
    if (!daftar.length) { hal.kotak(L, y, W, 24); hal.teks('Tidak ada realisasi.', L + 6, y + 15, { uk: 8 }); y += 44; return; }
    var hB = 118;
    daftar.forEach(function (t) {
      if (y + hB > BAWAH) { halamanBaru(); hal.teks(judulB + ' (lanjutan)', L, y, { tebal: true, uk: 9 }); y += 6; }
      var x = L, wKoor = kolom.length === 2 ? 175 : 130, wF = (W - wKoor) / kolom.length;
      kotakTeks(x, y, wKoor, hB, 'TITIK KOORDINAT ' + t.no + ' :', [t.koordinat || '(koordinat kosong)', t.jam ? 'Jam ' + t.jam : '', t.keterangan, t.temuan ? 'Temuan: ' + t.temuan : '']);
      x += wKoor;
      kolom.forEach(function (k) { kotakFoto(t[k[0]], x, y, wF, hB, k[1] + ' ' + t.no); x += wF; });
      y += hB;
    });
    y += 20;
  };
  bagian('REALISASI PEMANGKASAN', lap.pangkas, [['sebelum', 'FOTO SEBELUM'], ['sesudah', 'FOTO SESUDAH']]);
  bagian('REALISASI PENEBANGAN', lap.tebang, [['sebelum', 'FOTO SEBELUM'], ['sesudah', 'FOTO SESUDAH'], ['ukur', 'FOTO PENGUKURAN']]);
}

/** Simpan / bagikan berkas di HP. */
/** Blob → base64 (tanpa awalan data:) untuk plugin Filesystem. */
function blobKeBase64(blob) {
  return new Promise(function (ok, gagal) {
    var r = new FileReader();
    r.onload = function () { ok(String(r.result).split(',')[1] || ''); };
    r.onerror = function () { gagal(r.error || new Error('Berkas tidak bisa dibaca.')); };
    r.readAsDataURL(blob);
  });
}

/**
 * Di APK, WebView Android tidak memproses <a download> (berkas tidak muncul). Berkas disimpan lewat plugin Filesystem
 * ke Documents/MOTAHA (cadangan: penyimpanan aplikasi), lalu langsung dibuka di penampil PDF HP; ada juga tombol Bagikan.
 */
async function simpanBerkasApk(blob, nama, status) {
  var Fs = pluginHp('Filesystem'), Bagi = pluginHp('Share'), Buka = pluginHp('FileOpener');
  if (!Fs) throw new Error('Plugin penyimpanan belum ada di aplikasi ini — perbarui aplikasi MOTAHA Inspeksi.');
  var data = await blobKeBase64(blob), hasil = null, lokasi = '';
  try { hasil = await Fs.writeFile({ path: 'MOTAHA/' + nama, data: data, directory: 'DOCUMENTS', recursive: true }); lokasi = 'Documents/MOTAHA'; }
  catch (e) { hasil = await Fs.writeFile({ path: nama, data: data, directory: 'CACHE', recursive: true }); lokasi = ''; }
  var uri = hasil.uri, jenis = blob.type || (/\.zip$/i.test(nama) ? 'application/zip' : 'application/pdf');
  var buka = function () {
    if (Buka) return Buka.open({ filePath: uri, contentType: jenis, openWithDefault: true }).catch(function () { return bagikan(); });
    return bagikan();
  };
  var bagikan = function () {
    if (!Bagi) { toast('Berkas tersimpan' + (lokasi ? ' di ' + lokasi : '') + '.'); return Promise.resolve(); }
    return Bagi.share({ title: nama, files: [uri], dialogTitle: 'Buka / bagikan ' + nama }).catch(function () {});
  };
  if (status) {
    status.innerHTML = '✅ ' + esc(nama) + (lokasi ? ' · tersimpan di ' + esc(lokasi) : '') +
      ' · <button class="tombol-teks" type="button" data-b="buka">Buka</button>' + (Bagi ? ' · <button class="tombol-teks" type="button" data-b="bagi">Bagikan (WA, dll.)</button>' : '');
    var b1 = status.querySelector('[data-b="buka"]'), b2 = status.querySelector('[data-b="bagi"]');
    if (b1) b1.onclick = buka; if (b2) b2.onclick = bagikan;
  }
  await buka();
}

function simpanBerkasHp(blob, nama, status) {
  if (DI_APK) {
    return simpanBerkasApk(blob, nama, status).catch(function (e) {
      if (status) status.textContent = 'Gagal menyimpan berkas: ' + (e && e.message || e);
      toast('Gagal menyimpan berkas: ' + (e && e.message || e));
    });
  }
  var url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = nama; document.body.appendChild(a); a.click(); a.remove();
  var bisaBagi = false;
  try { bisaBagi = !!(navigator.canShare && navigator.canShare({ files: [new File([blob], nama, { type: blob.type })] })); } catch (e) { bisaBagi = false; }
  if (status) {
    status.innerHTML = '✅ ' + esc(nama) + ' · <a href="' + url + '" download="' + esc(nama) + '">unduh lagi</a>' + (bisaBagi ? ' · <button class="tombol-teks" type="button">Bagikan (WA, dll.)</button>' : '');
    var b = status.querySelector('button');
    if (b) b.onclick = function () { navigator.share({ files: [new File([blob], nama, { type: blob.type })], title: nama }).catch(function () {}); };
  }
  setTimeout(function () { URL.revokeObjectURL(url); }, 10 * 60000);
}

/** daftar: [{wo, st}] WO selesai; jenis 'pdf' | 'zip'. */
async function unduhLaporanHp(daftar, tombol, status, jenis) {
  if (!daftar.length || tombol.disabled) return;
  if (!navigator.onLine) { toast('Unduh laporan perlu sinyal internet (foto diambil dari server).'); return; }
  var lapor = function (t) { if (status) status.textContent = t; };
  var teksAwal = tombol.textContent; tombol.disabled = true;
  try {
    var laporan = daftar.map(laporanWoHp), ids = [];
    laporan.forEach(function (l) { daftarFotoLaporan(l).forEach(function (f) { ids.push(f.id); }); });
    var satu = laporan.length === 1;
    var nama = satu ? namaBerkasLaporan(laporan[0].wo, jenis === 'pdf' ? 'Realisasi_ROW' : 'Foto_ROW') :
      (jenis === 'pdf' ? 'Realisasi_ROW_' : 'Foto_ROW_') + laporan[0].wo.TANGGAL + (S.saringRegu ? '_' + String(S.saringRegu).replace(/[^A-Za-z0-9]+/g, '-') : '');
    lapor('Memuat pustaka…');
    var Lib = jenis === 'pdf' ? await muatPustaka('https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js', function () { return window.PDFLib; })
      : await muatPustaka('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', function () { return window.JSZip; });
    var foto = await ambilFotoLaporan(ids, jenis === 'pdf' ? 1000 : 1600, function (a, n) { lapor('Mengambil foto ' + a + '/' + n + '…'); });
    lapor('Menyusun ' + (jenis === 'pdf' ? 'PDF' : 'ZIP') + '…');
    if (jenis === 'pdf') {
      var doc = await Lib.PDFDocument.create(); doc.setTitle(nama); doc.setCreator('MOTAHA Inspeksi ULP Kolaka Utara');
      var h = { biasa: await doc.embedFont(Lib.StandardFonts.Helvetica), tebal: await doc.embedFont(Lib.StandardFonts.HelveticaBold) };
      var logo = null; try { logo = await doc.embedPng(LOGO_PLN_LAPORAN); } catch (e) { logo = null; }
      var tertanam = {};
      for (var id in foto) { if (foto[id]) { try { tertanam[id] = await doc.embedJpg(foto[id].data); } catch (e) { /* lewati */ } } }
      laporan.forEach(function (l) { gambarLaporanPdf(Lib, doc, h, l, tertanam, logo); });
      var hal = doc.getPages(), dicetak = 'Dicetak dari MOTAHA Inspeksi - ' + waktuLokal().slice(0, 16);
      hal.forEach(function (pg, i) {
        var abu = Lib.rgb(0.47, 0.47, 0.47), t = 'Halaman ' + (i + 1) + ' dari ' + hal.length;
        pg.drawText(dicetak, { x: 40, y: 20, size: 7, font: h.biasa, color: abu });
        pg.drawText(t, { x: 555 - h.biasa.widthOfTextAtSize(t, 7), y: 20, size: 7, font: h.biasa, color: abu });
      });
      simpanBerkasHp(new Blob([await doc.save()], { type: 'application/pdf' }), nama + '.pdf', status);
    } else {
      var zip = new Lib(), jumlah = 0;
      laporan.forEach(function (l) {
        var folder = satu ? zip : zip.folder(namaBerkasLaporan(l.wo, 'WO'));
        daftarFotoLaporan(l).forEach(function (f) { var g = foto[f.id]; if (g) { folder.file(f.nama + '.jpg', g.data.split(',')[1], { base64: true }); jumlah++; } });
      });
      if (!jumlah) throw new Error('Belum ada foto untuk diunduh.');
      simpanBerkasHp(await zip.generateAsync({ type: 'blob' }), nama + '.zip', status);
    }
  } catch (e) { lapor('Gagal: ' + e.message); }
  tombol.disabled = false; tombol.textContent = teksAwal;
}

/* ----- Peta ROW: temuan inspeksi ROW yang perlu tindak lanjut + realisasi regu sendiri (7 hari), dibedakan per kategori ----- */
function llRow(t) {
  var m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(String(t || ''));
  return m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180 && (+m[1] || +m[2]) ? [+m[1], +m[2]] : null;
}
/** Tanggal WO yang bisa dipilih di Peta ROW: hari ini + hari-hari sebelumnya yang punya WO (maks. 7). */
function tglPetaRow() {
  var t = hariIni(), ada = {}; ada[t] = 1;
  ((S.dataRow && S.dataRow.rencana) || []).forEach(function (r) { if (r.TANGGAL <= t) ada[r.TANGGAL] = 1; });
  return Object.keys(ada).sort().reverse().slice(0, 7);
}
/** Titik peta ROW untuk satu tanggal: temuan terbuka di lokasi WO tanggal itu (sesuai kategori WO) + realisasi tanggal itu. */
function titikPetaRow(tgl) {
  var hasil = [], d = S.dataRow || {}, regu = d.reguSaya || '', ditutup = {};
  var wos = (d.rencana || []).filter(function (r) { return r.TANGGAL === tgl; }), idWo = {};
  wos.forEach(function (r) { idWo[r.ID] = r; });
  var antre = S.antrean.filter(function (x) { return x.aksi === 'simpanRealisasiRow' && aktif(x); }).map(function (x) {
    var m = x.muatan, w = cariWo(m.idRencana) || {};
    return { ID: m.idKlien, TANGGAL: String(m.waktu || '').slice(0, 10), 'JENIS PEKERJAAN': m.jenis, KOORDINAT: m.koordinat, KETERANGAN: m.keterangan, REGU: m.regu,
      PENYULANG: w.PENYULANG || '', 'SECTION/SEGMEN': w['SECTION/SEGMEN'] || '', 'ID RENCANA': m.idRencana, 'ID TEMUAN': (m.idTemuan || []).join(', '), _antre: true };
  });
  var adaAntre = {}; antre.forEach(function (x) { adaAntre[String(x.ID).toUpperCase()] = 1; });
  ((d.realisasi || []).filter(function (x) { return !adaAntre[String(x.ID).toUpperCase()]; }).concat(antre)).forEach(function (x) {
    if (regu && x.REGU && x.REGU !== regu) return;
    String(x['ID TEMUAN'] || '').split(',').forEach(function (id) { if (id.trim()) ditutup[id.trim()] = 1; });
    if (x.TANGGAL !== tgl || (x['ID RENCANA'] && !idWo[x['ID RENCANA']])) return;
    var ll = llRow(x.KOORDINAT); if (!ll) return;
    hasil.push({ ll: ll, kat: katRow(x['JENIS PEKERJAAN']), sudah: true, antre: !!x._antre, tanggal: x.TANGGAL || '',
      judul: (x.PENYULANG || '') + (x['SECTION/SEGMEN'] ? ' · ' + x['SECTION/SEGMEN'] : ''),
      rinci: 'Realisasi ' + tglTampil(x.TANGGAL) + (x.WAKTU ? ' ' + String(x.WAKTU).slice(11, 16) : '') + (x.REGU ? ' · ' + esc(x.REGU) : '') +
        (x['ID TEMUAN'] ? '<br>Menutup temuan ' + esc(x['ID TEMUAN']) : '<br>Di luar temuan inspeksi') +
        (x.KETERANGAN ? '<br>' + esc(x.KETERANGAN) : '') + (x._antre ? '<br><i>Belum terkirim</i>' : '') });
  });
  var sudahAda = {};
  if (S.data) wos.forEach(function (w) {
    temuanWo(w).forEach(function (t) {
      if (ditutup[t.ID] || sudahAda[t.ID]) return; sudahAda[t.ID] = 1;
      var ll = llRow(t.KOORDINAT); if (!ll) return;
      hasil.push({ ll: ll, kat: katRow(t['JENIS TINDAKAN']), sudah: false, tanggal: t['TANGGAL INSPEKSI'] || '',
        judul: (t.PENYULANG || '') + (t['SECTION/SEGMEN'] ? ' · ' + t['SECTION/SEGMEN'] : ''),
        rinci: 'Temuan ' + esc(t.ID) + ' · inspeksi ' + tglTampil(t['TANGGAL INSPEKSI']) + '<br>WO ' + esc(w.REGU) + (t['STATUS IZIN'] ? '<br>Izin: ' + esc(t['STATUS IZIN']) : '') +
          (t['RENCANA TINDAK LANJUT'] ? ' · ' + esc(t['RENCANA TINDAK LANJUT']) : '') + (t.KETERANGAN ? '<br>' + esc(t.KETERANGAN) : '') });
    });
  });
  return { titik: hasil, wo: wos };
}
function gambarPetaRow(isi) {
  if (!S.dataRow) { gambarRowHp(isi); return; }
  var daftarTgl = tglPetaRow(), tgl = daftarTgl.indexOf(S.petaRowTgl) !== -1 ? S.petaRowTgl : daftarTgl[0];
  var hasilPeta = titikPetaRow(tgl), semua = hasilPeta.titik, wos = hasilPeta.wo, sk = S.petaRowKat || '', ss = S.petaRowStatus || '';
  var tampil = semua.filter(function (t) { return (!sk || t.kat === sk) && (!ss || (ss === 'sudah') === t.sudah); });
  var n = function (f) { return semua.filter(f).length; };
  var chip = function (attr, nilai, aktifNya, label) {
    return '<button type="button" ' + attr + '="' + nilai + '" aria-pressed="' + (nilai === aktifNya) + '"' + (nilai === aktifNya ? ' class="aktif"' : '') + '>' + label + '</button>';
  };
  isi.innerHTML = '<h1>Peta ROW</h1><p class="sub">Temuan yang perlu tindak lanjut di lokasi WO dan realisasi pada tanggal WO' +
    (S.dataRow.reguSaya ? ' — regu ' + esc(S.dataRow.reguSaya) : '') + '.</p>' + htmlPesan() +
    '<div class="saring-kat">' + daftarTgl.map(function (t) { return chip('data-pr-tgl', t, tgl, t === hariIni() ? 'Hari ini' : esc(tglTampil(t))); }).join('') + '</div>' +
    '<div class="pr-wo">' + (wos.length ? wos.map(function (w) {
      return '<div><b>' + esc(w.PENYULANG + ' · ' + w['SECTION/SEGMEN']) + '</b> ' + (katWo(w) ? tagKat(katWo(w)) : '<span class="tag">✂️🪓 Gabungan</span>') +
        (S.dataRow.reguSaya ? '' : ' <small>' + esc(w.REGU) + '</small>') + '</div>';
    }).join('') : '<div class="catatan">Tidak ada WO pada ' + esc(tglTampil(tgl)) + '.</div>') + '</div>' +
    '<div class="saring-kat">' + chip('data-pr-kat', '', sk, 'Semua') + KAT_ROW.map(function (x) { return chip('data-pr-kat', x.k, sk, x.ikon + ' ' + x.k); }).join('') + '</div>' +
    '<div class="saring-kat">' + chip('data-pr-st', '', ss, 'Semua status') + chip('data-pr-st', 'belum', ss, '○ Perlu TL') + chip('data-pr-st', 'sudah', ss, '● Sudah realisasi') + '</div>' +
    '<div class="pr-wadah"><div id="pr-peta" class="pr-peta"></div><div class="pa-pesan" id="pr-pesan" hidden></div>' +
    '<button type="button" class="pa-saya" id="pr-saya" aria-label="Ke lokasi saya">' + IKON.saya + '</button></div>' +
    '<div class="pr-ringkas">' + KAT_ROW.map(function (x) {
      return '<div class="pr-kat" style="border-color:' + x.warna + '"><b style="color:' + x.warna + '">' + x.ikon + ' ' + x.k + '</b>' +
        '<span><i class="pr-titik" style="border-color:' + x.warna + '"></i>Perlu tindak lanjut <b>' + n(function (t) { return t.kat === x.k && !t.sudah; }) + '</b></span>' +
        '<span><i class="pr-titik penuh" style="border-color:' + x.warna + ';background:' + x.warna + '"></i>Sudah realisasi <b>' + n(function (t) { return t.kat === x.k && t.sudah; }) + '</b></span></div>';
    }).join('') + '</div>' +
    (n(function (t) { return !t.kat; }) ? '<p class="catatan">' + n(function (t) { return !t.kat; }) + ' titik tanpa kategori (abu-abu).</p>' : '') +
    '<p class="catatan">Hanya titik yang punya koordinat. Temuan = yang masih terbuka saat ini di lokasi WO (WO satu kategori hanya menampilkan kategori itu).</p>';
  Array.prototype.forEach.call(isi.querySelectorAll('[data-pr-tgl]'), function (b) { b.onclick = function () { S.petaRowTgl = b.getAttribute('data-pr-tgl'); gambar(); }; });
  Array.prototype.forEach.call(isi.querySelectorAll('[data-pr-kat]'), function (b) { b.onclick = function () { S.petaRowKat = b.getAttribute('data-pr-kat'); gambar(); }; });
  Array.prototype.forEach.call(isi.querySelectorAll('[data-pr-st]'), function (b) { b.onclick = function () { S.petaRowStatus = b.getAttribute('data-pr-st'); gambar(); }; });
  muatLeafletHp().then(function (L) {
    if (!document.getElementById('pr-peta')) return;
    var peta = L.map('pr-peta', { zoomControl: false, maxZoom: 21 });
    var lapisan = {
      'Peta': L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 19, attribution: '© OpenStreetMap' }),
      'Satelit': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 19, attribution: 'Citra © Esri' })
    };
    (lapisan[S.lapisanPetaRow] || lapisan['Peta']).addTo(peta);
    L.control.layers(lapisan, null, { position: 'topright' }).addTo(peta);
    L.control.zoom({ position: 'bottomright' }).addTo(peta);
    peta.on('baselayerchange', function (e) { S.lapisanPetaRow = e.name; });
    var kena = [], urut = function (t) { return (t.kat ? 2 : 0) + (t.sudah ? 1 : 0); };   // tanpa kategori di bawah, realisasi paling atas
    tampil.slice().sort(function (x, y) { return urut(x) - urut(y); }).forEach(function (t) {
      var w = infoKat(t.kat).warna; kena.push(t.ll);
      L.circleMarker(t.ll, t.sudah ? { radius: 7, color: '#fff', weight: 2, fillColor: w, fillOpacity: 1, dashArray: t.antre ? '3 3' : null }
        : { radius: 8, color: w, weight: 3, fillColor: '#fff', fillOpacity: .95 })
        .bindPopup('<b>' + esc(t.judul) + '</b><br>' + tagKat(t.kat) + ' <small>' + (t.sudah ? '✅ Sudah realisasi' : '⏳ Perlu tindak lanjut') + '</small><br><small>' + t.rinci + '</small>')
        .addTo(peta);
    });
    if (kena.length) peta.fitBounds(L.latLngBounds(kena).pad(0.15), { maxZoom: 17 });
    else { peta.setView([-3.3, 121.0], 10); var m = $('#pr-pesan'); if (m) { m.hidden = false; m.textContent = wos.length ? 'Tidak ada titik berkoordinat untuk saringan ini.' : 'Tidak ada WO pada tanggal ini.'; } }
    setTimeout(function () { peta.invalidateSize(); }, 60);
    $('#pr-saya').onclick = function () {
      if (!navigator.geolocation) { toast('HP ini tidak mendukung lokasi.'); return; }
      toast('Mencari lokasi…');
      navigator.geolocation.getCurrentPosition(function (pos) {
        var ll = [pos.coords.latitude, pos.coords.longitude];
        L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#1667B0', fillOpacity: 1 }).addTo(peta);
        peta.setView(ll, Math.max(peta.getZoom(), 17));
      }, function (e) { toast(e.code === 1 ? 'Izin lokasi ditolak.' : 'Lokasi belum didapat.'); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
    };
  }).catch(function (e) { var m = $('#pr-pesan'); if (m) { m.hidden = false; m.textContent = e.message; } });
}

/* ----- Menu Realisasi: WO yang sudah Selesai (7 hari terakhir) ----- */
function gambarRealisasiHp(isi) {
  var d = S.dataRow;
  if (!d) { isi.innerHTML = '<h1>Realisasi ROW</h1><div class="panel"><p>' + (navigator.onLine ? '<span class="putar"></span> Mengambil data ROW…' : 'Data ROW belum ada di HP ini. Sambungkan ke internet sekali.') + '</p></div>'; return; }
  var semua = absenSemua();
  var selesai = (d.rencana || []).map(function (r) { return { wo: r, st: statusWo(r.ID, semua) }; }).filter(function (x) { return x.st.status === 'selesai'; })
    .sort(function (a, b) { return String(b.st.selesai.waktu) < String(a.st.selesai.waktu) ? -1 : 1; });
  var reguAda = {}; selesai.forEach(function (x) { reguAda[x.wo.REGU] = 1; });
  var saring = S.saringRegu && reguAda[S.saringRegu] ? S.saringRegu : '';
  var detail = S.detailReal ? selesai.filter(function (x) { return x.wo.ID === S.detailReal; })[0] : null;
  if (detail) {
    var wo = detail.wo, s = detail.st, rg = dataRegu(wo.REGU);
    isi.innerHTML = '<button class="tombol-kembali" type="button" id="rl-kembali">‹ Semua realisasi</button>' +
      '<h1>' + esc(wo.PENYULANG + ' · ' + wo['SECTION/SEGMEN']) + '</h1><p class="sub">' + esc(tglTampil(wo.TANGGAL) + ' · ' + wo.REGU + (rg ? ' · ' + rg.vendor : '')) + '</p>' +
      '<div class="panel">' + htmlLini(s.catatan) +
      (s.mulai && s.mulai.hadir ? '<p class="catatan">Hadir: ' + esc(s.mulai.hadir) + (s.mulai.tidakHadir ? ' · Tidak hadir: ' + esc(s.mulai.tidakHadir) : '') + '</p>' : '') +
      htmlRingkasWo(wo, s.gawang, 'Realisasi vs target (' + esc(teksTarget(wo)) + ')') + htmlTombolUnduh('rl') + '</div>' +
      '<h2 class="judul-bagian">Titik realisasi</h2>' + htmlTitikRealisasi(realisasiWo(wo.ID), true);
    $('#rl-kembali').onclick = function () { S.detailReal = null; gambar(); window.scrollTo(0, 0); };
    pasangTombolUnduh('rl', function () { return [detail]; });
    pasangFotoServer();
    return;
  }
  var tampil = selesai.filter(function (x) { return !saring || x.wo.REGU === saring; });
  // Unduh laporan harian: pilih tanggal (dari WO selesai yang tampil).
  var tanggalAda = []; tampil.forEach(function (x) { if (tanggalAda.indexOf(x.wo.TANGGAL) === -1) tanggalAda.push(x.wo.TANGGAL); });
  tanggalAda.sort().reverse();
  var tglUnduh = tanggalAda.indexOf(S.tglUnduhRow) !== -1 ? S.tglUnduhRow : tanggalAda[0];
  var woHarian = tampil.filter(function (x) { return x.wo.TANGGAL === tglUnduh; });
  isi.innerHTML = '<h1>Realisasi ROW</h1><p class="sub">Pekerjaan ROW yang sudah Selesai, 7 hari terakhir.</p>' + htmlPesan() +
    (Object.keys(reguAda).length > 1 ? '<div class="medan"><select id="rl-regu"><option value="">Semua regu</option>' + Object.keys(reguAda).sort().map(function (n) {
      return '<option value="' + esc(n) + '"' + (n === saring ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></div>' : '') +
    (tanggalAda.length ? '<div class="panel panel-unduh"><b>Unduh realisasi harian</b><div class="medan" style="margin:8px 0"><select id="rl-tgl" aria-label="Tanggal laporan">' +
      tanggalAda.map(function (t) { return '<option value="' + esc(t) + '"' + (t === tglUnduh ? ' selected' : '') + '>' + esc(tglTampil(t)) + '</option>'; }).join('') + '</select></div>' +
      '<p class="catatan">' + woHarian.length + ' WO selesai' + (saring ? ' · ' + esc(saring) : '') + '. PDF: satu halaman per WO (format laporan Realisasi ROW).</p>' + htmlTombolUnduh('rh') + '</div>' : '') +
    (tampil.length ? tampil.map(function (x) {
      var wo = x.wo, rr = realisasiWo(wo.ID), nTebang = rr.filter(function (r) { return apakahTebang(r.jenis); }).length;
      var kms = x.st.gawang !== '' && x.st.gawang !== undefined && x.st.gawang !== null ? angkaId(+x.st.gawang * meterGawang() / 1000, 2) + ' kms' : '—';
      return '<button type="button" class="kartu kartu-rencana" data-real="' + esc(wo.ID) + '">' +
        '<div class="kartu-judul">' + esc(wo.PENYULANG + ' · ' + wo['SECTION/SEGMEN']) + '</div>' +
        '<div class="kartu-ket">' + esc(tglTampil(wo.TANGGAL)) + ' · ' + esc(jamDari(x.st.mulai && x.st.mulai.waktu) + '–' + jamDari(x.st.selesai.waktu)) + ' · ' + esc(wo.REGU) + '</div>' +
        '<div class="tags"><span class="tag tag-sudah">Pangkas ' + kms + '</span><span class="tag tag-sudah">Tebang ' + nTebang + ' btg</span><span class="tag">' + rr.length + ' titik</span>' +
        (x.st.selesai.antre ? '<span class="tag tag-tunggu">Belum terkirim</span>' : '') + '</div></button>';
    }).join('') : '<div class="kosong-daftar">Belum ada WO yang selesai dalam 7 hari terakhir.</div>');
  if ($('#rl-regu')) $('#rl-regu').onchange = function () { S.saringRegu = $('#rl-regu').value; gambar(); };
  if ($('#rl-tgl')) $('#rl-tgl').onchange = function () { S.tglUnduhRow = $('#rl-tgl').value; gambar(); };
  pasangTombolUnduh('rh', function () { return woHarian; });
  Array.prototype.forEach.call(document.querySelectorAll('[data-real]'), function (b) {
    b.onclick = function () { S.detailReal = b.getAttribute('data-real'); gambar(); window.scrollTo(0, 0); };
  });
}

/* ---------- Antrean ---------- */
function gambarAntrean(isi) {
  var a = S.antrean, tolak = a.filter(function (x) { return x.status === 'ditolak'; }).length;
  isi.innerHTML = '<h1>Antrean kiriman</h1><p class="sub">' + (a.length ? a.length + ' data di HP belum terkirim' + (tolak ? ', ' + tolak + ' ditolak server' : '') + '.' : 'Semua data sudah terkirim.') +
    (S.terakhirKirim ? ' Terakhir terkirim ' + esc(jamTampil(S.terakhirKirim)) + '.' : '') + '</p>' + htmlPesan() +
    (a.length > tolak ? '<button class="tombol-utama" id="a-kirim"' + (S.mengirim || !navigator.onLine ? ' disabled' : '') + ' style="margin-bottom:14px">' +
      (S.mengirim ? '<span class="putar"></span> Mengirim…' : navigator.onLine ? 'Kirim sekarang' : 'Menunggu sinyal…') + '</button>' : '') +
    (a.length ? a.map(function (x, i) {
      var r = x.ringkasan || {};
      return '<div class="kartu"><div class="kartu-atas"><span>Disimpan ' + esc(jamTampil(x.dibuat)) + '</span><span>' + esc(x.idAntre) + '</span></div>' +
        '<div class="kartu-judul">' + esc(r.judul) + '</div><div class="kartu-ket">' + esc(r.sub) + '</div>' +
        '<div class="tags">' + (x.status === 'ditolak' ? '<span class="tag tag-tolak">Ditolak server</span>' : '<span class="tag tag-tunggu">Menunggu kirim</span>') + '</div>' +
        (x.pesan ? '<p class="catatan" style="margin-top:8px;color:' + (x.status === 'ditolak' ? 'var(--danger)' : 'var(--muted)') + '">' + esc(x.pesan) + '</p>' : '') +
        (x.status === 'ditolak' ? '<div style="display:flex;gap:8px;margin-top:10px">' +
          (x.aksi === 'simpanInspeksi' ? '<button class="tombol tombol-kecil" data-perbaiki="' + i + '">Perbaiki</button>' : '') +
          (x.aksi === 'inspeksiGardu' ? '<button class="tombol tombol-kecil" data-perbaiki-gardu="' + i + '">Perbaiki</button>' : '') +
          '<button class="tombol tombol-kecil" data-ulang="' + i + '">Coba kirim lagi</button>' +
          '<button class="tombol tombol-kecil tombol-bahaya" data-hapus="' + i + '">Hapus</button></div>' : '') + '</div>';
    }).join('') : '<div class="kosong-daftar">Tidak ada data yang menunggu.</div>');
  if ($('#a-kirim')) $('#a-kirim').onclick = function () { kirimAntrean(); };
  var tiap = function (attr, kerja) {
    Array.prototype.forEach.call(document.querySelectorAll('[' + attr + ']'), function (b) { b.onclick = function () { kerja(a[+b.getAttribute(attr)]); }; });
  };
  tiap('data-hapus', async function (x) {
    if (!confirm('Hapus data ini dari HP? Data yang dihapus tidak bisa dikembalikan.')) return;
    await DB.hapus(x.idAntre); await muatAntrean(); gambar();
  });
  tiap('data-ulang', async function (x) { x.status = 'menunggu'; x.pesan = ''; await DB.simpan(x); await muatAntrean(); gambar(); kirimAntrean(); });
  tiap('data-perbaiki-gardu', function (x) {
    S.drafGardu[x.muatan.id] = x.draf; simpanDrafGardu();
    S.woGardu = x.muatan.id; S.tab = 'input'; S.pesan = { jenis: 'galat', teks: 'Ditolak server: ' + x.pesan }; gambar(); window.scrollTo(0, 0);
  });
  tiap('data-perbaiki', function (x) {
    var m = x.muatan;
    S.draf = Object.assign(drafBaru(), {
      tanggal: m.tanggal, penyulang: m.penyulang, section: m.section, jenis: m.jenis, rencana: m.rencana, material: m.material,
      koordinat: m.koordinat, keterangan: m.keterangan, status: m.status, petugasInspeksi: namaLogin(),
      petugasEksekusi: namaLogin(), tanggalEksekusi: m.tanggalEksekusi || hariIni(),
      fotoTemuan: m.fotoTemuan ? { mime: m.fotoTemuan.mime, data: m.fotoTemuan.data, kb: Math.round(m.fotoTemuan.data.length * 0.75 / 1024) } : null,
      fotoEksekusi: m.fotoEksekusi ? { mime: m.fotoEksekusi.mime, data: m.fotoEksekusi.data, kb: Math.round(m.fotoEksekusi.data.length * 0.75 / 1024) } : null,
      idRencana: m.idRencana || ''
    });
    S.gantiAntre = x.idAntre; S.tab = 'input'; S.pesan = { jenis: 'galat', teks: 'Ditolak server: ' + x.pesan }; gambar(); window.scrollTo(0, 0);
  });
}

/* ---------- Kesiapan tim harian (akun petugas; admin & pegawai tidak) ----------
 * Pukul 08.00 WITA sesi berakhir. Sesudah masuk, tim mengisi: petugas (database), kondisi kesehatan, foto tim ber-APD.
 * Yantek & Inspektor: 2 petugas sehat. ROW: kondisi tiap anggota, minimal 2 sehat. Nama dari tim lain = pergantian.
 */
function wajibSiap() { var p = (S.sesi && S.sesi.pengguna) || {}; return S.siap ? !!S.siap.wajib : !!p.wajibSiap; }
/** Batas sesi berikutnya (ms). 08.00 WITA = 00.00 UTC, jadi cadangannya tengah malam UTC berikutnya sesudah masuk. */
function batasSesiHp() {
  if (S.siap && S.siap.batas) return S.siap.batas;
  var p = (S.sesi && S.sesi.pengguna) || {};
  return p.dibuat ? (Math.floor(p.dibuat / 864e5) + 1) * 864e5 : 0;
}
function perluKesiapan() {
  if (S.siapUlang) return true;
  if (!wajibSiap()) return false;
  return !S.siap || !S.siap.kesiapan;
}
function jenisTimHp() { return S.siap && S.siap.jenis ? S.siap.jenis : (wajibSiap() ? 'yantek' : 'semua'); }
function menuTim() {
  var j = jenisTimHp();
  return j === 'row' ? ['beranda', 'row'] : j === 'yantek' ? ['beranda', 'input', 'aset'] : ['beranda', 'input', 'aset', 'row'];
}

async function muatSiap() {
  if (S.siapMuat || !navigator.onLine || !S.sesi || S.sesi.habis) return;
  S.siapMuat = true; S.siapGalat = '';
  if (perluKesiapan()) gambar();
  try {
    var d = await api('dataKesiapanIns');
    d.username = (S.sesi.pengguna || {}).username; S.siap = d; tulisLokal(KUNCI.siap, d);
  } catch (e) {
    if (e.kode === 'VERSI') { S.siap = { wajib: false, jenis: 'semua', lama: true, username: (S.sesi.pengguna || {}).username }; tulisLokal(KUNCI.siap, S.siap); }
    else S.siapGalat = e.message;
  } finally { S.siapMuat = false; gambar(); }
}

function drafSiapBaru() {
  var d = S.siap, kini = S.siapUlang && d.kesiapan ? d.kesiapan.anggota || [] : null;
  if (d.jenis === 'row') {
    var anggota = (d.petugas || []).filter(function (p) { return p.tim === d.tim; }).map(function (p) { return { nama: p.nama, tim: p.tim, kondisi: '' }; });
    (kini || []).forEach(function (k) {
      var a = anggota.filter(function (x) { return x.nama === k.nama; })[0];
      if (a) a.kondisi = k.kondisi; else anggota.push({ nama: k.nama, tim: k.tim, kondisi: k.kondisi, tambahan: true });
    });
    return { langkah: 1, anggota: anggota, foto: null };
  }
  var awal = kini && kini.length ? kini.map(function (k) { return { nama: k.nama, tim: k.tim, kondisi: k.kondisi }; }) :
    [{ nama: '', tim: '', kondisi: 'Sehat' }, { nama: '', tim: '', kondisi: 'Sehat' }];
  return { langkah: 1, anggota: awal, foto: null };
}
function sehatSiap(f) { return f.anggota.filter(function (a) { return a.nama && a.kondisi === 'Sehat'; }); }
function gantiSiap(a) { return a.tim && S.siap && a.tim !== S.siap.tim && a.tim !== S.siap.korlap; }
/** '' bila boleh lanjut ke foto; selain itu alasan. */
function galatSiap(f) {
  var min = S.siap.min || 2, n = sehatSiap(f).length;
  if (S.siap.jenis === 'row') {
    var belum = f.anggota.filter(function (a) { return !a.kondisi; }).map(function (a) { return a.nama; });
    if (belum.length) return 'Tandai kondisi: ' + belum.join(', ') + '.';
    return n < min ? 'Minimal ' + min + ' anggota sehat untuk bekerja hari ini (sekarang ' + n + ').' : '';
  }
  if (f.anggota.some(function (a) { return !a.nama; })) return 'Pilih nama semua petugas.';
  return n < min ? 'Tim wajib ' + min + ' petugas sehat. Tambahkan petugas pengganti.' : n > min ? 'Hanya ' + min + ' petugas sehat yang dicatat — hapus salah satu.' : '';
}

function htmlKepalaSiap() {
  var py = S.sesi.pengguna || {};
  return '<header class="kepala"><div class="kepala-isi"><img src="ikon-192.png" alt=""><div class="kepala-judul"><b>MOTAHA INSPEKSI</b><small>' +
    '<i class="titik-jaringan' + (navigator.onLine ? '' : ' mati') + '"></i>' + esc((S.siap && S.siap.tim) || py.nama || py.username || '') + '</small></div>' +
    '<button class="tombol-ikon" id="buka-menu" aria-label="Menu akun">' + IKON.menu + '</button></div></header>';
}

function gambarKesiapan(akar) {
  var kepala = htmlKepalaSiap();
  if (!S.siap) {
    if (!S.siapMuat && navigator.onLine) setTimeout(muatSiap, 0);
    akar.innerHTML = kepala + '<main><h1>Kesiapan kerja hari ini</h1><div class="panel"><p>' + (S.siapGalat ? '<span class="pesan pesan-galat" style="display:block">' + esc(S.siapGalat) + '</span>' :
      navigator.onLine ? '<span class="putar"></span> Mengambil daftar petugas…' : 'Kesiapan tim butuh sinyal internet. Sambungkan HP lalu coba lagi.') + '</p>' +
      '<button class="tombol tombol-lebar" type="button" id="s-ulang">Coba lagi</button></div></main>' + (S.lembar ? htmlMenu() : '');
    $('#s-ulang').onclick = function () { muatSiap(); };
    $('#buka-menu').onclick = function () { S.lembar = true; gambar(); }; if (S.lembar) pasangMenu();
    return;
  }
  if (!S.siapDraf) S.siapDraf = drafSiapBaru();
  var f = S.siapDraf, d = S.siap, row = d.jenis === 'row', min = d.min || 2;
  var langkah = '<div class="langkah-siap" aria-label="Langkah ' + f.langkah + ' dari 2"><i class="aktif"></i><i' + (f.langkah === 2 ? ' class="aktif"' : '') + '></i></div>';
  var html;
  if (f.langkah === 1) {
    var badan = row ? f.anggota.map(function (a, i) {
      return '<div class="baris-siap"><div class="bs-nama"><b>' + esc(a.nama) + '</b>' + (gantiSiap(a) ? '<small>Pergantian dari ' + esc(a.tim) + '</small>' : '') + '</div>' +
        '<div class="kondisi-3">' + d.kondisi.map(function (k) {
          return '<button type="button" data-kondisi="' + i + '|' + esc(k) + '" class="k-' + (k === 'Sehat' ? 'ok' : k === 'Tidak sehat' ? 'sakit' : 'absen') + (a.kondisi === k ? ' pilih' : '') + '" aria-pressed="' + (a.kondisi === k) + '">' + (k === 'Tidak hadir' ? 'Tdk hadir' : k) + '</button>';
        }).join('') + (a.tambahan ? '<button type="button" class="hapus-siap" data-hapus-siap="' + i + '" aria-label="Hapus ' + esc(a.nama) + '">×</button>' : '') + '</div></div>';
    }).join('') + '<button class="tombol tombol-lebar tombol-garis" type="button" data-pilih="baru">+ Tambah anggota dari tim lain</button>' :
      f.anggota.map(function (a, i) {
        return '<div class="slot-siap"><div class="slot-kepala"><span class="no">' + (i + 1) + '</span><b>Petugas ' + (i + 1) + '</b>' +
          (i >= min ? '<button type="button" class="hapus-siap" data-hapus-siap="' + i + '" aria-label="Hapus petugas ' + (i + 1) + '">×</button>' : '') + '</div>' +
          '<button type="button" class="pilih-nama' + (a.nama ? '' : ' kosong') + '" data-pilih="' + i + '"><span>' + (a.nama ? esc(a.nama) : '— Pilih nama petugas —') + '</span>' +
          (gantiSiap(a) ? '<small>Pergantian dari ' + esc(a.tim) + '</small>' : '') + '<i aria-hidden="true">▾</i></button>' +
          '<div class="kondisi-2">' + ['Sehat', 'Tidak sehat'].map(function (k) {
            return '<button type="button" data-kondisi="' + i + '|' + k + '" class="k-' + (k === 'Sehat' ? 'ok' : 'sakit') + (a.kondisi === k ? ' pilih' : '') + '" aria-pressed="' + (a.kondisi === k) + '">' + (k === 'Sehat' ? '✓ Sehat' : '✕ Tidak sehat') + '</button>';
          }).join('') + '</div>' +
          (a.kondisi === 'Tidak sehat' && a.nama ? '<p class="catatan peringatan-siap">' + esc(a.nama) + ' dicatat tidak sehat dan tidak ikut bekerja hari ini.</p>' : '') + '</div>';
      }).join('') + (sehatSiap(f).length < min && f.anggota.every(function (a) { return a.nama; }) ? '<button class="tombol tombol-lebar tombol-garis" type="button" id="s-tambah">+ Tambah petugas pengganti</button>' : '');
    var salah = galatSiap(f), n = sehatSiap(f).length;
    html = '<h1>Kesiapan kerja ' + (row ? 'Tim ROW' : 'hari ini') + '</h1><p class="sub">' + esc(tglTampil(hariIni())) + ' · ' + esc(d.tim || 'Tim') + ' · ' +
      (row ? 'tandai kondisi setiap anggota (minimal ' + min + ' sehat)' : 'wajib ' + min + ' petugas sehat') + '</p>' + langkah + htmlPesan() + badan +
      (row ? '<div class="info-siap">' + n + ' sehat bekerja hari ini' + (f.anggota.some(function (a) { return a.kondisi && a.kondisi !== 'Sehat'; }) ? ' · yang tidak sehat / tidak hadir dicatat, tidak ikut bekerja' : '') + '</div>' : '') +
      (salah ? '<p class="catatan" style="margin:10px 2px">' + esc(salah) + '</p>' : '') +
      '<button class="tombol-utama" type="button" id="s-lanjut"' + (salah ? ' disabled' : '') + '>Lanjut: foto tim dengan APD ›</button>' +
      (S.siapUlang && d.kesiapan ? '<button class="tombol tombol-lebar" type="button" id="s-batal" style="margin-top:8px">Batal ubah tim</button>' : '');
  } else {
    var sehat = sehatSiap(f), lain = f.anggota.filter(function (a) { return a.nama && a.kondisi !== 'Sehat'; }), ganti = sehat.filter(gantiSiap);
    html = '<h1>Foto tim dengan APD lengkap</h1><p class="sub">' + esc(sehat.map(function (a) { return a.nama; }).join(' & ')) + ' · ambil langsung dari kamera</p>' + langkah + htmlPesan() +
      htmlFoto('s-foto', 'Foto ' + (sehat.length > 2 ? 'tim' : sehat.length + ' petugas') + ' memakai APD lengkap', true, f.foto) +
      '<p class="catatan" style="margin:-6px 2px 12px">Cek: helm, rompi, sarung tangan, sepatu safety, body harness (pekerjaan di tiang).</p>' +
      '<div class="panel ringkas-siap"><b>Ringkasan</b><ul>' + sehat.map(function (a) { return '<li>✓ ' + esc(a.nama) + ' — sehat' + (gantiSiap(a) ? ' <small>(pergantian dari ' + esc(a.tim) + ')</small>' : '') + '</li>'; }).join('') +
      lain.map(function (a) { return '<li class="redup-siap">' + esc(a.nama) + ' — ' + esc(a.kondisi.toLowerCase()) + '</li>'; }).join('') + '</ul>' +
      (ganti.length ? '<p class="catatan">Pergantian dicatat: asal tim, tim tujuan, dan waktu.</p>' : '') + '</div>' +
      '<button class="tombol-utama tombol-ok" type="button" id="s-kirim"' + (!f.foto || f.mengirim ? ' disabled' : '') + '>' + (f.mengirim ? '<span class="putar"></span> Mengirim…' : 'Kirim &amp; mulai bekerja') + '</button>' +
      '<button class="tombol tombol-lebar" type="button" id="s-kembali" style="margin-top:8px">‹ Kembali</button>' +
      (navigator.onLine ? '' : '<p class="catatan" style="margin-top:10px">Sedang offline — kesiapan dikirim saat ada sinyal (butuh internet).</p>');
  }
  akar.innerHTML = kepala + '<main class="siap">' + html + '</main>' + (S.modal ? htmlModalSiap() : '') + (S.lembar ? htmlMenu() : '');
  $('#buka-menu').onclick = function () { S.lembar = true; gambar(); }; if (S.lembar) pasangMenu();
  pasangKesiapan();
}

function pasangKesiapan() {
  var f = S.siapDraf, d = S.siap;
  var semua = function (sel, kerja) { Array.prototype.forEach.call(document.querySelectorAll(sel), kerja); };
  semua('[data-kondisi]', function (b) { b.onclick = function () { var x = b.getAttribute('data-kondisi').split('|'); f.anggota[+x[0]].kondisi = x[1]; S.pesan = null; gambar(); }; });
  semua('[data-hapus-siap]', function (b) { b.onclick = function () { f.anggota.splice(+b.getAttribute('data-hapus-siap'), 1); gambar(); }; });
  semua('[data-pilih]', function (b) { b.onclick = function () { var v = b.getAttribute('data-pilih'); S.modal = { jenis: 'pilih', slot: v === 'baru' ? 'baru' : +v, cari: '' }; gambar(); }; });
  if ($('#s-tambah')) $('#s-tambah').onclick = function () { f.anggota.push({ nama: '', tim: '', kondisi: 'Sehat' }); gambar(); };
  if ($('#s-lanjut')) $('#s-lanjut').onclick = function () { f.langkah = 2; S.pesan = null; gambar(); window.scrollTo(0, 0); };
  if ($('#s-batal')) $('#s-batal').onclick = function () { S.siapUlang = false; S.siapDraf = null; S.pesan = null; gambar(); };
  if ($('#s-kembali')) $('#s-kembali').onclick = function () { f.langkah = 1; gambar(); };
  pasangFoto('s-foto', function (foto) { f.foto = foto; gambar(); }, 'Kesiapan ' + (d.tim || ''), sehatSiap(f).map(function (a) { return a.nama; }).join(', '));
  if ($('#s-kirim')) $('#s-kirim').onclick = kirimKesiapan;
  if (S.modal) pasangModalSiap();
}

async function kirimKesiapan() {
  var f = S.siapDraf;
  if (!navigator.onLine) { toast('Sedang offline — kesiapan butuh sinyal.'); return; }
  f.mengirim = true; S.pesan = null; gambar();
  try {
    var j = await api('simpanKesiapanIns', { anggota: f.anggota.filter(function (a) { return a.nama; }).map(function (a) { return { nama: a.nama, kondisi: a.kondisi }; }),
      foto: { mime: f.foto.mime, data: f.foto.data }, koordinat: f.foto.koordinat || '', akurasi: f.foto.akurasi });
    S.siap.kesiapan = j.kesiapan || { petugas: sehatSiap(f).map(function (a) { return a.nama; }).join(', '), anggota: f.anggota, waktu: '' };
    tulisLokal(KUNCI.siap, S.siap); S.siapDraf = null; S.siapUlang = false; S.tab = 'beranda';
    toast(j.pesan || 'Kesiapan tim tercatat.'); gambar(); window.scrollTo(0, 0);
    muatData(true); kirimAntrean(); siapkanNotifikasi(false);
  } catch (e) {
    f.mengirim = false; S.pesan = { jenis: 'galat', teks: e.message }; gambar();
  }
}

/** Daftar nama: tim sendiri, Korlap, tim lain (pergantian). */
function htmlModalSiap() {
  var m = S.modal, d = S.siap, f = S.siapDraf;
  if (m.jenis === 'ganti') {
    return '<div class="modal-latar" id="modal-latar"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="mg-judul"><h3 id="mg-judul">Pergantian petugas?</h3>' +
      '<p><b>' + esc(m.p.nama) + '</b> terdaftar di <b>' + esc(m.p.tim) + '</b>. Apakah ia bertugas <b>menggantikan</b> di tim <b>' + esc(d.tim || 'ini') + '</b> hari ini?</p>' +
      '<p class="catatan">Dicatat sebagai pergantian (asal tim, tim tujuan, waktu). ' + esc(m.p.nama) + ' tidak bisa dipakai ' + esc(m.p.tim) + ' hari ini.</p>' +
      '<button class="tombol-utama" type="button" id="mg-ya">Ya, pergantian</button><button class="tombol tombol-lebar" type="button" id="mg-batal" style="margin-top:8px">Batal</button></div></div>';
  }
  var dipakai = {}; f.anggota.forEach(function (a, i) { if (a.nama) dipakai[a.nama] = i; });
  var sendiri = [], korlap = [], lain = [];
  (d.petugas || []).forEach(function (p) { (p.tim === d.tim ? sendiri : p.tim === d.korlap ? korlap : lain).push(p); });
  if (d.jenis === 'row') sendiri = [];
  var item = function (p) {
    var ket = dipakai[p.nama] !== undefined ? (d.jenis === 'row' ? 'sudah di daftar' : 'sudah Petugas ' + (dipakai[p.nama] + 1)) : d.bertugas && d.bertugas[p.nama] ? 'bertugas di ' + d.bertugas[p.nama] + ' hari ini' : '';
    var mati = !!ket;
    return '<button type="button" class="item-nama" data-nama="' + esc(p.nama) + '"' + (mati ? ' disabled' : '') + ' data-cari="' + esc((p.nama + ' ' + p.tim).toUpperCase()) + '"><span>' + esc(p.nama) + '</span><small>' +
      esc(ket || (p.tim === d.tim ? '' : p.tim)) + '</small></button>';
  };
  var grup = function (judul, arr) { return arr.length ? '<div class="grup-nama"><h4>' + esc(judul) + '</h4>' + arr.map(item).join('') + '</div>' : ''; };
  return '<div class="modal-latar bawah" id="modal-latar"><div class="lembar lembar-nama" role="dialog" aria-modal="true" aria-label="Pilih nama petugas">' +
    '<div class="pegangan"></div><b>' + (m.slot === 'baru' ? 'Tambah anggota dari tim lain' : 'Pilih Petugas ' + (m.slot + 1)) + '</b>' +
    '<input type="search" id="cari-nama" placeholder="Cari nama…" autocomplete="off">' +
    '<div class="daftar-nama">' + grup(d.tim ? d.tim + ' (tim akun ini)' : 'Tim akun ini', sendiri) + grup('Korlap', korlap) + grup('Tim lain — pergantian', lain) + '</div>' +
    '<button class="tombol tombol-lebar" type="button" id="mn-tutup">Tutup</button></div></div>';
}
function pasangModalSiap() {
  var m = S.modal, d = S.siap, f = S.siapDraf;
  var tutup = function () { S.modal = null; gambar(); };
  $('#modal-latar').onclick = function (e) { if (e.target.id === 'modal-latar') tutup(); };
  var terapkan = function (p) {
    if (m.slot === 'baru') f.anggota.push({ nama: p.nama, tim: p.tim, kondisi: 'Sehat', tambahan: true });
    else { f.anggota[m.slot].nama = p.nama; f.anggota[m.slot].tim = p.tim; }
    S.modal = null; gambar();
  };
  if (m.jenis === 'ganti') { $('#mg-ya').onclick = function () { terapkan(m.p); }; $('#mg-batal').onclick = tutup; return; }
  $('#mn-tutup').onclick = tutup;
  var cari = $('#cari-nama');
  cari.oninput = function () {
    var q = cari.value.trim().toUpperCase();
    Array.prototype.forEach.call(document.querySelectorAll('.item-nama'), function (b) { b.hidden = !!q && b.getAttribute('data-cari').indexOf(q) === -1; });
    Array.prototype.forEach.call(document.querySelectorAll('.grup-nama'), function (g) { g.hidden = !g.querySelector('.item-nama:not([hidden])'); });
  };
  Array.prototype.forEach.call(document.querySelectorAll('.item-nama'), function (b) {
    b.onclick = function () {
      var p = (d.petugas || []).filter(function (x) { return x.nama === b.getAttribute('data-nama'); })[0];
      if (!p) return;
      if (gantiSiap(p)) { S.modal = { jenis: 'ganti', slot: m.slot, p: p }; gambar(); } else terapkan(p);
    };
  });
}

/* ---------- Beranda ---------- */
function gambarBeranda(isi) {
  var j = jenisTimHp(), t = hariIni(), k = S.siap && S.siap.kesiapan;
  var woJ = daftarWoIns().filter(function (w) { return w.TANGGAL === t; });
  var woG = daftarWoGardu().filter(function (w) { return w.tanggal === t; });
  var nTl = S.data && S.data.pilihan ? daftarTemuan().length : 0;
  var antreAset = S.antrean.filter(function (x) { return x.aksi === 'simpanAsetJaringan'; }).length;
  var saya = (S.data && S.data.asetSaya) || { hariIni: 0 };
  var nRowTemuan = ((S.data && S.data.terbuka) || []).filter(function (x) { return x['JENIS TEMUAN'] === 'ROW'; }).length;
  var ubin = function (label, n) { return '<div><small>' + label + '</small><b>' + n + '</b></div>'; };
  var u = [];
  if (j !== 'row') u.push(ubin('WO JTM hari ini', woJ.length), ubin('WO gardu hari ini', woG.length), ubin('Temuan belum TL', nTl), ubin('Aset didata hari ini', (saya.hariIni || 0) + antreAset));
  if (j !== 'yantek') u.push(ubin('WO ROW hari ini', S.dataRow ? woHariIni().length : '–'), ubin('Realisasi 7 hari', S.dataRow ? (S.dataRow.realisasi || []).length : '–'), ubin('Temuan ROW terbuka', nRowTemuan));
  if (j === 'row') u.push(ubin('Belum terkirim', S.antrean.length));
  var tombol = function (id, teks, utama, lencana) { return '<button class="' + (utama ? 'tombol-utama' : 'tombol tombol-lebar') + ' aksi-beranda" type="button" data-aksi="' + id + '">' + teks + (lencana ? ' <span class="lencana-dalam">' + lencana + '</span>' : '') + '</button>'; };
  var aksi = [];
  if (j !== 'row') aksi.push(tombol('jtm', 'Inspeksi JTM', true), tombol('gardu', 'Inspeksi Gardu'), tombol('tl', 'Tindak lanjut temuan', false, nTl), tombol('aset', '+ Tambah aset'));
  if (j !== 'yantek') aksi.push(tombol('wo', 'WO ROW hari ini', j === 'row'), tombol('real', 'Realisasi ROW'));
  var konf = woPerluKonfirmasi();
  isi.innerHTML = (k ? '<div class="tim-hari-ini">✓ <span>Tim hari ini: <b>' + esc(String(k.petugas || '').split(', ').join(' & ')) + '</b> · APD ✓' + (k.waktu ? ' ' + esc(String(k.waktu).slice(11, 16).replace(':', '.')) : '') +
      (k.pergantian ? '<small>Pergantian: ' + esc(k.pergantian) + '</small>' : '') + '</span><button type="button" class="tombol tombol-kecil" id="b-ubah-tim">Ubah</button></div>' : '') +
    (konf ? '<div class="pesan pesan-info banner-konf">' + IKON_PENGINGAT + '<span>Inspeksi <b>' + esc(konf.PENYULANG + ' · ' + konf['SECTION/SEGMEN']) + '</b> masih berlangsung?</span><button type="button" class="tombol tombol-kecil" id="b-konf">Konfirmasi</button></div>' : '') +
    '<h1>Beranda</h1><p class="sub">' + esc(tglTampil(t)) + (S.data && S.data.diambil ? ' · data ' + esc(jamTampil(S.data.diambil)) : '') + '</p>' + htmlPesan() +
    '<div class="ubin-beranda">' + u.join('') + '</div><h2 class="judul-bagian">Aksi cepat</h2>' + aksi.join('');
  if ($('#b-ubah-tim')) $('#b-ubah-tim').onclick = function () { S.siapUlang = true; S.siapDraf = null; gambar(); window.scrollTo(0, 0); };
  if ($('#b-konf')) $('#b-konf').onclick = function () { S.konfWo = konf.ID; gambar(); };
  Array.prototype.forEach.call(document.querySelectorAll('[data-aksi]'), function (b) {
    b.onclick = function () {
      var a = b.getAttribute('data-aksi');
      if (a === 'jtm' || a === 'gardu') pindahTab('input', a);
      else if (a === 'wo' || a === 'real') pindahTab('row', a);
      else if (a === 'aset') { S.asetForm = true; pindahTab('aset', 'form'); }
      else { S.tab = 'tl'; S.detail = null; S.pesan = null; gambar(); window.scrollTo(0, 0); }
    };
  });
}

/* ---------- Peta aset (semua tiang terdata) + tombol tambah ---------- */
var WARNA_KONDISI = ['#12804A', '#E0A100', '#E0A100', '#D92D20'];
function sisipKembaliAset(isi) {
  isi.insertAdjacentHTML('afterbegin', '<button class="tombol-kembali" type="button" id="aset-kembali">‹ Peta aset</button>');
  $('#aset-kembali').onclick = function () { simpanDrafSekarang(); S.asetForm = false; S.pesan = null; gambar(); window.scrollTo(0, 0); };
}
async function muatPetaAset(paksa) {
  if (!navigator.onLine || S.memuatPeta) return;
  if (!paksa && S.peta && Date.now() - (S.peta.waktuHp || 0) < 5 * 60000) return;
  S.memuatPeta = true;
  try { var d = await api('petaAsetMobile'); d.waktuHp = Date.now(); S.peta = d; DB.taruh('petaAset', d).catch(function () {}); if (S.tab === 'aset' && !S.asetForm) gambar(); }
  catch (e) { if (S.tab === 'aset' && $('#pa-pesan')) { $('#pa-pesan').hidden = false; $('#pa-pesan').textContent = e.message; } }
  finally { S.memuatPeta = false; }
}
function gambarPetaAset(isi) {
  if (S.petaObj) { try { S.petaObj.remove(); } catch (e) { /* abaikan */ } S.petaObj = null; }
  var p = S.peta, antre = S.antrean.filter(function (x) { return x.aksi === 'simpanAsetJaringan' && x.muatan && koordinatSah(x.muatan.koordinat); });
  isi.innerHTML = '<div class="peta-aset"><div id="pa-peta" aria-label="Peta aset jaringan"></div>' +
    '<div class="pa-atas"><input id="pa-cari" type="search" placeholder="Cari penyulang / tiang…" value="' + esc(S.cariAset || '') + '" autocomplete="off">' +
    '<button type="button" class="pa-tombol" id="pa-muat" aria-label="Perbarui peta">⟳</button></div>' +
    '<div class="pa-ringkas">' + (p ? '<b>' + angkaId(p.titik.length) + '</b> tiang terdata · <b>' + (p.bulanIni || 0) + '</b> oleh akun ini bulan ini' + (antre.length ? ' · ' + antre.length + ' menunggu kirim' : '') :
      (navigator.onLine ? 'Memuat data aset…' : 'Data peta belum ada di HP — butuh sinyal')) + '</div>' +
    '<div class="pa-legenda"><span><i style="background:#12804A"></i>Baik</span><span><i style="background:#E0A100"></i>Perlu perhatian</span><span><i style="background:#D92D20"></i>Retak parah</span>' +
    (antre.length ? '<span><i class="antre"></i>Belum terkirim</span>' : '') + '</div>' +
    '<button type="button" class="pa-saya" id="pa-saya" aria-label="Ke lokasi saya">' + IKON.saya + '</button>' +
    '<button type="button" class="pa-tambah" id="pa-tambah" aria-label="Tambah aset"><span>Tambah aset</span>' + IKON.tambah + '</button>' +
    '<div class="pa-pesan" id="pa-pesan" hidden></div></div>';
  $('#pa-tambah').onclick = function () { S.asetForm = true; gambar(); window.scrollTo(0, 0); };
  $('#pa-muat').onclick = function () { if (!navigator.onLine) { toast('Sedang offline.'); return; } muatPetaAset(true); toast('Memperbarui peta aset…'); };
  if (!p) DB.ambil('petaAset').then(function (x) { if (x && !S.peta) { S.peta = x; if (S.tab === 'aset' && !S.asetForm) gambar(); } }).catch(function () {});
  muatPetaAset(false);
  muatLeafletHp().then(function (L) {
    if (!document.getElementById('pa-peta')) return;
    var peta = L.map('pa-peta', { zoomControl: false, preferCanvas: true, maxZoom: 21 });
    S.petaObj = peta;
    var lapisan = {
      'Peta': L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 19, attribution: '© OpenStreetMap' }),
      'Satelit': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 19, attribution: 'Citra © Esri' })
    };
    (lapisan[S.lapisanPetaAset] || lapisan['Peta']).addTo(peta);
    L.control.layers(lapisan, null, { position: 'topright' }).addTo(peta);
    L.control.zoom({ position: 'bottomright' }).addTo(peta);
    peta.on('baselayerchange', function (e) { S.lapisanPetaAset = e.name; });
    peta.on('moveend', function () { S.petaView = { c: peta.getCenter(), z: peta.getZoom() }; });
    var grup = L.featureGroup().addTo(peta), q = String(S.cariAset || '').trim().toUpperCase(), kena = [];
    ((p && p.titik) || []).forEach(function (t) {
      var cocok = !q || [t[3], t[4], t[7], t[8]].join(' ').toUpperCase().indexOf(q) !== -1;
      if (!cocok) return;
      kena.push([t[0], t[1]]);
      L.circleMarker([t[0], t[1]], { radius: 6, color: '#fff', weight: 1.5, fillColor: WARNA_KONDISI[t[2]] || '#12804A', fillOpacity: 1 })
        .bindPopup('<b>' + esc(t[3] + ' · ' + t[4]) + '</b><br>' + esc(t[5] + ' · ' + ((p.kondisi || [])[t[2]] || '')) + '<br><small>Didata ' + esc(tglTampil(t[6])) + ' · ' + esc(t[7]) + '</small>').addTo(grup);
    });
    antre.forEach(function (x) {
      var ll = x.muatan.koordinat.split(',').map(Number); kena.push(ll);
      L.circleMarker(ll, { radius: 7, color: '#1667B0', weight: 2.5, dashArray: '3 3', fillColor: '#fff', fillOpacity: .9 }).bindPopup('<b>Belum terkirim</b><br>' + esc((x.ringkasan || {}).judul || 'Data tiang')).addTo(grup);
    });
    if (S.petaView && !q) peta.setView(S.petaView.c, S.petaView.z);
    else if (kena.length) peta.fitBounds(L.latLngBounds(kena).pad(0.15), { maxZoom: 17 });
    else peta.setView([-3.3, 121.0], 10);
    setTimeout(function () { if (S.petaObj === peta) peta.invalidateSize(); }, 60);
    $('#pa-saya').onclick = function () {
      if (!navigator.geolocation) { toast('HP ini tidak mendukung lokasi.'); return; }
      toast('Mencari lokasi…');
      navigator.geolocation.getCurrentPosition(function (pos) {
        var ll = [pos.coords.latitude, pos.coords.longitude];
        if (S.lokSaya) S.lokSaya.remove();
        S.lokSaya = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#1667B0', fillOpacity: 1 }).addTo(peta);
        peta.setView(ll, Math.max(peta.getZoom(), 17));
      }, function (e) { toast(e.code === 1 ? 'Izin lokasi ditolak.' : 'Lokasi belum didapat.'); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
    };
  }).catch(function (e) { var m = $('#pa-pesan'); if (m) { m.hidden = false; m.textContent = e.message; } $('#pa-saya').onclick = function () { toast(e.message); }; });
  var cari = $('#pa-cari'), tunda = null;
  cari.oninput = function () { clearTimeout(tunda); tunda = setTimeout(function () { S.cariAset = cari.value; S.petaView = null; gambar(); var c = $('#pa-cari'); if (c) { c.focus(); c.setSelectionRange(c.value.length, c.value.length); } }, 500); };
}

/* ---------- Konfirmasi WO Inspeksi JTM yang masih berlangsung (pukul 17.00) ---------- */
function konfirmasiWo(w) {
  var l = S.konfLokal[w.ID], s = w.konfirmasi;
  return l && (!s || String(l.waktu) > String(s.waktu)) ? l : s || null;
}
function teksKonfirmasi(k) {
  return k.status === 'Dilanjutkan besok' ? 'Dilanjutkan besok' : 'Dikonfirmasi ' + String(k.waktu).slice(11, 16).replace(':', '.') + ' · s.d. ' + k.perkiraan;
}
function waktuLokalTeks(d) {
  var dua = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + dua(d.getMonth() + 1) + '-' + dua(d.getDate()) + ' ' + dua(d.getHours()) + ':' + dua(d.getMinutes()) + ':' + dua(d.getSeconds());
}
/** Waktu pengingat berikutnya (ms) untuk WO JTM yang sedang berjalan; null bila tidak perlu. */
function jamPengingatWo(w) {
  if (statusWoIns(w).status !== 'berjalan') return null;
  var t = hariIni(), k = konfirmasiWo(w), jam = '17:00';
  if (k && String(k.waktu).slice(0, 10) === t) {
    if (k.status === 'Dilanjutkan besok') return null;
    jam = k.perkiraan === '17.30' ? '17:30' : k.perkiraan === '18.00' ? '18:00' : '19:00';
  }
  return new Date(t + 'T' + jam + ':00').getTime();
}
/** WO yang waktu pengingatnya sudah lewat & belum dikonfirmasi sesudahnya. */
function woPerluKonfirmasi() {
  if (!S.data || jenisTimHp() === 'row') return null;
  var kini = Date.now(), tunda = S.konfTunda || {};
  return daftarWoIns().filter(function (w) {
    var j = jamPengingatWo(w); if (!j || j > kini || tunda[w.ID] === j) return false;
    var k = konfirmasiWo(w); return !(k && new Date(String(k.waktu).replace(' ', 'T')).getTime() >= j);
  })[0] || null;
}
function htmlKonfirmasiWo() {
  var w = cariWoIns(S.konfWo); if (!w) { S.konfWo = null; return ''; }
  var s = statusWoIns(w), mulai = s.mulai ? String(s.mulai.waktu).slice(11, 16).replace(':', '.') : '';
  return '<div class="modal-latar" id="kf-latar"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="kf-judul">' +
    '<div class="ikon-konf">' + IKON.jam + '</div><h3 id="kf-judul">Inspeksi masih berlangsung?</h3>' +
    '<p>WO <b>' + esc(w.PENYULANG + ' · ' + w['SECTION/SEGMEN']) + '</b>' + (mulai ? ' dimulai pukul ' + esc(mulai) : '') + ' dan belum selesai.</p>' +
    '<p class="label" style="margin:10px 0 6px">Masih berlangsung — perkiraan selesai:</p><div class="chips-konf">' +
    ((S.siap && S.siap.perkiraan) || ['17.30', '18.00', 'Lewat 18.00']).map(function (p) { return '<button type="button" data-perkiraan="' + esc(p) + '">' + esc(p) + '</button>'; }).join('') + '</div>' +
    '<button class="tombol-utama tombol-ok" type="button" id="kf-selesai" style="margin-top:12px">Sudah selesai → isi hasil</button>' +
    '<button class="tombol tombol-lebar" type="button" id="kf-besok" style="margin-top:8px">Dilanjutkan besok</button>' +
    '<button class="tombol tombol-lebar tombol-polos" type="button" id="kf-nanti" style="margin-top:4px">Nanti</button></div></div>';
}
function pasangKonfirmasiWo() {
  var id = S.konfWo, w = cariWoIns(id); if (!w) return;
  var tutup = function () { var j = jamPengingatWo(w); S.konfTunda = S.konfTunda || {}; if (j) S.konfTunda[id] = j; S.konfWo = null; gambar(); };
  $('#kf-nanti').onclick = tutup;
  $('#kf-latar').onclick = function (e) { if (e.target.id === 'kf-latar') tutup(); };
  $('#kf-selesai').onclick = function () { S.konfWo = null; S.tab = 'input'; S.subIns = 'jtm'; S.insForm = false; S.woGardu = null; S.woIns = id; S.woForm = null; gambar(); window.scrollTo(0, 0); };
  $('#kf-besok').onclick = function () { kirimKonfirmasi(w, 'besok', ''); };
  Array.prototype.forEach.call(document.querySelectorAll('[data-perkiraan]'), function (b) { b.onclick = function () { kirimKonfirmasi(w, 'berlangsung', b.getAttribute('data-perkiraan')); }; });
}
async function kirimKonfirmasi(w, status, perkiraan) {
  var k = { waktu: waktuLokalTeks(new Date()), status: status === 'besok' ? 'Dilanjutkan besok' : 'Masih berlangsung', perkiraan: perkiraan };
  S.konfLokal[w.ID] = k; tulisLokal(KUNCI.konf, S.konfLokal);
  var id = 'KWO-' + Date.now().toString(36).toUpperCase() + hex(2);
  await DB.simpan({ idAntre: id, aksi: 'konfirmasiWoIns', dibuat: new Date().toISOString(), status: 'menunggu', pesan: '', percobaan: 0,
    muatan: { id: w.ID, status: status, perkiraan: perkiraan }, ringkasan: { judul: 'Konfirmasi inspeksi', sub: w.PENYULANG + ' · ' + w['SECTION/SEGMEN'] + ' · ' + teksKonfirmasi(k) } });
  await muatAntrean();
  S.konfWo = null;
  toast(status === 'besok' ? 'Tercatat: dilanjutkan besok.' : 'Tercatat: masih berlangsung, perkiraan selesai ' + perkiraan + '. Pengingat berikutnya ' + (perkiraan === 'Lewat 18.00' ? 'pukul 19.00' : 'pukul ' + perkiraan) + '.');
  gambar(); kirimAntrean(); jadwalPengingatWo();
}

/* ---------- Waktu: keluar otomatis 08.00 & pengingat di aplikasi ---------- */
function keluarSesi(harian) {
  var tHp = bacaLokal('motaha-token-hp');
  if (navigator.onLine && S.sesi && !S.sesi.habis) {
    var tok = S.sesi.token, kunci = S.sesi.kunci;
    // Token notifikasi tetap terdaftar saat keluar otomatis (WO baru tetap sampai); dihapus bila keluar manual.
    (tHp && !harian ? panggil('simpanTokenHp', { token: tok, tokenHp: tHp, hapus: true }).catch(function () {}) : Promise.resolve())
      .then(function () { return panggil('logout', { token: tok, kunciPerangkat: kunci }); }).catch(function () {});
  }
  S.sesi = null; tulisLokal(KUNCI.sesi, null); S.siap = null; tulisLokal(KUNCI.siap, null);
  S.siapDraf = null; S.siapUlang = false; S.konfWo = null; S.modal = null; S.sesiBerakhir = !!harian; S.tab = 'beranda'; S.pesan = null;
  if (!harian) jadwalPengingatWo();
}
function cekWaktu() {
  if (S.sesi && !S.sesi.habis && wajibSiap()) {
    var b = batasSesiHp();
    if (b && Date.now() >= b) { keluarSesi(true); gambar(); return; }
  }
  if (S.sesi && !S.sesi.habis && !S.konfWo && !S.lembar && !perluKesiapan()) {
    var w = woPerluKonfirmasi();
    if (w && !document.querySelector('.peta-pilih')) { S.konfWo = w.ID; gambar(); }
  }
}

/* ---------- Notifikasi HP (APK): pengingat lokal 17.00 & push WO baru (Firebase) ---------- */
function pluginHp(n) { return DI_APK && window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins[n] || null : null; }
var NOTIF_SIAP = false;
async function siapkanNotifikasi(minta) {
  var LN = pluginHp('LocalNotifications'), PN = window.MOTAHA_FCM ? pluginHp('PushNotifications') : null;
  if (!LN && !PN) { if (minta && DI_APK) toast('Notifikasi HP belum tersedia di versi APK ini.'); return; }
  try {
    if (!NOTIF_SIAP) {
      NOTIF_SIAP = true;
      if (LN) {
        await LN.createChannel({ id: 'wo', name: 'WO & pengingat inspeksi', description: 'WO inspeksi baru dan pengingat inspeksi pukul 17.00', importance: 5, visibility: 1, vibration: true }).catch(function () {});
        await LN.registerActionTypes({ types: [{ id: 'KONFIRMASI_WO', actions: [{ id: 'berlangsung', title: 'Masih berlangsung' }, { id: 'selesai', title: 'Sudah selesai' }] }] }).catch(function () {});
        LN.addListener('localNotificationActionPerformed', function (e) {
          var x = (e.notification && e.notification.extra) || {};
          if (x.jenis !== 'konfirmasi' || !x.id || !S.sesi || S.sesi.habis) return;
          if (e.actionId === 'selesai') { S.tab = 'input'; S.subIns = 'jtm'; S.insForm = false; S.woGardu = null; S.woIns = x.id; S.konfWo = null; }
          else S.konfWo = x.id;
          gambar();
        });
      }
      if (PN) {
        PN.addListener('registration', function (t) {
          tulisLokal('motaha-token-hp', t.value);
          if (S.sesi && !S.sesi.habis) api('simpanTokenHp', { tokenHp: t.value, perangkat: (navigator.userAgent.match(/Android[^;)]*/) || ['Android'])[0] }).catch(function () {});
        });
        PN.addListener('pushNotificationReceived', function (n) { toast((n.title || 'MOTAHA') + (n.body ? ' — ' + n.body : '')); if (S.sesi && !S.sesi.habis) muatData(true); });
        PN.addListener('pushNotificationActionPerformed', function (e) {
          var d = (e.notification && e.notification.data) || {};
          if (d.jenis === 'woBaru' || d.jenis === 'ringkasPagi' || d.jenis === 'woGardu') {
            S.tab = 'input'; S.subIns = d.jenis === 'woGardu' ? 'gardu' : 'jtm'; S.woIns = null; S.insForm = false; S.woGardu = null; gambar();
            if (S.sesi && !S.sesi.habis) muatData(true);
          }
        });
      }
    }
    var izin = bacaLokal(KUNCI.izinNotif);
    if (!izin || minta) {
      var cek = await (LN || PN).checkPermissions(), st = cek.display || cek.receive;
      if (st !== 'granted') { var r = await (LN || PN).requestPermissions(); st = r.display || r.receive; }
      tulisLokal(KUNCI.izinNotif, st);
      if (minta) toast(st === 'granted' ? 'Notifikasi HP aktif.' : 'Notifikasi belum diizinkan. Aktifkan di Pengaturan HP › Aplikasi › MOTAHA Inspeksi › Notifikasi.');
    }
    if (bacaLokal(KUNCI.izinNotif) === 'granted') { if (PN) await PN.register(); jadwalPengingatWo(); }
  } catch (e) { if (minta) toast('Notifikasi tidak bisa diaktifkan: ' + e.message); }
}
function idNotif(teks) { var h = 7; for (var i = 0; i < teks.length; i++) h = (h * 31 + teks.charCodeAt(i)) | 0; return (Math.abs(h) % 2000000000) + 1; }
/** Jadwalkan ulang pengingat 17.00 (atau jam perkiraan selesai) untuk WO JTM yang sedang berjalan. */
async function jadwalPengingatWo() {
  var LN = pluginHp('LocalNotifications');
  if (!LN || bacaLokal(KUNCI.izinNotif) !== 'granted') return;
  try {
    var lama = await LN.getPending();
    var batal = ((lama && lama.notifications) || []).filter(function (n) { return n.extra && n.extra.jenis === 'konfirmasi'; }).map(function (n) { return { id: n.id }; });
    if (batal.length) await LN.cancel({ notifications: batal });
    if (!S.data || jenisTimHp() === 'row') return;
    if (!S.sesi && !S.sesiBerakhir) return;   // keluar manual: tidak ada pengingat
    var kini = Date.now(), jadwal = [];
    daftarWoIns().forEach(function (w) {
      var j = jamPengingatWo(w); if (!j || j <= kini + 30000) return;
      var s = statusWoIns(w), mulai = s.mulai ? String(s.mulai.waktu).slice(11, 16).replace(':', '.') : '';
      jadwal.push({ id: idNotif(w.ID), title: 'Inspeksi masih berlangsung?', body: 'WO JTM ' + w.PENYULANG + ' · ' + w['SECTION/SEGMEN'] + (mulai ? ' dimulai ' + mulai : '') + ' dan belum selesai. Ketuk untuk konfirmasi.',
        schedule: { at: new Date(j), allowWhileIdle: true }, channelId: 'wo', actionTypeId: 'KONFIRMASI_WO', extra: { jenis: 'konfirmasi', id: w.ID } });
    });
    if (jadwal.length) await LN.schedule({ notifications: jadwal });
  } catch (e) { /* pengingat gagal dijadwalkan: konfirmasi tetap muncul saat aplikasi dibuka */ }
}

/* ---------- Pembaruan APK (rilis GitHub) ---------- */
/** '2026-10-07.14' -> 2026100714 (sama dengan versionCode APK). */
function kodeVersi(v) {
  var m = /^v?(\d{4})-(\d{2})-(\d{2})\.(\d+)$/.exec(String(v || ''));
  return m ? (+(m[1] + m[2] + m[3])) * 100 + (+m[4]) : 0;
}

async function cekPembaruan(manual) {
  var repo = String(window.MOTAHA_REPO || '');
  if (!DI_APK || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !navigator.onLine) { if (manual) toast(navigator.onLine ? 'Pemeriksaan pembaruan tidak tersedia.' : 'Sedang offline.'); return; }
  var simpan = bacaLokal('motaha-rilis');
  if (!manual && simpan && Date.now() - simpan.waktu < 6 * 3600000) { terapkanRilis(simpan.tag, repo); return; }
  try {
    var r = await fetch('https://api.github.com/repos/' + repo + '/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    var j = await r.json();
    tulisLokal('motaha-rilis', { tag: j.tag_name, waktu: Date.now() });
    terapkanRilis(j.tag_name, repo);
    if (manual) toast(S.pembaruan ? 'Versi baru ' + S.pembaruan.versi + ' tersedia.' : 'Aplikasi sudah versi terbaru (' + VERSI_PWA + ').');
  } catch (e) { if (manual) toast('Gagal memeriksa pembaruan.'); }
}

function terapkanRilis(tag, repo) {
  var baru = kodeVersi(tag) > kodeVersi(VERSI_PWA);
  var bagian = repo.split('/');
  S.pembaruan = baru ? { versi: String(tag).replace(/^v/, ''), url: 'https://' + bagian[0].toLowerCase() + '.github.io/' + bagian[1] + '/unduh/' } : null;
  gambar();
}

/* ---------- Mulai ---------- */
async function mulai() {
  terapkanTema();
  var dariKonfig = String(window.MOTAHA_API || '');
  S.api = /^https?:\/\//.test(dariKonfig) ? dariKonfig : (bacaLokal(KUNCI.api) || '');
  S.sesi = bacaLokal(KUNCI.sesi);
  S.data = bacaLokal(KUNCI.data);
  S.dataRow = bacaLokal(KUNCI.dataRow);
  S.siap = bacaLokal(KUNCI.siap);
  if (S.siap && S.sesi && S.sesi.pengguna && S.siap.username !== S.sesi.pengguna.username) S.siap = null;
  S.konfLokal = bacaLokal(KUNCI.konf) || {};
  Object.keys(S.konfLokal).forEach(function (k) { if (String(S.konfLokal[k].waktu).slice(0, 10) < hariIni()) delete S.konfLokal[k]; });
  if (S.sesi && !S.sesi.habis) S.tab = 'beranda';
  try { S.draf = (await DB.ambil('draf')) || null; } catch (e) { S.draf = null; }
  if (!S.draf) S.draf = drafBaru();
  try { S.drafRows = (await DB.ambil('drafRows')) || []; } catch (e) { S.drafRows = []; }
  if (!Array.isArray(S.drafRows)) S.drafRows = [];
  // Draf tunggal versi lama ('drafRow') dipindah ke daftar draf.
  try {
    var lama = await DB.ambil('drafRow');
    if (lama && lama.mode !== undefined && lama.idRencana && drafBerisi(lama)) { lama.kunci = lama.kunci || 'D' + Date.now().toString(36) + hex(2); S.drafRows.push(lama); DB.taruh('drafRows', S.drafRows).catch(function () {}); }
    if (lama) DB.taruh('drafRow', null).catch(function () {});
  } catch (e) { /* abaikan */ }
  try { S.drafGardu = (await DB.ambil('drafGardu')) || {}; } catch (e) { S.drafGardu = {}; }
  try { S.drafAset = (await DB.ambil('drafAset')) || null; } catch (e) { S.drafAset = null; }
  try { S.drafGarduKirim = (await DB.ambil('drafGarduKirim')) || {}; } catch (e) { S.drafGarduKirim = {}; }
  S.drafRow = drafRowBaru();
  S.wo = bacaLokal(KUNCI.wo);
  await muatAntrean();
  cekWaktu();
  gambar();
  if (S.sesi && !S.sesi.habis && navigator.onLine) { muatSiap(); muatData(!!S.data); kirimAntrean(); }
  cekPembaruan(false);
  if (DI_APK) setTimeout(function () { siapkanNotifikasi(false); }, 1500);
  setInterval(cekWaktu, 30000);

  window.addEventListener('online', function () { gambar(); if (!S.siap) muatSiap(); muatData(true); kirimAntrean(); });
  window.addEventListener('offline', function () { gambar(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      cekWaktu();
      kirimAntrean();
      var umur = S.data && S.data.diambil ? Date.now() - new Date(S.data.diambil).getTime() : Infinity;
      if (navigator.onLine && S.sesi && !S.sesi.habis && !(umur < 120000)) muatData(true);
    }
    else simpanDrafSekarang();
  });
  setInterval(function () { if (document.visibilityState === 'visible') kirimAntrean(); }, 60000);
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); S.pasang = e; });

  if (DI_APK && 'serviceWorker' in navigator) {
    // Di APK berkas sudah lokal; lepas service worker (bila ada) agar tidak menyajikan berkas versi lama.
    navigator.serviceWorker.getRegistrations().then(function (r) { r.forEach(function (x) { x.unregister(); }); }).catch(function () {});
  } else if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      reg.addEventListener('updatefound', function () {
        var baru = reg.installing;
        baru.addEventListener('statechange', function () {
          if (baru.state === 'installed' && navigator.serviceWorker.controller) {
            toast('Versi baru aplikasi siap — dipakai saat aplikasi dibuka lagi.');
          }
        });
      });
    }).catch(function () { /* mis. dibuka dari file:// */ });
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') mulai();
