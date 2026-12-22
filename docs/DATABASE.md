# Veritabanı

Kaynak: `apps/api/migrations/*.sql`. `npm run db:migrate` dosyaları sırayla, her birini kendi transaction'ında uygular.
Yeni fonksiyonlar `CREATE OR REPLACE` ile yazılır: daha eski bir yedek geri yüklenince fonksiyon veritabanında kalır ve
migration yeniden çalışır.

| Tablo               | İçerik                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| users, sessions     | Hesaplar; oturumda yalnız token özeti                                                                              |
| rate_limits         | Giriş denemesi sayaçları (birden çok sunucuda da çalışır)                                                          |
| events              | Durum, `revision`, QR kodu (`join_code`), kaydın açık olup olmadığı, kilit anındaki liste özeti, gösterim ayarları |
| participants        | Ad, isteğe bağlı numara, `distinct_confirmed`, QR ile kaydolan telefonun çerez özeti (`device_hash`)               |
| prizes              | Ad, miktar (= kazanan sayısı), sıra                                                                                |
| draw_requests       | Bir tıklama: istek anahtarı, ödül, `reveal_at`                                                                     |
| draws               | Kazananlar; değiştirilemez ve silinemez                                                                            |
| audit_logs          | İşlem kaydı; ad içermez, değiştirilemez                                                                            |
| presentation_access | Sunum bağlantılarının token özeti, süresi, iptali                                                                  |

## Saklama

Ad ve numara yalnız `participants` tablosundadır. Saklama süresi dolunca aşağıdaki komut adları, numaraları ve telefon
özetlerini siler; çekiliş ve işlem kaydı kalır. Yalnız tamamlanmış ya da arşivlenmiş çekilişte çalışır. `<id>`, sonuç
sayfasının adresindeki koddur: `/admin/etkinlik/<id>/sonuclar`.

```bash
docker compose run --rm app node dist/anonymize-event.js --event <id>            # Docker Compose
npx tsx --env-file=.env apps/api/scripts/anonymize-event.ts --event <id>         # .env içinde DATABASE_URL varsa
```

Süreye topluluk karar verir ([RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md)).
