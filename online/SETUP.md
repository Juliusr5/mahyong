# Setup Mahjong Alung Online (Firebase)

Versi online ada di folder `online/` dan dibuka di `https://juliusr5.github.io/mahyong/online/`.
Game offline (`/mahyong/`) tidak berubah.

Selama Firebase belum diatur, halaman online berjalan dalam **mode uji lokal**
(hanya bisa dicoba di beberapa tab browser yang sama). Untuk main antar-HP, lakukan sekali saja langkah berikut.

## 1. Buat project Firebase (gratis)
1. Buka https://console.firebase.google.com dan masuk dengan akun Google.
2. **Add project / Tambahkan project** → beri nama, misalnya `mahjong-alung`.
   Google Analytics boleh dimatikan → **Create project**.

## 2. Aktifkan login anonim
1. Menu kiri **Build → Authentication** → **Get started**.
2. Tab **Sign-in method** → pilih **Anonymous** → aktifkan → **Save**.
   (Pemain tidak perlu daftar; tiap HP otomatis punya identitas tanpa nama.)
3. Tab **Settings → Authorized domains** → **Add domain** → `juliusr5.github.io`.

## 3. Buat Realtime Database
1. Menu kiri **Build → Realtime Database** → **Create Database**.
2. Lokasi: **Singapore (asia-southeast1)** (paling dekat ke Indonesia) → **Next**.
3. Pilih **Start in locked mode** → **Enable**.
4. Buka tab **Rules**, hapus isinya, tempel seluruh isi file `online/database.rules.json`, lalu **Publish**.
   Aturan ini memastikan kartu di tangan tiap pemain hanya bisa dibaca oleh pemiliknya, isi meja (termasuk chat)
   hanya bisa dibaca pemain yang duduk di meja itu, dan meja yang sudah selesai boleh dihapus.
   **Setiap kali file ini berubah, tempel dan Publish ulang.**

## 4. Ambil konfigurasi
1. Klik ikon roda gigi di kiri atas → **Project settings**.
2. Bagian **Your apps** → klik ikon **</>** (Web) → beri nama `web` → **Register app**
   (tidak perlu Firebase Hosting).
3. Akan muncul `const firebaseConfig = { apiKey: ..., authDomain: ..., databaseURL: ..., projectId: ..., appId: ... }`.
   Salin nilai-nilainya ke `online/firebase-config.js`.
   Kalau `databaseURL` tidak muncul, salin alamat dari halaman Realtime Database
   (contoh: `https://mahjong-alung-default-rtdb.asia-southeast1.firebasedatabase.app`).

Nilai-nilai ini memang aman ditaruh di kode yang publik; keamanannya dijaga oleh aturan di langkah 3.

## 5. Main
1. Room master membuka `.../mahyong/online/`, mengisi nama, menekan **Buat meja baru**.
2. Tekan **Bagikan link undangan** dan kirim ke teman (WhatsApp, dll), atau sebutkan kode 4 hurufnya.
3. Teman membuka link, mengisi nama, menekan **Gabung**.
4. Di ruang tunggu semua nama terlihat; kursi kosong otomatis diisi bot.
   Room master memilih kesulitan bot lalu menekan **Mulai**.

## Catatan
- HP room master yang menjalankan permainan dan bot. Kalau HP room master terputus lebih dari 20 detik,
  pemain lain yang online otomatis menjadi room master dan permainan berlanjut (kursinya dimainkan bot sampai kembali).
- Pemain yang tertutup aplikasinya bisa masuk lagi dengan kode yang sama dan melanjutkan (selama meja belum 1 jam ditinggal).
- Kecik di mode online berlaku per meja: semua mulai 300 Kecik, tanpa uang sungguhan.
- Paket gratis Firebase (Spark) cukup untuk main ramai-ramai teman dan keluarga.

## Privasi: tidak ada data yang disimpan
- Data meja (nama pemain, kartu, chat) hanya ada di server **selama meja dipakai**.
- Meja dihapus seluruhnya, termasuk chat, saat room master menutup meja atau pemain terakhir keluar.
- Meja yang ditinggal begitu saja (semua menutup aplikasi) dihapus otomatis setelah **1 jam** tidak aktif,
  oleh siapa pun yang membuka halaman online berikutnya.
- Obrolan suara langsung antar-HP (WebRTC, terenkripsi) dan tidak pernah direkam.
- Login anonim tidak memakai nama/email; akunnya dihapus saat pemain keluar meja.
- Yang tersisa di server hanya penanda jam kosong (`idle/<jam>/_t`) dan `sweep` (angka jam), tanpa data pemain.
- Di HP sendiri (tidak dikirim ke mana pun): nama terakhir yang diketik, pengaturan & progres game offline.

**Sekali saja setelah memperbarui ke versi 44:** data meja dari versi lama tidak ikut terhapus otomatis.
Buka **Realtime Database → Data**, lalu hapus node `rooms`, `priv`, `secret`, dan `rtc` (ikon ⋮ → Delete).
Akun anonim lama bisa dihapus di **Authentication → Users** (tidak berisi nama/email, hanya ID acak).

## Uji tanpa Firebase
Buka `online/?lokal=1` di beberapa tab browser yang sama (tambahkan `&p=a`, `&p=b` agar tiap tab dianggap pemain berbeda).
