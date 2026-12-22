# Test planı

| Katman          | Araç                                 | Kapsam                                                                                                 |
| --------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Birim           | Vitest                               | Seçim, CSV, ad normalizasyonu, makara zamanlaması, tekrar deneme                                       |
| Entegrasyon     | Vitest, Supertest, gerçek PostgreSQL | Oturum, yetki, QR kaydı (200 eşzamanlı telefon), içe aktarma, kilit, çekiliş, eşzamanlılık, sunum, CSV |
| Uçtan uca       | Playwright                           | QR kaydından CSV'ye tüm akış, yenileme, çift tıklama, sunum, konsol hatası                             |
| Erişilebilirlik | axe                                  | Her ana ekran, WCAG 2.2 A ve AA etiketleri                                                             |
| Duyarlı görünüm | Playwright                           | 360, 390, 768, 1024, 1440, 1920 px'te yatay taşma                                                      |

Kritik senaryolar `apps/api/tests/draw-stress.test.ts` ve `draws.test.ts` içindedir: 1–10.000 kişilik havuzlar,
100 kişiyle 100 çekiliş ve reddedilen 101., aynı ve farklı anahtarla 30 paralel istek, ödül kapasitesi, yarıda kalan
işlemin geri alınması.

Ekran görüntüsü almak için: `SCREENSHOTS=klasör npm run test:e2e`.

Elle denenmesi gerekenler: gerçek projeksiyon, tam ekran, ses, fiziksel telefon, Firefox ve Safari.
