# My Maps

Aplikasi peta dengan tampilan dashboard gelap (glass + aksen biru) dan fitur ala Google Maps.

- Pencarian tempat dengan saran (Nominatim/OpenStreetMap)
- Kategori terdekat: Restoran, Kafe, SPBU, Hotel, Taman
- Klik peta / tombol Pin → detail alamat, simpan, bagikan
- Rute mobil / sepeda / jalan kaki + petunjuk belokan (OSRM, routing.openstreetmap.de)
- Lokasi saya, zoom, jenis peta (Default, Satelit, Medan)
- Tersimpan & Terakhir dilihat (disimpan di browser)
- Login dengan Google (Firebase Auth) + sinkron data (Firestore)

## Menjalankan

```bash
npm install
npm run dev
```

## Firebase (login & database)

- Login: Firebase Authentication (Google).
- Data Tersimpan & Terakhir dilihat: Firestore `users/{uid}`, tersinkron antar perangkat. Tanpa login → disimpan di browser.
- Aturan keamanan: `firestore.rules` (tiap user hanya bisa baca/tulis datanya sendiri).

## Deploy

```bash
npx firebase-tools login      # sekali saja
npx firebase-tools deploy     # build + hosting + firestore rules
```
