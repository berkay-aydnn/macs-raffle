# MACS Çekiliş

[ESOGÜ Matematik ve Bilgisayar Bilimleri Topluluğu](https://www.macsclub.com.tr/) etkinliklerinde, girişteki QR
kodunu okutup kaydolanlar arasından rastgele kazanan seçen web uygulaması.

![Çekiliş ekranı](docs/media/cekilis.png)

[Hesapsız demo](https://macs-raffle.vercel.app/demo) · [Sunum ekranının kısa videosu](docs/media/demo.mp4) (örnek adlarla) · [QR sayfası](docs/media/qr.png) ·
[Kayıt formu](docs/media/kayit.png) · [Hazırlık](docs/media/hazirlik.png) ·
[Kazananlar ekranı](docs/media/kazananlar.png) · [Sonuçlar](docs/media/sonuclar.png) · [Mobil](docs/media/mobil.png)

## Özellikler

- QR ile kayıt: girişteki kodu okutan herkes adını yazar ve listeye girer; telefon ve öğrenci numarası başına tek kayıt
- Telefonu olmayanlar için elle ekleme: tek tek, metin yapıştırma, CSV (Türkçe Excel çıktısı dahil)
- Birden çok ödül ya da ödülsüz isim seçimi
- Çekilişten önce kilitlenen liste; bir kişi etkinlikte en fazla bir kez kazanır
- Sunucuda, kriptografik rastgele üreteçle eşit olasılıklı seçim
- Projeksiyon için ayrı, salt okunur sunum ekranı
- Sonuçlar, CSV, yazdırma ve işlem kaydı

## Teknoloji

Vue 3, TypeScript, Vite · Node.js, Express 5, Drizzle · PostgreSQL · Vitest, Playwright, axe

## Yerel kurulum

Node.js 22 veya üstü gerekir; Docker gerekmez.

```bash
npm ci
cp .env.example .env
```

`.env` içinde `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55433/postgres` ve `SESSION_SECRET` (en az 32
karakter, `openssl rand -hex 32`) değerlerini doldurun. Sonra:

```bash
npm run dev:db        # ayrı terminalde açık kalsın
npm run db:migrate
npm run user:create -- --username berk --role organizer   # şifreyi sorar
npm run dev:api       # ayrı terminal
npm run dev:web       # http://localhost:5173/admin
```

## Testler

```bash
npm run lint && npm run typecheck
npm test                                  # gerçek PostgreSQL ile
npm run build && npm run test:e2e         # ilk seferde: npx playwright install chromium
```

## Canlıya alma

Docker Compose, Plesk/nginx ve Vercel adımları: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Etkinlikten önce
[kontrol listesine](docs/RELEASE_CHECKLIST.md) bakın.

## Belgeler

[Ürün tanımı](docs/PRODUCT_SPEC.md) · [Kullanıcı akışı](docs/USER_FLOW.md) · [Mimari](docs/ARCHITECTURE.md) ·
[Veritabanı](docs/DATABASE.md) · [API](docs/API_CONTRACT.md) · [Kararlar](docs/DECISIONS.md) ·
[Güvenlik](docs/SECURITY.md) · [Test planı](docs/TEST_PLAN.md) · [Son kontrol](docs/reviews/final-review.md) · [Katkı](CONTRIBUTING.md)

## Lisans

Henüz bir açık kaynak lisansı seçilmedi; tüm haklar saklıdır. MACS adı ve logosu topluluğa aittir.
