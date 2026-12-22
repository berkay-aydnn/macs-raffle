# Kullanıcı akışı

**Katılımcı** girişteki QR kodunu okutup kaydolur. **Organizatör** çekilişi hazırlar ve yönetir. **Admin** tüm etkinlikleri görür. **Salon** yalnız sunum ekranını izler.

## Ana akış

Organizatör (`/admin`): Giriş → Yeni çekiliş (yalnız ad) → QR kodunu göster → Ödüller → Kaydı kapat → Son kontrol ve
kilit → Çekiliş → Kazananlar ekranı → Sonuçlar

Katılımcı (`/katil/<kod>`): QR'ı okut → ad soyad ve öğrenci numarası → "Çekilişe katıldınız"

`/` yalnız QR'ı okutmayı söyler. QR sayfası (`/admin/etkinlik/<id>/qr`) girişte tablette açık durur ya da yazdırılır;
kayıtlı kişi sayısını canlı gösterir.

Hazırlık tek sayfada üç adımdır (`?adim=`). Her değişiklik anında kaydedilir; geri dönmek veri kaybettirmez.

## Hata yolları

| Durum                             | Davranış                                                           |
| --------------------------------- | ------------------------------------------------------------------ |
| Aynı telefon yeniden okuttu       | Yeni kayıt açılmaz, mevcut kayıt gösterilir                        |
| Numara zaten kayıtlı              | Reddedilir, görevliye yönlendirilir; organizatöre sahibi yazılır   |
| Kayıt bitti ya da kod yenilendi   | Nedeni yazılır, güncel kodu okutması istenir                       |
| Kayıt şimdilik kapalı             | Açılınca aynı sayfadan katılabileceği yazılır                      |
| Kayıt açıkken kilitleme           | Reddedilir, "QR kaydını kapatın" denir                             |
| CSV'de hatalı satır               | Önizlemede satır numarası ve neden; geçerliler yine eklenebilir    |
| Aynı ad, eksik numara             | "Farklı kişiler", numara ekle ya da kaldır; çözülmeden kilitlenmez |
| Çekilişte bağlantı koptu          | "Tekrar dene" aynı istek anahtarını yollar, ikinci kazanan oluşmaz |
| Yarım kalan çekiliş, sayfa açıldı | Yapıldıysa sonucu gösterilir, yapılmadıysa yeni tıklama beklenir   |
| Animasyonda sayfa yenilendi       | Kayıtlı sonuç gösterilir                                           |
| Başka sekmede değişiklik          | Güncel hali yüklenir, kullanıcıya söylenir                         |
| Oturum bitti                      | Giriş sayfası açılır, girişten sonra aynı sayfaya dönülür          |
| Sunum bağlantısı koptu            | Son görüntü kalır, bağlantı gelince güncel durum yüklenir          |
| Sunum bağlantısı geçersiz         | Organizatörden yeni bağlantı istenmesi söylenir                    |

## Mobil

Aynı akış 360 px'ten itibaren tek sütundur. Organizatör çekilişi telefondan yönetebilir.

## Sunum

Son ödülden sonra "Kazananları göster" çekilişi tamamlar; organizatör ve sunum ekranı bütün kazananları birlikte gösterir.
Yönetim sayfasına yalnız "Sonuç listesi ve CSV" ile geçilir. Bir ödülün birden çok kazananı varsa tek tıklamayla
sırayla çekilir, çıkanlar yanda birikir; tam liste yalnız bu ekranda çıkar.

Çekiliş ekranındaki "Sunum ekranını aç" her tıklamada 24 saatlik, salt okunur yeni bir bağlantı üretir. Projeksiyona
bağlı bilgisayarda açılır, tam ekran yapılır. Animasyon sonunda kazanan kendiliğinden görünür; animasyon atlanamaz.
