# Putar Bareng

Pemutar musik YouTube bersama. Satu perangkat utama membunyikan musik, semua orang yang membuka link menjadi remote.

## Memasang (gratis, di Cloudflare)

Butuh akun Cloudflare gratis dan Node.js 22.19 atau lebih baru.

    npm install
    npx wrangler login
    npm run deploy

Perintah terakhir menampilkan alamat situsnya, misalnya `https://putar-bareng.<akun>.workers.dev`.

## Mengaktifkan pencarian lagu (opsional)

Tanpa ini, lagu ditambahkan dengan menempel link YouTube. Untuk mencari dari dalam aplikasi dan menambah playlist:

1. Di Google Cloud Console, aktifkan **YouTube Data API v3** dan buat API key.
2. Jalankan `npx wrangler secret put YOUTUBE_API_KEY`, lalu tempel key-nya.

Kuota bawaan Google adalah 100 pencarian per hari. Pencarian yang sama disimpan sehari.

## Mengembangkan

- `npm run dev` menjalankan di komputer sendiri.
- `npx playwright install chromium` lalu `npm test` menguji dengan beberapa pengguna dan YouTube tiruan.
- `src/room.js` berisi aturan ruang, `public/app.js` berisi tampilan dan pemutar.

Ruang yang tidak dibuka selama 30 hari dihapus otomatis.
