# Kullanıcı akışı

**Organizatör** çekilişi hazırlar ve yönetir. **Admin** tüm etkinlikleri görür. **Salon** yalnız sunum ekranını izler.

## Ana akış

Giriş → Yeni çekiliş (yalnız ad) → Katılımcılar → Ödüller → Son kontrol ve kilit → Çekiliş → Sonuçlar

Hazırlık tek sayfada üç adımdır (`?adim=`). Her değişiklik anında kaydedilir; geri dönmek veri kaybettirmez.

## Hata yolları

| Durum                       | Davranış                                                           |
| --------------------------- | ------------------------------------------------------------------ |
| CSV'de hatalı satır         | Önizlemede satır numarası ve neden; geçerliler yine eklenebilir    |
| Aynı ad, eksik numara       | "Farklı kişiler", numara ekle ya da kaldır; çözülmeden kilitlenmez |
| Çekilişte bağlantı koptu    | "Tekrar dene" aynı istek anahtarını yollar, ikinci kazanan oluşmaz |
| Animasyonda sayfa yenilendi | Kayıtlı sonuç gösterilir                                           |
| Başka sekmede değişiklik    | Güncel hali yüklenir, kullanıcıya söylenir                         |
| Sunum bağlantısı koptu      | Son görüntü kalır, bağlantı gelince güncel durum yüklenir          |
| Sunum bağlantısı geçersiz   | Organizatörden yeni bağlantı istenmesi söylenir                    |

## Mobil

Aynı akış 360 px'ten itibaren tek sütundur. Organizatör çekilişi telefondan yönetebilir.

## Sunum

Çekiliş ekranındaki "Sunum ekranını aç" 24 saatlik salt okunur bir bağlantı üretir. Projeksiyona bağlı bilgisayarda
açılır, tam ekran yapılır. Animasyon sonunda kazanan kendiliğinden görünür; organizatör animasyonu atlarsa sunum da atlar.
