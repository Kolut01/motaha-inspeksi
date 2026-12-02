/*
 * MOTAHA PB/PD Kolut — aplikasi HP (PWA) petugas / vendor pelaksana pemasangan PB/PD.
 * - WO = agenda yang materialnya sudah diambil petugas & belum terpasang (data dari Web App MOTAHA, aksi dataPbpd).
 * - Lapor Terpasang disimpan dulu di HP (IndexedDB), dikirim saat ada sinyal; ID buatan HP (idKlien) mencegah dobel.
 * - Masuk hanya pukul 06.00–18.00 WITA (role Petugas PB/PD); di luar jam aplikasi keluar otomatis.
 * - Sebelum bekerja tiap hari: kesiapan (kondisi sehat + foto memakai APD lengkap).
 */
'use strict';

var VERSI_PWA = '2026-10-18.1';
var VERSI_SERVER_MIN = '2026-10-18.138';
var KUNCI = { api: 'pbpd-api', sesi: 'pbpd-sesi', data: 'pbpd-data', tema: 'pbpd-tema', user: 'pbpd-user-terakhir', simpanSandi: 'pbpd-simpan-sandi', terkirim: 'pbpd-terkirim' };
var ZONA = 'Asia/Makassar';
var AKURASI_MAKS = 15;

var S = {
  api: '', sesi: null, data: null, antrean: [], tab: 'wo', jenis: null, agenda: null, form: null, mengirim: false, memuatData: false,
  pesan: null, lembar: false, istirahat: null, perluSiap: false, siap: null, saringPeta: '', periode: 'bulan', terkirim: {}, pasang: null
};

var IKON = {
  wo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  peta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  lap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  antre: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  kamera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  arah: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l18-8-8 18-2-8z"/></svg>',
  telp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>'
};

/* ---------- Waktu WITA & jam kerja ---------- */
function jamWita() {
  try { return +new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, hour: 'numeric', hourCycle: 'h23' }).format(new Date()); }
  catch (e) { return new Date().getHours(); }
}
function tanggalWita() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
  catch (e) { var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
}
/** Role murni Petugas PB/PD (admin / pegawai tidak dibatasi jam & kesiapan). */
function dibatasi() {
  var p = String(((S.sesi || {}).pengguna || {}).peran || '');
  return /(^|,)pbpd(,|$)/.test(p) && !/(^|,)(admin|pegawai)(,|$)/.test(p);
}
function jamKerja() { var j = (S.data && S.data.jam) || { mulai: 6, selesai: 18 }; return j; }
function diLuarJam() { if (!dibatasi()) return null; var h = jamWita(), j = jamKerja(); return h >= j.mulai && h < j.selesai ? null : (h >= j.selesai ? 'malam' : 'pagi'); }
function pesanIstirahat(jenis) {
  return jenis === 'pagi' ? 'Silakan beristirahat. Aplikasi bisa dipakai mulai pukul 0' + jamKerja().mulai + '.00 WITA.' : 'Silakan beristirahat dan lanjutkan pekerjaan besok.';
}
/** Keluar otomatis (di luar jam / tidak sehat). Antrean kiriman tetap tersimpan di HP dan dikirim saat masuk lagi. */
function paksaKeluar(pesan) {
  if (S.sesi && navigator.onLine) panggil('logout', { token: S.sesi.token, kunciPerangkat: S.sesi.kunci }).catch(function () {});
  S.sesi = null; tulisLokal(KUNCI.sesi, null); S.data = null; tulisLokal(KUNCI.data, null);
  S.form = null; S.agenda = null; S.jenis = null; S.lembar = false; S.perluSiap = false; S.siap = null;
  S.istirahat = pesan; gambar();
}
function periksaJam() {
  if (!S.sesi || S.sesi.habis) return;
  var luar = diLuarJam(); if (luar) paksaKeluar(pesanIstirahat(luar));
}

/* ---------- Server ---------- */
async function api(aksi, muatan) {
  if (!S.sesi || S.sesi.habis) throw galat('Silakan masuk lagi.', 'MASUK');
  var j = await panggil(aksi, Object.assign({}, muatan, { token: S.sesi.token }));
  if (!j.ok && j.kode === 'SESI_HABIS') {
    await perbaruiSesi();
    j = await panggil(aksi, Object.assign({}, muatan, { token: S.sesi.token }));
  }
  if (!j.ok) {
    if (/^Unknown action/.test(j.error || '')) throw galat('Script MOTAHA di server belum diperbarui ke versi ' + VERSI_SERVER_MIN + '. Hubungi admin.', 'VERSI');
    if (j.kode === 'DI_LUAR_JAM' || j.kode === 'TIDAK_SEHAT') { paksaKeluar(j.error); throw galat(j.error, j.kode); }
    if (j.kode === 'PERLU_KESIAPAN') { S.perluSiap = true; gambar(); }
    throw galat(j.error || 'Permintaan ditolak server.', j.kode || 'DITOLAK');
  }
  return j;
}
async function perbaruiSesi() {
  var j = await panggil('masukPerangkat', { kunciPerangkat: S.sesi.kunci });
  if (!j.ok) {
    if (j.kode === 'DI_LUAR_JAM') { paksaKeluar(j.error); throw galat(j.error, j.kode); }
    S.sesi.habis = true; tulisLokal(KUNCI.sesi, S.sesi);
    throw galat(j.error || 'Silakan masuk lagi.', 'MASUK');
  }
  S.sesi.token = j.token; S.sesi.pengguna = j.pengguna; tulisLokal(KUNCI.sesi, S.sesi);
}
async function muatData(diam) {
  if (S.memuatData || !navigator.onLine || !S.sesi || S.sesi.habis) return;
  S.memuatData = true; if (!diam) gambar();
  try {
    var d = await api('dataPbpd');
    S.data = d; S.perluSiap = false; tulisLokal(KUNCI.data, d);
    // Agenda yang sudah dikirim & kini tercatat di server tidak perlu ditandai lagi.
    Object.keys(S.terkirim).forEach(function (a) { if (!d.wo.some(function (w) { return w.agenda === a; })) delete S.terkirim[a]; });
    tulisLokal(KUNCI.terkirim, S.terkirim);
  } catch (e) {
    if (e.kode !== 'PERLU_KESIAPAN' && e.kode !== 'DI_LUAR_JAM' && e.kode !== 'TIDAK_SEHAT' && (!diam || e.kode === 'VERSI' || e.kode === 'MASUK')) S.pesan = { jenis: 'galat', teks: e.message };
  } finally { S.memuatData = false; gambar(); }
}

/* ---------- Antrean kiriman ---------- */
async function muatAntrean() {
  try { S.antrean = (await DB.semua()).sort(function (a, b) { return a.dibuat < b.dibuat ? -1 : 1; }); }
  catch (e) { S.antrean = []; S.pesan = { jenis: 'galat', teks: 'Penyimpanan HP tidak bisa dibuka: ' + e.message }; }
}
async function kirimAntrean() {
  if (S.mengirim || !navigator.onLine || !S.sesi || S.sesi.habis || S.perluSiap) return;
  var tunggu = S.antrean.filter(function (x) { return x.status !== 'ditolak'; });
  if (!tunggu.length) return;
  S.mengirim = true; gambar();
  var terkirim = 0;
  try {
    for (var i = 0; i < tunggu.length; i++) {
      var item = tunggu[i];
      try {
        await api(item.aksi, item.muatan);
        await DB.hapus(item.idAntre); terkirim++;
      } catch (e) {
        if (e.kode === 'SUDAH_EKSEKUSI') { await DB.hapus(item.idAntre); terkirim++; continue; }
        if (['JARINGAN', 'SERVER', 'MASUK', 'VERSI', 'DI_LUAR_JAM', 'TIDAK_SEHAT', 'PERLU_KESIAPAN'].indexOf(e.kode) !== -1) {
          item.pesan = e.message; item.percobaan = (item.percobaan || 0) + 1; await DB.simpan(item); break;
        }
        item.status = 'ditolak'; item.pesan = e.message; await DB.simpan(item);
        delete S.terkirim[item.muatan.agenda]; tulisLokal(KUNCI.terkirim, S.terkirim);
      }
    }
  } finally {
    S.mengirim = false;
    await muatAntrean();
    if (terkirim) { toast(terkirim + ' laporan terkirim ke MOTAHA.'); muatData(true); }
    gambar();
  }
}

/* ---------- Foto (cap waktu & koordinat) ---------- */
async function siapkanFoto(berkas, label) {
  if (!berkas || !/^image\//.test(berkas.type)) throw new Error('Berkas harus berupa gambar.');
  var dipilih = new Date(), mintaLokasi = lokasiHp(12000);
  var buf = await bacaBerkas(berkas);
  var koorExif = koordinatDariExif(buf), waktuExif = waktuDariExif(buf), akurasiExif = koorExif ? akurasiDariExif(buf) : null;
  var waktu = waktuExif ? new Date(waktuExif) : dipilih; if (isNaN(waktu)) waktu = dipilih;
  var baru = !waktuExif || Math.abs(dipilih - waktu) <= 10 * 60000;
  if (!baru) throw new Error('Foto harus baru diambil (bukan foto lama dari galeri).');
  var koordinat = koorExif, akurasi = koorExif ? akurasiExif : null;
  if (!koordinat) { var l = await mintaLokasi; if (l) { koordinat = l.koordinat; akurasi = l.akurasi; } }
  var img = await muatGambar(berkas);
  var maks = 1280, s = Math.min(1, maks / Math.max(img.naturalWidth, img.naturalHeight));
  var c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  gambarCap(c, [
    { teks: teksCapWaktu(waktu), tebal: true },
    { teks: koordinat ? koordinat + (akurasi !== null ? '  ±' + akurasi + ' m' : '') : 'Koordinat tidak tersedia', warna: koordinat ? '#FFFFFF' : '#F2C76A' },
    { teks: label, tebal: true },
    { teks: 'MOTAHA PB/PD Kolut · ULP Kolaka Utara', warna: '#B9CCDD' }
  ]);
  var data = c.toDataURL('image/jpeg', 0.78);
  return { mime: 'image/jpeg', data: data, koordinat: koordinat, akurasi: akurasi, waktu: waktu.toISOString(), kb: Math.round(data.length * 0.75 / 1024) };
}
function htmlSlotFoto(id, label, foto, wajib, depan) {
  return '<label class="slot-foto' + (foto ? ' ada' : '') + '" for="' + id + '"><input id="' + id + '" type="file" accept="image/*" capture="' + (depan ? 'user' : 'environment') + '">' +
    (foto ? '<img src="' + foto.data + '" alt="' + esc(label) + '">' : IKON.kamera) + '<small>' + esc(label) + (wajib ? ' *' : '') + '</small></label>';
}
function pasangSlotFoto(id, label, saatSiap) {
  var inp = document.getElementById(id); if (!inp) return;
  inp.onchange = function () {
    var berkas = inp.files && inp.files[0]; if (!berkas) return;
    toast('Memproses foto…');
    siapkanFoto(berkas, label).then(saatSiap).catch(function (e) { toast(e.message); }).then(function () { inp.value = ''; });
  };
}

/* ---------- GPS: akurasi wajib ≤ AKURASI_MAKS meter ---------- */
function cariLokasiAkurat(batasMs, saatProses) {
  return new Promise(function (ok, gagal) {
    if (!navigator.geolocation) { gagal(new Error('HP ini tidak mendukung lokasi.')); return; }
    var terbaik = null, selesai = false, id = null, jam = null;
    var akhiri = function (g) { if (selesai) return; selesai = true; clearTimeout(jam); if (id !== null) navigator.geolocation.clearWatch(id); if (g) gagal(g); else ok(terbaik); };
    jam = setTimeout(function () {
      akhiri(new Error(terbaik ? 'Akurasi GPS terbaik ±' + terbaik.akurasi + ' m, belum ≤ ' + AKURASI_MAKS + ' m. Pindah ke tempat terbuka lalu coba lagi.' : 'Lokasi belum didapat. Pastikan GPS aktif.'));
    }, batasMs);
    id = navigator.geolocation.watchPosition(function (p) {
      var a = Math.round(p.coords.accuracy);
      if (!terbaik || a < terbaik.akurasi) terbaik = { koordinat: p.coords.latitude.toFixed(6) + ', ' + p.coords.longitude.toFixed(6), akurasi: a };
      if (saatProses) saatProses(a, terbaik.akurasi);
      if (terbaik.akurasi <= AKURASI_MAKS) akhiri(null);
    }, function (e) { if (e.code === 1) akhiri(new Error('Izin lokasi ditolak. Aktifkan di pengaturan HP.')); }, { enableHighAccuracy: true, timeout: batasMs, maximumAge: 0 });
  });
}
function jarakMeter(a, b) {
  if (!koordinatSah(a) || !koordinatSah(b)) return null;
  var p = a.split(',').map(parseFloat), q = b.split(',').map(parseFloat), R = 6371000, r = Math.PI / 180;
  var dLat = (q[0] - p[0]) * r, dLon = (q[1] - p[1]) * r;
  var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
function teksJarak(m) { return m === null ? '' : m < 1000 ? m + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km'; }
function urlArah(koor) { return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(koor.replace(/\s+/g, '')) + '&travelmode=driving'; }

/* ---------- Tampilan umum ---------- */
function angka(n) { return (+n || 0).toLocaleString('id-ID'); }
function kelasDurasi(h) { var b = (S.data && S.data.batas) || { merah: 14, oranye: 7 }; return h > b.merah ? 'd-merah' : h >= b.oranye ? 'd-oranye' : 'd-biru'; }
function htmlDurasi(h) { return '<span class="durasi ' + kelasDurasi(h) + '"><b>' + angka(h) + '</b><small>hari</small></span>'; }
function woAktif() { return ((S.data && S.data.wo) || []).filter(function (w) { return !S.terkirim[w.agenda]; }); }
function cariWo(a) { return ((S.data && S.data.wo) || []).filter(function (w) { return w.agenda === a; })[0] || null; }

function gambar() {
  var akar = $('#aplikasi');
  if (!S.api) { akar.innerHTML = htmlAturApi(); pasangAturApi(); return; }
  if (S.istirahat && !S.sesi) { akar.innerHTML = htmlIstirahat(); pasangIstirahat(); return; }
  if (!S.sesi || S.sesi.habis) { akar.innerHTML = htmlMasuk(); pasangMasuk(); return; }
  if (S.perluSiap) { akar.innerHTML = htmlKepala() + '<main id="isi">' + htmlKesiapan() + '</main>'; pasangKepala(); pasangKesiapan(); return; }
  akar.innerHTML = htmlKepala() + '<main id="isi"></main>' +
    '<nav class="nav" aria-label="Menu utama"><div class="nav-isi">' + tombolNav('wo', 'WO PB/PD', IKON.wo, 0) + tombolNav('peta', 'Peta', IKON.peta, 0) +
    tombolNav('lap', 'Laporan', IKON.lap, 0) + tombolNav('antre', 'Antrean', IKON.antre, S.antrean.length) + '</div></nav>' + (S.lembar ? htmlMenu() : '');
  pasangKepala();
  Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (b) {
    b.onclick = function () { S.pesan = null; var t = b.getAttribute('data-tab'); if (S.tab === t) { S.jenis = null; S.agenda = null; S.form = null; } S.tab = t; gambar(); window.scrollTo(0, 0); };
  });
  if (S.lembar) pasangMenu();
  var isi = $('#isi');
  if (!S.data) {
    isi.innerHTML = htmlPesan() + '<div class="panel"><p class="catatan">' + (S.memuatData ? '<span class="putar"></span> Memuat WO…' : navigator.onLine ? 'Data WO belum dimuat.' : 'Sedang offline — WO dimuat setelah ada sinyal.') + '</p></div>';
    return;
  }
  if (S.tab === 'wo') { if (S.form) gambarForm(isi); else if (S.agenda) gambarDetail(isi); else if (S.jenis) gambarDaftar(isi); else gambarWo(isi); }
  else if (S.tab === 'peta') gambarPeta(isi);
  else if (S.tab === 'lap') gambarLaporan(isi);
  else gambarAntrean(isi);
}
function htmlKepala() {
  var py = (S.sesi && S.sesi.pengguna) || {}, v = S.data && S.data.pengguna ? S.data.pengguna.vendor : '';
  var info = S.mengirim ? 'Mengirim…' : S.memuatData ? 'Memperbarui data…' : esc((py.nama || py.username || '') + (v && v !== py.nama ? ' · ' + v : ''));
  return '<header class="kepala"><div class="kepala-isi"><img src="ikon-192.png" alt=""><div class="kepala-judul"><b>PB/PD Kolut</b><small>' + info + '</small></div>' +
    '<span class="jaringan' + (navigator.onLine ? '' : ' mati') + '">' + (navigator.onLine ? 'Online' : 'Offline') + '</span>' +
    '<button class="tombol-ikon" id="buka-menu" aria-label="Menu akun">' + IKON.menu + '</button></div></header>';
}
function pasangKepala() { var b = $('#buka-menu'); if (b) b.onclick = function () { S.lembar = true; gambar(); }; }
function tombolNav(kunci, label, ikon, lencana) {
  return '<button data-tab="' + kunci + '"' + (S.tab === kunci ? ' aria-current="page"' : '') + '>' + ikon + label +
    (lencana ? '<span class="lencana" aria-label="' + lencana + ' belum terkirim">' + lencana + '</span>' : '') + '</button>';
}
function htmlMenu() {
  var py = S.sesi.pengguna || {};
  return '<div class="lembar-latar" id="latar"><div class="lembar" role="dialog" aria-label="Menu akun">' +
    '<b>' + esc(py.nama || py.username) + '</b><p class="catatan">' + esc(py.username) + (S.data ? ' · data ' + esc(jamTampil(S.data.diambil)) : '') + ' · versi ' + VERSI_PWA +
    (dibatasi() ? ' · jam kerja 0' + jamKerja().mulai + '.00–' + jamKerja().selesai + '.00 WITA' : '') + '</p>' +
    '<button class="tombol" id="m-data">Perbarui data WO</button>' +
    (S.pasang ? '<button class="tombol" id="m-pasang">Pasang aplikasi di layar utama</button>' : '') +
    '<button class="tombol" id="m-tema">Tema: ' + ({ light: 'Terang', dark: 'Gelap' }[bacaLokal(KUNCI.tema)] || 'Ikuti HP') + '</button>' +
    '<button class="tombol tombol-bahaya" id="m-keluar">Keluar</button><button class="tombol" id="m-tutup">Tutup</button></div></div>';
}
function pasangMenu() {
  var tutup = function () { S.lembar = false; gambar(); };
  $('#latar').onclick = function (e) { if (e.target.id === 'latar') tutup(); };
  $('#m-tutup').onclick = tutup;
  $('#m-data').onclick = function () { S.lembar = false; if (!navigator.onLine) { toast('Sedang offline.'); gambar(); return; } muatData(); };
  if ($('#m-pasang')) $('#m-pasang').onclick = function () { S.pasang.prompt(); S.pasang = null; tutup(); };
  $('#m-tema').onclick = function () { var u = [null, 'light', 'dark'], k = bacaLokal(KUNCI.tema); tulisLokal(KUNCI.tema, u[(u.indexOf(k) + 1) % 3]); terapkanTema(); gambar(); };
  $('#m-keluar').onclick = function () {
    var n = S.antrean.length;
    if (!confirm(n ? 'Masih ada ' + n + ' laporan belum terkirim. Laporan tetap tersimpan di HP dan dikirim setelah masuk lagi. Keluar?' : 'Keluar dari aplikasi?')) return;
    if (navigator.onLine) panggil('logout', { token: S.sesi.token, kunciPerangkat: S.sesi.kunci }).catch(function () {});
    S.sesi = null; tulisLokal(KUNCI.sesi, null); S.lembar = false; gambar();
  };
}
function terapkanTema() { var t = bacaLokal(KUNCI.tema); if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme'); }
function jamTampil(iso) { var d = new Date(iso); return isNaN(d) ? '' : tglTampil(iso.slice(0, 10)) + ' ' + ('0' + d.getHours()).slice(-2) + '.' + ('0' + d.getMinutes()).slice(-2); }

/* ---------- Alamat server, masuk, istirahat ---------- */
function htmlLogo() { return '<div class="masuk-logo"><img src="ikon-192.png" alt=""><div><b>PB/PD Kolut</b><small>Pemasangan PB/PD · PLN ULP Kolaka Utara</small></div></div>'; }
function htmlAturApi() {
  return '<div class="masuk">' + htmlLogo() + '<div class="panel"><h1>Hubungkan ke MOTAHA</h1><p class="sub">Tempel alamat Web App MOTAHA (dari admin), berakhiran <b>/exec</b>.</p>' + htmlPesan() +
    '<form id="f-api"><div class="medan"><label for="api">Alamat Web App</label><input id="api" type="url" inputmode="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec" required></div>' +
    '<button class="tombol-utama" type="submit">Simpan</button></form></div></div>';
}
function pasangAturApi() {
  $('#f-api').onsubmit = function (e) {
    e.preventDefault(); var v = $('#api').value.trim();
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(v)) { S.pesan = { jenis: 'galat', teks: 'Alamat harus berbentuk https://script.google.com/macros/s/…/exec' }; gambar(); return; }
    S.api = v; tulisLokal(KUNCI.api, v); S.pesan = null; gambar();
  };
}
function htmlIstirahat() {
  return '<div class="masuk">' + htmlLogo() + '<div class="panel istirahat"><div class="istirahat-ikon" aria-hidden="true">☾</div><h1>Waktu istirahat</h1>' +
    '<p>' + esc(S.istirahat) + '</p><p class="catatan">Aplikasi PB/PD Kolut bisa dipakai pukul 06.00–18.00 WITA.' +
    (S.antrean.length ? ' <b>' + S.antrean.length + ' laporan</b> tersimpan di HP dan dikirim setelah masuk lagi.' : '') + '</p>' +
    '<button class="tombol" id="t-ke-masuk" style="width:100%;margin-top:12px">Ke halaman masuk</button></div></div>';
}
function pasangIstirahat() { $('#t-ke-masuk').onclick = function () { S.istirahat = null; gambar(); }; }
function htmlMasuk() {
  var habis = S.sesi && S.sesi.habis, userAwal = habis && S.sesi.pengguna ? S.sesi.pengguna.username : (bacaLokal(KUNCI.user) || ''), simpan = bacaLokal(KUNCI.simpanSandi) !== false;
  return '<div class="masuk">' + htmlLogo() + '<div class="panel"><h1>Masuk</h1><p class="sub">Akun petugas PB/PD dari admin MOTAHA. Jam kerja aplikasi 06.00–18.00 WITA.</p>' +
    (habis ? '<div class="pesan pesan-info">Masa masuk di HP ini sudah habis. Masuk lagi untuk melanjutkan.</div>' : '') + htmlPesan() +
    '<form id="f-masuk"><div class="medan"><label for="u">Username</label><input id="u" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" value="' + esc(userAwal) + '" required></div>' +
    '<div class="medan"><label for="p">Password</label><div class="isian-sandi"><input id="p" type="password" autocomplete="current-password" required>' +
    '<button type="button" class="lihat-sandi" id="lihat-sandi" aria-label="Tampilkan password" aria-pressed="false">' + IKON_MATA + '</button></div></div>' +
    '<label class="simpan-sandi"><input type="checkbox" id="simpan-sandi"' + (simpan ? ' checked' : '') + '><span>Simpan password di HP ini</span></label>' +
    '<button class="tombol-utama" type="submit" id="t-masuk">Masuk</button></form></div>' +
    (navigator.onLine ? '' : '<p class="catatan">Sedang offline — masuk butuh sinyal.</p>') +
    '<p class="catatan" style="margin-top:14px">Versi ' + VERSI_PWA + ' · <a href="#" id="ganti-api">Ganti alamat server</a></p></div>';
}
function pasangMasuk() {
  $('#ganti-api').onclick = function (e) { e.preventDefault(); if (S.antrean.length && !confirm('Masih ada laporan belum terkirim. Tetap ganti alamat server?')) return; S.api = ''; tulisLokal(KUNCI.api, null); gambar(); };
  $('#lihat-sandi').onclick = function () { var p = $('#p'), l = p.type === 'password'; p.type = l ? 'text' : 'password'; this.setAttribute('aria-pressed', l ? 'true' : 'false'); p.focus(); };
  if (bisaSimpanSandi() && $('#simpan-sandi').checked && !$('#p').value && navigator.credentials.get) {
    navigator.credentials.get({ password: true, mediation: 'optional' }).then(function (c) { if (c && c.password && $('#p') && !$('#p').value) { $('#u').value = c.id; $('#p').value = c.password; } }).catch(function () {});
  }
  if ($('#u').value) $('#p').focus();
  $('#f-masuk').onsubmit = async function (e) {
    e.preventDefault();
    var t = $('#t-masuk'); t.disabled = true; t.innerHTML = '<span class="putar"></span> Masuk…';
    var user = $('#u').value.trim(), sandi = $('#p').value, simpan = $('#simpan-sandi').checked;
    try {
      var j = await panggil('login', { username: user, password: sandi, perangkat: true, aplikasi: 'pbpd' });
      if (!j.ok && j.kode === 'DI_LUAR_JAM') { S.istirahat = j.error; S.pesan = null; gambar(); return; }
      if (!j.ok) throw galat(j.error || 'Gagal masuk.');
      if (j.pengguna && j.pengguna.wajibGanti) throw galat('Akun ini wajib mengganti password dulu. Hubungi admin MOTAHA.');
      if (!j.kunciPerangkat) throw galat('Script MOTAHA di server belum diperbarui ke versi ' + VERSI_SERVER_MIN + '. Hubungi admin.');
      S.sesi = { token: j.token, kunci: j.kunciPerangkat, pengguna: j.pengguna }; tulisLokal(KUNCI.sesi, S.sesi); S.pesan = null; S.istirahat = null;
      tulisLokal(KUNCI.user, user.toLowerCase()); tulisLokal(KUNCI.simpanSandi, simpan);
      if (simpan && bisaSimpanSandi()) { try { navigator.credentials.store(new PasswordCredential({ id: user, password: sandi, name: (j.pengguna && j.pengguna.nama) || user })).catch(function () {}); } catch (e2) { /* abaikan */ } }
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
      S.tab = 'wo'; gambar(); await muatData(); kirimAntrean();
    } catch (err) { var u = $('#u').value; S.pesan = { jenis: 'galat', teks: err.message }; gambar(); $('#u').value = u; $('#p').focus(); }
  };
}

/* ---------- Kesiapan kerja harian ---------- */
function htmlKesiapan() {
  var k = S.siap || (S.siap = { sehat: null, foto: null, mengirim: false });
  return '<h1>Kesiapan kerja hari ini</h1><p class="sub">' + esc(tglTampil(tanggalWita())) + ' · wajib diisi sebelum membuka WO</p>' + htmlPesan() +
    '<div class="panel"><div class="medan"><span class="label">Kondisi hari ini sehat? <span class="wajib">*</span></span>' +
    '<div class="pilih-dua"><button type="button" class="pilihan' + (k.sehat === true ? ' aktif-ya' : '') + '" data-sehat="1">✓ Sehat</button>' +
    '<button type="button" class="pilihan' + (k.sehat === false ? ' aktif-tidak' : '') + '" data-sehat="0">✕ Tidak sehat</button></div></div>' +
    (k.sehat === true ? '<div class="medan"><span class="label">Foto memakai APD lengkap <span class="wajib">*</span></span>' +
      '<p class="catatan">Helm, rompi, sarung tangan, sepatu safety, dan body harness bila memanjat. Foto seluruh badan.</p>' +
      htmlSlotFoto('f-apd', 'Foto APD lengkap', k.foto, true, false).replace('slot-foto', 'slot-foto slot-besar') + '</div>' : '') +
    (k.sehat === false ? '<div class="pesan pesan-info">Bila tidak sehat, jangan bekerja hari ini. Kondisi dicatat dan aplikasi keluar otomatis — silakan beristirahat dan lapor ke atasan.</div>' : '') +
    '<button class="tombol-utama" id="t-siap"' + (k.sehat === null || (k.sehat && !k.foto) || k.mengirim ? ' disabled' : '') + '>' + (k.mengirim ? '<span class="putar"></span> Mengirim…' : k.sehat === false ? 'Kirim & istirahat' : 'Kirim & mulai bekerja') + '</button></div>';
}
function pasangKesiapan() {
  Array.prototype.forEach.call(document.querySelectorAll('[data-sehat]'), function (b) { b.onclick = function () { S.siap.sehat = b.getAttribute('data-sehat') === '1'; gambar(); }; });
  pasangSlotFoto('f-apd', 'Kesiapan · APD lengkap', function (f) { S.siap.foto = f; gambar(); });
  var t = $('#t-siap');
  if (t) t.onclick = async function () {
    var k = S.siap; if (!navigator.onLine) { toast('Kesiapan perlu sinyal untuk dikirim.'); return; }
    k.mengirim = true; gambar();
    try {
      var h = await api('simpanKesiapanPbpd', { sehat: k.sehat, fotoApd: k.sehat ? k.foto : null, koordinat: k.foto ? k.foto.koordinat : '', akurasi: k.foto ? k.foto.akurasi : '' });
      S.siap = null;
      if (!k.sehat) { paksaKeluar(h.pesan); return; }
      S.perluSiap = false; S.pesan = { jenis: 'ok', teks: h.pesan }; await muatData(); kirimAntrean();
    } catch (e) { k.mengirim = false; if (S.sesi) { S.pesan = { jenis: 'galat', teks: e.message }; gambar(); } }
  };
}

/* ---------- WO PB/PD ---------- */
function kelompokJenis() {
  var o = {};
  woAktif().forEach(function (w) { var j = w.jenis || 'Lainnya'; (o[j] = o[j] || []).push(w); });
  return Object.keys(o).map(function (j) { return { jenis: j, wo: o[j], maks: Math.max.apply(null, o[j].map(function (w) { return w.durasi || 0; })) }; })
    .sort(function (a, b) { return b.maks - a.maks; });
}
function gambarWo(isi) {
  var wo = woAktif(), b = S.data.batas, lewat = wo.filter(function (w) { return w.durasi > b.merah; }).length;
  var awalBulan = tanggalWita().slice(0, 8) + '01', pasangBulan = (S.data.selesai || []).filter(function (x) { return x.p >= awalBulan; }).length;
  isi.innerHTML = htmlPesan() + '<h1>WO PB/PD</h1><p class="sub">Material sudah diterima · belum lapor terpasang</p>' +
    '<div class="ringkas"><div><small>Total WO</small><b>' + angka(wo.length) + '</b></div><div class="merah"><small>&gt; ' + b.merah + ' hari</small><b>' + angka(lewat) + '</b></div>' +
    '<div class="hijau"><small>Terpasang bln ini</small><b>' + angka(pasangBulan) + '</b></div></div>' +
    (S.antrean.length ? '<div class="pesan pesan-info"><b>' + S.antrean.length + ' laporan</b> menunggu terkirim — lihat menu Antrean.</div>' : '') +
    '<h2 class="judul-bagian">Per jenis transaksi <small>· diurutkan dari durasi terlama</small></h2>' +
    (wo.length ? kelompokJenis().map(function (g) {
      var t = g.wo[0];
      return '<button class="baris" data-jenis="' + esc(g.jenis) + '">' + htmlDurasi(g.maks) + '<span class="teks"><b>' + esc(g.jenis) + '</b><small>terlama: ' + esc(t.nama) + '</small></span>' +
        '<span class="jml"><b>' + angka(g.wo.length) + '</b>WO ›</span></button>';
    }).join('') : '<div class="kosong-daftar">Tidak ada WO yang menunggu. 👍</div>') +
    '<p class="catatan">Durasi = hari sejak material keluar dari gudang. Merah &gt; ' + b.merah + ' hari, oranye ' + b.oranye + '–' + b.merah + ' hari.' +
    (S.data.semuaVendor ? ' Akun ini melihat semua vendor.' : '') + '</p>';
  Array.prototype.forEach.call(isi.querySelectorAll('[data-jenis]'), function (el) { el.onclick = function () { S.pesan = null; S.jenis = el.getAttribute('data-jenis'); gambar(); window.scrollTo(0, 0); }; });
}
function gambarDaftar(isi) {
  var g = kelompokJenis().filter(function (x) { return x.jenis === S.jenis; })[0];
  if (!g) { S.jenis = null; gambarWo(isi); return; }
  isi.innerHTML = '<button class="kembali" id="kembali">‹ WO PB/PD</button><h1>' + esc(g.jenis) + '</h1><p class="sub">' + angka(g.wo.length) + ' WO · urut durasi terlama</p>' +
    g.wo.map(function (w) {
      return '<button class="baris" data-agenda="' + esc(w.agenda) + '">' + htmlDurasi(w.durasi) + '<span class="teks"><b>' + esc(w.nama || '—') + '</b><small>' + esc(w.agenda) + ' · ' + esc(w.alamat) + '</small></span>' +
        '<span class="tag">' + esc(w.status) + '</span></button>';
    }).join('');
  $('#kembali').onclick = function () { S.pesan = null; S.jenis = null; gambar(); };
  Array.prototype.forEach.call(isi.querySelectorAll('[data-agenda]'), function (el) { el.onclick = function () { S.pesan = null; S.agenda = el.getAttribute('data-agenda'); gambar(); window.scrollTo(0, 0); }; });
}
function htmlInfoAgenda(w) {
  var baris = function (l, v) { return v ? '<dt>' + l + '</dt><dd>' + v + '</dd>' : ''; };
  return '<div class="panel"><dl class="rinci">' + baris('Jenis', esc(w.jenis) + (w.daya ? ' · ' + angka(w.daya) + ' VA' : '') + (w.tarif ? ' ' + esc(w.tarif) : '')) +
    baris('Daya lama', w.dayaLama ? angka(w.dayaLama) + ' VA ' + esc(w.tarifLama || '') : '') + baris('No. agenda', esc(w.agenda)) + baris('IDPEL', esc(w.idpel)) +
    baris('Alamat', esc(w.alamat)) + baris('No. HP', w.hp ? '<a href="tel:' + esc(w.hp.replace(/[^0-9+]/g, '')) + '">' + esc(w.hp) + '</a>' : '') +
    baris('Koordinat', w.koordinat ? esc(w.koordinat) + (w.ketKonf || w.konfPada ? '<small class="catatan" style="display:block">' + (w.konfPada ? 'dikonfirmasi ' + esc(tglTampil(w.konfPada)) : '') + (w.ketKonf ? ' · "' + esc(w.ketKonf) + '"' : '') + '</small>' : '') : '<span class="catatan">belum dikonfirmasi</span>') +
    baris('Status AP2T', esc(w.status)) + '</dl></div>' +
    '<div class="panel"><b>Material diterima · ' + esc(tglTampil(w.keluar)) + ' (' + angka(w.durasi) + ' hari)</b><dl class="rinci" style="margin-top:8px">' +
    (w.material.length ? w.material.map(function (m) { return '<dt>' + esc(m.nama) + '</dt><dd>' + angka(m.jumlah) + ' ' + esc(m.satuan || '') + (m.sr ? ' · SR' : '') + '</dd>'; }).join('') : '<dt>Rincian</dt><dd>—</dd>') +
    baris('Penerima', esc(w.penerima)) + '</dl></div>';
}
function gambarDetail(isi) {
  var w = cariWo(S.agenda);
  if (!w || S.terkirim[w.agenda]) { S.agenda = null; gambar(); return; }
  isi.innerHTML = '<button class="kembali" id="kembali">‹ ' + esc(S.jenis || 'WO PB/PD') + '</button><h1>' + esc(w.nama || '—') + '</h1><p class="sub">' + esc(w.agenda) + '</p>' + htmlInfoAgenda(w) +
    '<button class="tombol tombol-lebar" id="t-arah"' + (w.koordinat ? '' : ' disabled') + '>' + IKON.arah + ' Go to lokasi (Google Maps)</button>' +
    (w.koordinat ? '' : '<p class="catatan" style="margin:-4px 0 10px">Titik koordinat belum dikonfirmasi — Go to tidak tersedia.</p>') +
    '<button class="tombol-utama" id="t-lapor">✓ Lapor Terpasang</button>';
  $('#kembali').onclick = function () { S.pesan = null; S.agenda = null; gambar(); };
  if (w.koordinat) $('#t-arah').onclick = function () { window.open(urlArah(w.koordinat), '_blank', 'noopener'); };
  $('#t-lapor').onclick = async function () { S.pesan = null; await bukaForm(w.agenda); };
}

/* ---------- Lapor Terpasang ---------- */
async function bukaForm(a) {
  var d = null; try { d = await DB.ambil('form-' + a); } catch (e) { d = null; }
  S.form = d || { agenda: a, koordinat: '', akurasi: null, foto: {}, sr: '', ttd: null };
  S.agenda = a; gambar(); window.scrollTo(0, 0);
}
function simpanFormNanti() { if (S.form) DB.taruh('form-' + S.form.agenda, S.form).catch(function () {}); }
function gambarForm(isi) {
  var f = S.form, w = cariWo(f.agenda);
  if (!w) { S.form = null; gambar(); return; }
  var jarak = f.koordinat && w.koordinat ? jarakMeter(f.koordinat, w.koordinat) : null;
  var slot = [['rumah', 'Rumah tampak depan', true], ['kwh', 'kWh terpasang', true], ['sambungan', 'Sambungan', true], ['ba', 'BA Pemasangan', true]];
  if (w.wajibBongkar) slot.push(['bongkar', 'kWh lama dibongkar', true]);
  isi.innerHTML = '<button class="kembali" id="kembali">‹ Detail agenda</button><h1>Lapor Terpasang</h1><p class="sub">' + esc(w.nama) + ' · ' + esc(w.jenis) + ' · ' + esc(w.agenda) + '</p>' + htmlPesan() +
    '<div class="panel"><div class="medan"><span class="label">Titik koordinat terpasang <span class="wajib">*</span> <small class="catatan">akurasi wajib ≤ ' + AKURASI_MAKS + ' m</small></span>' +
    (f.koordinat ? '<div class="gps-ok"><b>' + esc(f.koordinat) + '</b><span>±' + f.akurasi + ' m ✓' + (jarak !== null ? ' · ' + teksJarak(jarak) + ' dari titik konfirmasi' : '') + '</span></div>' : '') +
    '<button class="tombol" id="t-gps" style="width:100%">' + IKON.peta + (f.koordinat ? ' Ambil ulang titik' : ' Ambil titik koordinat') + '</button>' +
    (jarak !== null && jarak > 100 ? '<p class="pesan pesan-info" style="margin:8px 0 0">Titik terpasang ' + teksJarak(jarak) + ' dari titik konfirmasi pelanggan. Pastikan Anda berada di rumah pelanggan yang benar.</p>' : '') + '</div>' +
    '<div class="medan"><span class="label">Foto <span class="wajib">*</span> <small class="catatan">kamera langsung, bercap waktu &amp; koordinat</small></span>' +
    '<div class="grid-foto">' + slot.map(function (s) { return htmlSlotFoto('f-' + s[0], s[1], f.foto[s[0]], s[2]); }).join('') + '</div></div>' +
    (w.adaSr ? '<div class="medan"><label for="i-sr">Panjang SR terpasang (meter) <span class="wajib">*</span></label><input id="i-sr" type="number" inputmode="decimal" min="0" step="any" value="' + esc(f.sr) + '">' +
      '<p class="catatan">Kabel SR yang keluar dari gudang: ' + angka(w.srKeluar) + ' m.</p></div>' : '') +
    '<div class="medan"><span class="label">Tanda tangan pelanggan <span class="wajib">*</span></span><div class="ttd"><canvas id="ttd" aria-label="Kotak tanda tangan pelanggan"></canvas>' +
    '<button type="button" class="tombol-teks ttd-hapus" id="ttd-hapus">Hapus</button><small>' + esc(w.nama) + '</small></div>' +
    '<p class="catatan">Minta pelanggan tanda tangan dengan jari di kotak ini.</p></div>' +
    '<button class="tombol-utama tombol-hijau" id="t-kirim">Kirim — Terpasang</button></div>';
  $('#kembali').onclick = function () { S.pesan = null; simpanFormNanti(); S.form = null; gambar(); };
  $('#t-gps').onclick = function () {
    var t = this; if (t.disabled) return; t.disabled = true; t.innerHTML = '<span class="putar"></span> Mencari lokasi…';
    cariLokasiAkurat(60000, function (a) { t.innerHTML = '<span class="putar"></span> GPS ±' + a + ' m (target ≤ ' + AKURASI_MAKS + ' m)…'; })
      .then(function (l) { f.koordinat = l.koordinat; f.akurasi = l.akurasi; simpanFormNanti(); gambar(); })
      .catch(function (e) { toast(e.message); gambar(); });
  };
  slot.forEach(function (s) { pasangSlotFoto('f-' + s[0], s[1] + ' · ' + w.agenda, function (x) { f.foto[s[0]] = x; simpanFormNanti(); gambar(); }); });
  var sr = $('#i-sr'); if (sr) sr.oninput = function () { f.sr = sr.value; simpanFormNanti(); };
  pasangTtd(f);
  $('#t-kirim').onclick = function () { kirimForm(w); };
}
function pasangTtd(f) {
  var c = $('#ttd'), r = c.getBoundingClientRect(), skala = window.devicePixelRatio || 1;
  c.width = Math.round(r.width * skala); c.height = Math.round(r.height * skala);
  var ctx = c.getContext('2d'); ctx.scale(skala, skala); ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#101820';
  if (f.ttd) { var img = new Image(); img.onload = function () { ctx.drawImage(img, 0, 0, r.width, r.height); }; img.src = f.ttd.data; }
  var gores = false, ada = !!f.ttd, titik = function (e) { var b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  c.onpointerdown = function (e) { e.preventDefault(); c.setPointerCapture(e.pointerId); gores = true; var p = titik(e); ctx.beginPath(); ctx.moveTo(p[0], p[1]); };
  c.onpointermove = function (e) { if (!gores) return; var p = titik(e); ctx.lineTo(p[0], p[1]); ctx.stroke(); ada = true; };
  c.onpointerup = c.onpointercancel = function () {
    if (!gores) return; gores = false;
    if (ada) {   // simpan sebagai PNG berlatar putih (terbaca di tema gelap & di Drive)
      var o = document.createElement('canvas'); o.width = c.width; o.height = c.height; var x = o.getContext('2d');
      x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0);
      f.ttd = { mime: 'image/png', data: o.toDataURL('image/png') }; simpanFormNanti();
    }
  };
  $('#ttd-hapus').onclick = function () { ctx.clearRect(0, 0, c.width, c.height); f.ttd = null; ada = false; simpanFormNanti(); };
}
async function kirimForm(w) {
  var f = S.form, sr = $('#i-sr') ? $('#i-sr').value.trim() : '';
  f.sr = sr;
  var kurang = !f.koordinat ? 'Ambil titik koordinat terpasang (akurasi ≤ ' + AKURASI_MAKS + ' m).' : !f.foto.rumah ? 'Foto rumah tampak depan belum ada.' : !f.foto.kwh ? 'Foto kWh terpasang belum ada.' :
    !f.foto.sambungan ? 'Foto sambungan belum ada.' : !f.foto.ba ? 'Foto BA pemasangan belum ada.' : w.wajibBongkar && !f.foto.bongkar ? 'Foto kWh lama yang dibongkar belum ada.' :
    w.adaSr && !(parseFloat(sr.replace(',', '.')) > 0) ? 'Isi panjang SR terpasang.' : !f.ttd ? 'Tanda tangan pelanggan belum ada.' : '';
  if (kurang) { S.pesan = { jenis: 'galat', teks: kurang }; gambar(); window.scrollTo(0, 0); return; }
  if (!confirm('Kirim laporan terpasang untuk ' + w.nama + '?')) return;
  var item = { idAntre: 'P' + Date.now().toString(36) + hex(3), aksi: 'simpanPasangPbpd', dibuat: new Date().toISOString(), judul: w.nama + ' · ' + w.jenis,
    muatan: { idKlien: hex(8), agenda: w.agenda, koordinat: f.koordinat, akurasi: f.akurasi, sr: w.adaSr ? parseFloat(sr.replace(',', '.')) : '', waktu: new Date().toISOString(), foto: f.foto, ttd: f.ttd } };
  try { await DB.simpan(item); } catch (e) { S.pesan = { jenis: 'galat', teks: 'Gagal menyimpan di HP: ' + e.message }; gambar(); return; }
  DB.taruh('form-' + w.agenda, null).catch(function () {});
  S.terkirim[w.agenda] = 1; tulisLokal(KUNCI.terkirim, S.terkirim);
  S.form = null; S.agenda = null; S.pesan = { jenis: 'ok', teks: 'Laporan ' + w.nama + ' disimpan' + (navigator.onLine ? ' dan sedang dikirim.' : ' di HP — dikirim saat ada sinyal.') };
  await muatAntrean(); gambar(); window.scrollTo(0, 0); kirimAntrean();
}

/* ---------- Peta ---------- */
function gambarPeta(isi) {
  var wo = woAktif(), jenis = [];
  wo.forEach(function (w) { if (jenis.indexOf(w.jenis) === -1) jenis.push(w.jenis); });
  var tampil = wo.filter(function (w) { return !S.saringPeta || w.jenis === S.saringPeta; }), bertitik = tampil.filter(function (w) { return w.koordinat; });
  isi.innerHTML = '<h1>Peta WO</h1><p class="sub">' + angka(bertitik.length) + ' titik terkonfirmasi' + (tampil.length - bertitik.length ? ' · ' + angka(tampil.length - bertitik.length) + ' tanpa koordinat' : '') + '</p>' +
    '<div class="cip-baris"><button class="cip' + (!S.saringPeta ? ' aktif' : '') + '" data-saring="">Semua</button>' + jenis.map(function (j) { return '<button class="cip' + (S.saringPeta === j ? ' aktif' : '') + '" data-saring="' + esc(j) + '">' + esc(j) + '</button>'; }).join('') + '</div>' +
    '<div class="peta-wo"><div id="peta"></div><div id="peta-kartu" class="peta-kartu" hidden></div></div>' +
    '<p class="catatan"><span class="titik d-merah"></span>&gt; ' + S.data.batas.merah + ' hari · <span class="titik d-oranye"></span>' + S.data.batas.oranye + '–' + S.data.batas.merah + ' hari · <span class="titik d-biru"></span>&lt; ' + S.data.batas.oranye + ' hari · titik biru berlingkar = posisi Anda</p>';
  Array.prototype.forEach.call(isi.querySelectorAll('[data-saring]'), function (b) { b.onclick = function () { S.saringPeta = b.getAttribute('data-saring'); gambar(); }; });
  muatLeafletHp().then(function (L) {
    var el = $('#peta'); if (!el) return;
    var peta = L.map(el, { zoomControl: true }).setView([-3.35, 121.0], 10);
    var lapisan = { 'Peta': L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }),
      'Satelit': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Citra © Esri' }) };
    lapisan.Peta.addTo(peta); L.control.layers(lapisan, null, { position: 'topright' }).addTo(peta);
    var warna = { 'd-merah': '#D92D20', 'd-oranye': '#F79009', 'd-biru': '#1667B0' }, batas = [];
    bertitik.forEach(function (w) {
      var p = w.koordinat.split(',').map(parseFloat); batas.push(p);
      L.circleMarker(p, { radius: 9, weight: 2, color: '#fff', fillColor: warna[kelasDurasi(w.durasi)], fillOpacity: 1 }).addTo(peta).on('click', function () { kartuPeta(w); });
    });
    if (batas.length) peta.fitBounds(batas, { padding: [30, 30], maxZoom: 15 });
    if (navigator.geolocation) navigator.geolocation.getCurrentPosition(function (p) {
      if (!$('#peta')) return; S.posisi = p.coords.latitude.toFixed(6) + ', ' + p.coords.longitude.toFixed(6);
      L.circle([p.coords.latitude, p.coords.longitude], { radius: Math.max(15, p.coords.accuracy), weight: 1, color: '#1667B0', fillOpacity: 0.12, interactive: false }).addTo(peta);
      L.circleMarker([p.coords.latitude, p.coords.longitude], { radius: 6, weight: 3, color: '#fff', fillColor: '#1667B0', fillOpacity: 1, interactive: false }).addTo(peta);
    }, function () {}, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    setTimeout(function () { peta.invalidateSize(); }, 60);
  }).catch(function (e) { var el = $('#peta'); if (el) el.innerHTML = '<p class="catatan" style="padding:16px">' + esc(e.message) + '</p>'; });
}
function kartuPeta(w) {
  var k = $('#peta-kartu'); if (!k) return;
  var j = S.posisi ? jarakMeter(S.posisi, w.koordinat) : null;
  k.hidden = false;
  k.innerHTML = '<div class="baris-kartu">' + htmlDurasi(w.durasi) + '<span class="teks"><b>' + esc(w.nama) + '</b><small>' + esc(w.jenis) + ' · ' + esc(w.alamat) + (j !== null ? ' · ' + teksJarak(j) : '') + '</small></span>' +
    '<button class="tombol-ikon-kecil" id="pk-tutup" aria-label="Tutup">✕</button></div>' +
    '<div class="dua-tombol"><button class="tombol" id="pk-detail">Detail</button><button class="tombol-utama" id="pk-arah">' + IKON.arah + ' Go to</button></div>';
  $('#pk-tutup').onclick = function () { k.hidden = true; };
  $('#pk-arah').onclick = function () { window.open(urlArah(w.koordinat), '_blank', 'noopener'); };
  $('#pk-detail').onclick = function () { S.tab = 'wo'; S.jenis = w.jenis; S.agenda = w.agenda; gambar(); window.scrollTo(0, 0); };
}

/* ---------- Laporan ---------- */
function awalPeriode(p) {
  var t = tanggalWita();
  if (p === 'tahun') return t.slice(0, 4) + '-01-01';
  if (p === 'bulan') return t.slice(0, 8) + '01';
  var d = new Date(t + 'T00:00:00Z'), w = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - w); return d.toISOString().slice(0, 10);
}
function rekapLaporan() {
  var awal = awalPeriode(S.periode), per = {}, isi = function (j) { return per[j] = per[j] || { jenis: j, pasang: 0, belum: 0 }; };
  var pasang = (S.data.selesai || []).filter(function (x) { return x.p >= awal || x.k >= awal; });
  pasang.forEach(function (x) { isi(x.j || 'Lainnya').pasang++; });
  var belum = woAktif().filter(function (w) { return w.keluar >= awal; });
  belum.forEach(function (w) { isi(w.jenis || 'Lainnya').belum++; });
  var lama = pasang.filter(function (x) { return x.h !== null && x.h !== undefined; });
  return { awal: awal, baris: Object.keys(per).map(function (k) { return per[k]; }).sort(function (a, b) { return (b.pasang + b.belum) - (a.pasang + a.belum); }),
    pasang: pasang.length, belum: belum.length, rata: lama.length ? lama.reduce(function (s, x) { return s + x.h; }, 0) / lama.length : null,
    terakhir: pasang.filter(function (x) { return x.p; }).sort(function (a, b) { return a.p < b.p ? 1 : -1; }).slice(0, 5), sisa: woAktif().length };
}
function gambarLaporan(isi) {
  var r = rekapLaporan(), tot = r.pasang + r.belum, pct = tot ? Math.round(r.pasang / tot * 100) : 0;
  var cip = function (k, l) { return '<button class="cip' + (S.periode === k ? ' aktif' : '') + '" data-periode="' + k + '">' + l + '</button>'; };
  isi.innerHTML = '<h1>Laporan WO</h1><p class="sub">Material keluar sejak ' + esc(tglTampil(r.awal)) + (S.data.semuaVendor ? ' · semua vendor' : ' · ' + esc(S.data.pengguna.vendor)) + '</p>' +
    '<div class="cip-baris">' + cip('minggu', 'Minggu ini') + cip('bulan', 'Bulan ini') + cip('tahun', 'Tahun ini') + '</div>' +
    '<div class="ringkas"><div><small>WO diterima</small><b>' + angka(tot) + '</b></div><div class="hijau"><small>Terpasang</small><b>' + angka(r.pasang) + '</b></div><div class="merah"><small>Belum</small><b>' + angka(r.belum) + '</b></div></div>' +
    '<div class="panel"><table class="tabel"><thead><tr><th>Jenis transaksi</th><th>Terpasang</th><th>Belum</th><th>Total</th></tr></thead><tbody>' +
    (r.baris.length ? r.baris.map(function (b) { return '<tr><td>' + esc(b.jenis) + '</td><td class="hijau">' + angka(b.pasang) + '</td><td class="merah">' + angka(b.belum) + '</td><td>' + angka(b.pasang + b.belum) + '</td></tr>'; }).join('') :
      '<tr><td colspan="4" class="catatan">Belum ada WO pada periode ini.</td></tr>') + '</tbody>' +
    (r.baris.length ? '<tfoot><tr><td>Total</td><td class="hijau">' + angka(r.pasang) + '</td><td class="merah">' + angka(r.belum) + '</td><td>' + angka(tot) + '</td></tr></tfoot>' : '') + '</table>' +
    '<div class="bilah" role="img" aria-label="' + pct + '% terpasang"><i style="width:' + pct + '%"></i></div>' +
    '<p class="catatan">' + pct + '% terpasang' + (r.rata !== null ? ' · rata-rata ' + r.rata.toFixed(1).replace('.', ',') + ' hari dari terima material sampai terpasang' : '') + '</p></div>' +
    (r.terakhir.length ? '<div class="panel"><b>Terpasang terakhir</b>' + r.terakhir.map(function (x) {
      return '<div class="rr-baris"><span>' + esc(x.n || x.a) + ' <small class="catatan">(' + esc(x.j) + ')</small></span><span>' + esc(tglTampil(x.p)) + (x.h !== null && x.h !== undefined ? ' · ' + x.h + ' hari' : '') + '</span></div>';
    }).join('') + '</div>' : '') +
    '<button class="tombol tombol-lebar" id="t-bagi">Bagikan ringkasan ke WhatsApp</button>';
  Array.prototype.forEach.call(isi.querySelectorAll('[data-periode]'), function (b) { b.onclick = function () { S.periode = b.getAttribute('data-periode'); gambar(); }; });
  $('#t-bagi').onclick = function () {
    var L = ['*Laporan WO PB/PD*', (S.data.semuaVendor ? 'Semua vendor' : S.data.pengguna.vendor) + ' · sejak ' + tglTampil(r.awal), ''];
    r.baris.forEach(function (b) { L.push('• ' + b.jenis + ': terpasang ' + b.pasang + ', belum ' + b.belum); });
    L.push('', '*Total: terpasang ' + r.pasang + ' / ' + tot + ' (' + pct + '%)*', 'Sisa WO belum terpasang: ' + r.sisa, '_MOTAHA PB/PD Kolut_');
    window.open('https://wa.me/?text=' + encodeURIComponent(L.join('\n')), '_blank', 'noopener');
  };
}

/* ---------- Antrean ---------- */
function gambarAntrean(isi) {
  isi.innerHTML = '<h1>Antrean kiriman</h1><p class="sub">Laporan tersimpan di HP sampai berhasil terkirim ke MOTAHA</p>' + htmlPesan() +
    (S.antrean.length ? '<button class="tombol tombol-lebar" id="t-kirim-semua"' + (S.mengirim || !navigator.onLine ? ' disabled' : '') + '>' + (S.mengirim ? '<span class="putar"></span> Mengirim…' : 'Kirim sekarang') + '</button>' +
      S.antrean.map(function (x) {
        return '<div class="kartu"><div class="kartu-atas"><span>' + esc(jamTampil(x.dibuat)) + '</span><span class="tag ' + (x.status === 'ditolak' ? 'tag-tolak' : 'tag-tunggu') + '">' + (x.status === 'ditolak' ? 'Ditolak' : 'Menunggu') + '</span></div>' +
          '<div class="kartu-judul">' + esc(x.judul) + '</div><div class="kartu-ket">' + esc(x.muatan.agenda) + (x.pesan ? ' · ' + esc(x.pesan) : '') + '</div>' +
          (x.status === 'ditolak' ? '<button class="tombol tombol-kecil" data-hapus="' + esc(x.idAntre) + '" style="margin-top:8px">Hapus &amp; isi ulang</button>' : '') + '</div>';
      }).join('') : '<div class="kosong-daftar">Semua laporan sudah terkirim.</div>');
  var t = $('#t-kirim-semua'); if (t) t.onclick = kirimAntrean;
  Array.prototype.forEach.call(isi.querySelectorAll('[data-hapus]'), function (b) {
    b.onclick = async function () {
      var x = S.antrean.filter(function (y) { return y.idAntre === b.getAttribute('data-hapus'); })[0]; if (!x) return;
      await DB.hapus(x.idAntre); delete S.terkirim[x.muatan.agenda]; tulisLokal(KUNCI.terkirim, S.terkirim);
      DB.taruh('form-' + x.muatan.agenda, { agenda: x.muatan.agenda, koordinat: x.muatan.koordinat, akurasi: x.muatan.akurasi, foto: x.muatan.foto, sr: x.muatan.sr, ttd: x.muatan.ttd }).catch(function () {});
      await muatAntrean(); toast('Laporan dikembalikan ke WO — perbaiki lalu kirim ulang.'); gambar();
    };
  });
}

/* ---------- Mulai ---------- */
async function mulai() {
  terapkanTema();
  var dariKonfig = String(window.MOTAHA_API || '');
  S.api = /^https?:\/\//.test(dariKonfig) ? dariKonfig : (bacaLokal(KUNCI.api) || '');
  S.sesi = bacaLokal(KUNCI.sesi); S.data = bacaLokal(KUNCI.data); S.terkirim = bacaLokal(KUNCI.terkirim) || {};
  await muatAntrean();
  periksaJam();
  gambar();
  if (S.sesi && !S.sesi.habis && navigator.onLine) { muatData(!!S.data); kirimAntrean(); }
  window.addEventListener('online', function () { gambar(); muatData(true); kirimAntrean(); });
  window.addEventListener('offline', function () { gambar(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') { simpanFormNanti(); return; }
    periksaJam(); kirimAntrean();
    var umur = S.data && S.data.diambil ? Date.now() - new Date(S.data.diambil).getTime() : Infinity;
    if (navigator.onLine && S.sesi && !S.sesi.habis && !(umur < 120000)) muatData(true);
  });
  setInterval(function () { periksaJam(); if (document.visibilityState === 'visible') kirimAntrean(); }, 30000);
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); S.pasang = e; });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
}

/* ---------- Pembantu (sama dengan aplikasi MOTAHA Inspeksi) ---------- */
function $(s) { return document.querySelector(s); }
function esc(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function bacaLokal(k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
function tulisLokal(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* penuh/diblokir */ } }
function hex(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('').toUpperCase(); }
function tglTampil(iso) {
  if (!iso) return '';
  var b = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); if (!m) return iso;
  return +m[3] + ' ' + b[+m[2] - 1] + ' ' + m[1];
}
function galat(pesan, kode) { var e = new Error(pesan); e.kode = kode; return e; }
function koordinatSah(t) {
  var m = /^\s*(-?\d{1,2}(?:[.,]\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:[.,]\d+)?)\s*$/.exec(String(t || ''));
  if (!m) return false;
  var a = parseFloat(m[1].replace(',', '.')), b = parseFloat(m[2].replace(',', '.'));
  return a >= -90 && a <= 90 && b >= -180 && b <= 180;
}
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
function bisaSimpanSandi() { return !!(window.PasswordCredential && navigator.credentials && navigator.credentials.store); }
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
var DB = (function () {
  var janji = null;
  function buka() {
    if (!janji) janji = new Promise(function (ok, gagal) {
      var r = indexedDB.open('motaha-pbpd', 1);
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
var NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
var IKON_MATA = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
var waktuToast = null;

if (typeof window !== 'undefined' && typeof document !== 'undefined') mulai();
