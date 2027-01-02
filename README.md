# Putar Bareng

Pemutar musik YouTube bersama. Satu perangkat utama membunyikan musik, semua orang yang membuka link menjadi remote.

## Mencoba di komputer sendiri

Butuh Node.js 22.19 atau lebih baru (https://nodejs.org). Buka terminal di folder ini:

    npm install
    npm run dev

Buka `http://localhost:8787` di komputer itu. Untuk mencoba remote dari HP di Wi-Fi yang sama, ganti `localhost`
di alamat ruang dengan alamat IP komputer, misalnya `http://192.168.1.10:8787/r/koderuang`.
Izinkan Node.js bila firewall bertanya. Tekan Ctrl+C untuk berhenti.

## Memasang (gratis, di Cloudflare)

Butuh akun Cloudflare gratis dan Node.js 22.19 atau lebih baru.

    npm install
    npx wrangler login
    npm run deploy

Perintah terakhir menampilkan alamat situsnya, misalnya `https://putar-bareng.<akun>.workers.dev`.

## Mengaktifkan pencarian lagu (opsional)

Tanpa ini, lagu ditambahkan dengan menempel link YouTube. Untuk mencari dari dalam aplikasi dan menambah playlist:

1. Di Google Cloud Console, aktifkan **YouTube Data API v3** dan buat API key.
2. Di Cloudflare, buka Workers & Pages, pilih Worker-nya, lalu Settings > Variables and Secrets > Add. Pilih tipe Secret, isi
   nama `YOUTUBE_API_KEY` dan nilainya, lalu Deploy. Di komputer sendiri, salin `.env.example` menjadi `.env` dan isi key-nya.

Kuota bawaan Google adalah 100 pencarian per hari. Pencarian yang sama disimpan sehari.

## Ruang

Halaman depan menampilkan ruang yang sedang dipakai, dan orang bisa langsung masuk dari sana. Ruang yang kosong hilang dari
daftar, tetapi antreannya tersimpan 30 hari dan bisa dibuka lagi lewat link-nya. Hapus centang "Tampil di daftar ruang" bila
ruang hanya boleh dibuka oleh orang yang punya link.

Mode Acak mengacak urutan putar dan berlaku untuk semua orang. Saat dimatikan, urutan asli kembali.

## Mikrofon

Tombol "Mikrofon" menjadikan HP atau komputer sebagai mikrofon, dengan atau tanpa karaoke. Perangkat keluarannya dipilih
sendiri, terpisah dari perangkat musik. Suaranya dikirim langsung antarperangkat lewat WebRTC, jadi perangkat yang saling
tersambung bisa mengetahui alamat IP satu sama lain. Browser hanya mengizinkan mikrofon lewat https atau localhost. Tanpa
server TURN, sambungan antarjaringan yang ketat bisa gagal; di Wi-Fi yang sama biasanya selalu bisa.

Pengatur suara mikrofon: noise cancelling (bawaan browser), delay sebagai gema, bass, dan treble. Selain noise cancelling,
semuanya diolah di perangkat keluaran, jadi tidak menambah keterlambatan suara asli.

## Karaoke

Tombol "Karaoke" berlaku untuk satu ruang. Suara video YouTube tidak bisa diolah dari aplikasi lain, jadi untuk lagu YouTube
dicarikan versi karaokenya (butuh API key, satu pencarian dari jatah harian per lagu; hasilnya disimpan di ruang itu). Lagu
Audius diredam langsung dengan menghapus suara yang sama di kanal kiri dan kanan; hasilnya tergantung rekaman. SoundCloud
diputar biasa.

## Perangkat yang membunyikan musik

Orang pertama yang masuk menjadi perangkat utama. Setelah itu siapa pun di ruang bisa menekan "Pilih perangkat" dan memindahkan
suara ke perangkat lain yang sedang membuka ruang. Lagu lanjut dari posisi yang sama. Centang beberapa
perangkat supaya semuanya bersuara; tempo perangkat tambahan disesuaikan sedikit agar seiring, dan tombol Majukan/Mundurkan
menutup jeda speaker seperti Bluetooth.

## Sumber musik

- **YouTube:** tempel link, atau cari langsung bila API key terpasang. Videonya tampil di semua layar tanpa suara, kecuali di
  perangkat utama yang membunyikan musik.
- **Audius:** bisa dicari langsung tanpa API key, atau tempel link.
- **SoundCloud:** tempel link satu lagu.
- **Spotify** tidak didukung: pemutaran penuh butuh Premium, dan kebijakannya melarang pemutaran bersama serta penggabungan
  dengan layanan lain.

Satu lagu hanya bisa ada sekali di antrean. Urutannya bisa diubah siapa saja: geser pegangan titik-titik di kiri lagu,
ketuk pegangan itu untuk tombol naik dan turun, atau pakai panah atas dan bawah di keyboard.

## Lirik dan terjemahan

Lirik diambil dari [LRCLIB](https://lrclib.net) tanpa API key. Terjemahan memakai Workers AI, yang ikut aktif saat
dipasang di Cloudflare (jatah gratis 10.000 Neuron per hari). Bila jatahnya habis, dan saat `npm run dev`, terjemahan
memakai MyMemory yang jatah gratisnya kecil. Untuk mencoba Workers AI di komputer sendiri, jalankan `npx wrangler login`,
lalu `npx wrangler dev`.

Jendela picture in picture bisa berisi lirik atau video. Keduanya lengkap dengan tombol di Chrome, Edge, dan Firefox
terbaru lewat https atau localhost. Lewat alamat http biasa, jendelanya hanya
menampilkan lirik.

Di Mac, `npm run mac` menjalankan aplikasi di `http://localhost:8787` untuk Mac itu sendiri dan di alamat Wi-Fi-nya untuk
HP, tanpa membukanya di jaringan lain. Perangkat utama sebaiknya memakai localhost, karena YouTube menolak sebagian video musik
di alamat IP.

## Mengembangkan

- `npm run dev` menjalankan di komputer sendiri.
- `npx playwright install chromium` lalu `npm test` menguji dengan beberapa pengguna dan YouTube tiruan.
- `src/room.js` berisi aturan ruang, `public/app.js` berisi tampilan dan pemutar.

Ruang yang tidak dibuka selama 30 hari dihapus otomatis.
