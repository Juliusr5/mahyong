// Halaman Bantuan & tutorial singkat.
import { PAYOUT, BONUS, START_CHIPS } from './scoring.js';

// Contoh tangan per kombinasi (notasi: b bambu, p lingkaran, m karakter, z kehormatan 1-7 = T S B U Merah Hijau Putih)
const EX = {
  chicken: '123b 456p 789m 444m 55p',
  tuiTuiHu: '111b 999p 333m 555z 77p',
  jaoIt: '123b 456b 789b 111z 99b',
  jiTue: '11b 55b 22p 88p 33m 11z 77z',
  itSik: '123b 456b 789b 111b 99b',
  bongBongJaoIt: '111b 333b 777b 555z 99b',
  jiTueJaoIt: '11b 22b 44b 55b 77b 88b 99b',
};
const NOTE = {
  chicken: 'Tangan lengkap (4 set + 1 pasang) yang bukan kombinasi lain.',
  tuiTuiHu: 'Keempat set berupa bong/kong.',
  jaoIt: 'Satu jenis angka saja, ditambah kartu kehormatan (angin/naga).',
  jiTue: 'Tujuh pasang apa saja (kembar 4 dihitung 2 pasang), harus tertutup.',
  threeKong: 'Begitu punya 3 kong langsung menang, walau tangan belum lengkap.',
  itSik: 'Seluruh tangan satu jenis angka, tanpa kehormatan.',
  bongBongJaoIt: 'Semua bong/kong dan satu jenis angka (boleh ada kehormatan atau tidak).',
  jiTueJaoIt: 'Kembar 7 yang semuanya satu jenis (boleh ada kehormatan).',
  sevenFlowers: 'Begitu punya 7 bunga/musim langsung menang.',
};

function kindsOf(str) {
  const out = [];
  for (const grp of str.split(' ')) {
    const off = { b: 0, p: 9, m: 18, z: 27 }[grp[grp.length - 1]];
    for (const ch of grp.slice(0, -1)) out.push(off + Number(ch) - 1);
  }
  return out;
}

export function helpHTML(tileK) {
  const ex = (s) => `<div class="help-ex">${kindsOf(s).map((k) => tileK(k)).join('')}</div>`;
  const rows = Object.entries(PAYOUT).map(([key, [name, ron, each]]) =>
    `<div class="help-fan"><span>${name}</span><b>${ron ? ron + ' / ' : ''}${each}×3</b></div>
     <p style="margin:2px 0;color:var(--muted)">${NOTE[key] || ''}</p>${EX[key] ? ex(EX[key]) : ''}`).join('');
  return `<h2>Bantuan</h2>
  <h3>Kartu</h3>
  <p>144 kartu: Bambu, Lingkaran, dan Karakter (angka 1–9, masing-masing 4 kartu), Angin Timur/Selatan/Barat/Utara, Naga Merah/Hijau/Putih, serta 8 bunga & musim. Huruf kecil di pojok kartu membantu membaca: angka, T/S/B/U untuk angin, M/H/P untuk naga.</p>
  ${ex('123456789b')}${ex('123456789p')}${ex('123456789m')}${ex('1234567z')}
  <h3>Giliran</h3>
  <p>Tiap pemain memegang 13 kartu (bandar 14). Pada giliranmu: ambil 1 kartu, lalu buang 1. Ketuk kartu sekali untuk memilih, ketuk lagi atau tekan <b>Buang</b> untuk membuang. Bunga/musim langsung dibuka dan diganti otomatis.</p>
  <h3>Mengambil buangan</h3>
  <p><b>Bong</b> (3 kembar) dan <b>Kong</b> (4 kembar) dari pemain mana saja. <b>Ciak</b> (urutan 3 kartu sejenis) hanya dari pemain di kirimu. <b>Hu</b> dari siapa saja. Prioritas: Hu &gt; Bong/Kong &gt; Ciak. Menang dengan ambil sendiri disebut <b>Cu mo</b>. Tombol hanya muncul kalau aksinya sah.</p>
  <h3>Cara menang</h3>
  <p>4 set + 1 pasang, atau Ji tue (kembar 7). Menang boleh dari buangan pemain mana saja. Tangan lengkap yang bukan kombinasi khusus dibayar sebagai <b>Chicken</b>. Kalau cocok beberapa kombinasi, dipakai yang bayarannya tertinggi.</p>
  ${ex('123b 456p 789m 555z 11m')}
  <h3>Cara bayar (Kecik)</h3>
  <p>Semua pemain mulai dengan <b>${START_CHIPS} Kecik</b>. Angka di daftar bawah: <b>dari buangan</b> (hanya pembuang yang bayar) / <b>cu mo</b> (tiap lawan bayar, ×3).</p>
  <ul class="fan-list">
    <li><span>Bonus tangan sisa 1 kartu</span><b>+${BONUS.single[0]} / ${BONUS.single[1]}×3</b></li>
    <li><span>Bonus kong (saat terjadi)</span><b>pemberi ${BONUS.kongGiven} / tertutup ${BONUS.kongConcealed}×3 / tambahan ${BONUS.kongAdded}×3</b></li>
    <li><span>Bonus 1 set bunga (saat terjadi)</span><b>${BONUS.flowerSet}×3</b></li>
  </ul>
  <p>Bonus kong dan set bunga langsung dibayar walau ronde akhirnya seri. Seri (dinding habis): tidak ada bayaran lain. Bandar tetap bandar kalau menang atau seri.</p>
  <p style="color:var(--muted)">Kecik hanya mainan — tanpa uang sungguhan.</p>
  <h3>Suara bahasa Indonesia di iPhone</h3>
  <p>Kalau suara pengumuman terdengar kaku atau berlogat Inggris, pasang suara Indonesia: buka <b>Pengaturan iPhone → Aksesibilitas → Konten Lisan → Suara → Bahasa Indonesia</b>, lalu unduh <b>Damayanti (Ditingkatkan)</b>. Tutup lalu buka lagi game ini. Pastikan tombol senyap di samping iPhone tidak aktif.</p>
  <h3>Daftar kombinasi</h3>
  ${rows}
  <div class="modal-actions"><button class="btn" data-m="tutorial">Ulangi tutorial</button><button class="btn gold" data-m="close">Tutup</button></div>`;
}

export const TUTORIAL = [
  { pos: 'top', sel: '#hand', title: 'Kartumu', text: 'Ini 13–14 kartu di tanganmu, otomatis terurut. Ketuk sekali untuk memilih (kartu terangkat dan namanya muncul), ketuk lagi untuk membuang. Kartu di meja juga bisa diketuk untuk melihat namanya.' },
  { pos: 'bottom', sel: '.board', title: 'Meja', text: 'Buangan tiap pemain ada di depan sisinya. Kartu bertanda emas adalah buangan terakhir. Di tengah: angin putaran dan sisa dinding.' },
  { pos: 'top', sel: '#actions', title: 'Aksi', text: 'Tombol Ciak, Bong, Kong, Hu, atau Lewati muncul di sini hanya saat aksi itu sah.' },
  { pos: 'bottom', sel: '#opp-2', title: 'Lawan', text: 'Tiga bot dengan gaya berbeda: Pak Agus agresif, Pak Wawan seimbang, Pak Roti hati-hati. Kapsul emas menunjukkan saldo Kecik.' },
  { pos: 'bottom', sel: '#round-info', title: 'Tujuan', text: 'Bentuk 4 set + 1 pasang (atau kembar 7). Makin istimewa kombinasinya, makin besar bayarannya. Nyalakan Petunjuk di Pengaturan kalau butuh saran buangan. Selamat bermain!' },
];
