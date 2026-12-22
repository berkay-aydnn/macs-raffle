# Veritabanı

Kaynak: `apps/api/migrations/*.sql`. `npm run db:migrate` dosyaları sırayla, her birini kendi transaction'ında uygular.

| Tablo               | İçerik                                                           |
| ------------------- | ---------------------------------------------------------------- |
| users, sessions     | Hesaplar; oturumda yalnız token özeti                            |
| rate_limits         | Giriş denemesi sayaçları (birden çok sunucuda da çalışır)        |
| events              | Durum, `revision`, kilit anındaki liste özeti, gösterim ayarları |
| participants        | Ad, isteğe bağlı numara, `distinct_confirmed`                    |
| prizes              | Ad, miktar (= kazanan sayısı), sıra                              |
| draw_requests       | Bir tıklama: istek anahtarı, ödül, `reveal_at`                   |
| draws               | Kazananlar; değiştirilemez ve silinemez                          |
| audit_logs          | İşlem kaydı; ad içermez, değiştirilemez                          |
| presentation_access | Sunum bağlantılarının token özeti, süresi, iptali                |

## Saklama

Ad ve numara yalnız `participants` tablosundadır. Saklama süresi dolunca
`npx tsx --env-file=.env apps/api/scripts/anonymize-event.ts --event <id>` adları siler; çekiliş ve işlem kaydı kalır.
Süreye topluluk karar verir ([RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md)).
