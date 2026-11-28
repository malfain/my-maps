# My Maps

Aplikasi peta dengan tampilan dashboard gelap (glass + aksen biru) dan fitur ala Google Maps.

- Pencarian tempat dengan saran (Nominatim/OpenStreetMap)
- Kategori terdekat: Restoran, Kafe, SPBU, Hotel, Taman
- Klik peta / tombol Pin → detail alamat, simpan, bagikan
- Rute mobil / sepeda / jalan kaki + petunjuk belokan (OSRM, routing.openstreetmap.de)
- Lokasi saya, zoom, jenis peta (Default, Satelit, Medan)
- Tersimpan & Terakhir dilihat (disimpan di browser)
- Login dengan Google (Google Identity Services)

## Menjalankan

```bash
npm install
npm run dev
```

## Login Google

1. Buka https://console.cloud.google.com/apis/credentials → **Create credentials → OAuth client ID** → tipe **Web application**.
2. Di **Authorized JavaScript origins** tambahkan `http://localhost:5180` (dan domain produksi bila ada).
3. Salin `.env.example` menjadi `.env.local`, isi `VITE_GOOGLE_CLIENT_ID=...`, lalu jalankan ulang `npm run dev`.

Login hanya di sisi browser (tanpa backend): profil Google dibaca dari ID token untuk menampilkan nama, email, dan foto.
