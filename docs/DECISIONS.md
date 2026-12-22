# Kararlar

2026-12-22

| Karar                                     | Neden                                                                                   | Alternatif                                               |
| ----------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Katılımcılar QR ile kendileri kaydolur    | Topluluk başkanının isteği; girişte kimse tek tek yazılmaz                              | Organizatörün liste yüklemesi (elle ekleme olarak kaldı) |
| Ana sayfa yok, yönetim `/admin` altında   | Topluluk başkanının isteği                                                              | Tanıtım sayfası                                          |
| QR kaydında yalnız ad istenir             | Topluluğun isteği; aynı ad iki kez gelirse kilitlemeden önce organizatöre sorulur       | Öğrenci numarası (1.4), SMS ya da e-posta doğrulaması    |
| Telefon çerezle tanınır                   | Çift dokunuş ve kopan bağlantı ikinci kayıt açmaz                                       | IP (salon tek IP), parmak izi (gizlilik)                 |
| Tek Express süreci SPA'yı da sunar        | Aynı origin, tek konteyner                                                              | Ayrı statik sunucu                                       |
| Drizzle + elle yazılmış SQL migration     | Trigger ve bileşik anahtarlar SQL'de okunur; satır kilidi doğrudan                      | Prisma                                                   |
| Seçim öncesi etkinlik satırı kilidi       | Basit ve kanıtlanabilir sıra; çekiliş saniyede bir olmaz                                | SERIALIZABLE + tekrar                                    |
| Polling (1 sn)                            | Vercel'de de çalışır, kopmada kendini toparlar                                          | SSE, WebSocket                                           |
| Çoklu kazanan sırayla çekilir             | Salon tek isme odaklanır; her çekiliş ayrı kaydedildiği için yarıda kalsa da tutarlıdır | Yan yana makaralar, hepsini birden açıklama              |
| `reveal_at` ayrı tabloda                  | Sonuç satırı hiç değişmez, yenilenen sayfa sonucu hemen gösterebilir                    | Sonucu geç kaydetmek (veri kaybı riski)                  |
| Yarım kalan çekiliş yeni tıklama ister    | Geri alınamaz bir seçim, sayfa açılınca salonun önünde kendiliğinden başlamamalı        | Otomatik tekrar                                          |
| Ödül miktarı = kazanan sayısı             | Aynı bilgiyi iki kez sormamak                                                           | İki ayrı alan                                            |
| Ödülsüz çekiliş = "Kazanan" adlı tek ödül | Motor tek yol izler                                                                     | Ayrı akış                                                |
| Tamamlama elle                            | Son kazanan sunumda görünmeden durum değişmez                                           | Otomatik                                                 |
| CSV çıktısı `;` ve BOM                    | Türkçe Excel sütunları ve harfleri doğru açar                                           | `,`                                                      |
| CSV'de öğrenci numarası `="…"`            | Excel uzun numarayı 1,52E+11 yazar, baştaki sıfırı siler                                | Düz sayı                                                 |
| Pinia, XLSX, Redis yok                    | Somut ihtiyaç yok                                                                       |                                                          |
| Test için gömülü PostgreSQL               | Konteyner gerekmez, gerçek kilit davranışı                                              | SQLite, mock                                             |
