# Son kontrol, 22 Aralık 2026

Kodu yazmayan farklı bir model depoyu salt okunur inceledi ve şüphelerini PostgreSQL üzerinde denedi. Aynı kaydın
iki kez kazanmasına, tekrarlanan isteğin ikinci çekiliş üretmesine ya da açıklanmamış kazananın sunum API'sinden
sızmasına yol açan hata bulmadı.

| Önem   | Bulgu                                                                             | Çözüm                                                                      |
| ------ | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Yüksek | "Farklı kişiler" onayı, başka sekmede o sırada eklenen kaydı da kapsıyordu        | Onay güncel `revision` ister                                               |
| Yüksek | Onaylı gruba sonradan eklenen adaş uyarı vermiyordu, aynı kişi iki hak alabilirdi | Yeni kayıt ya da ad değişikliği grubu yeniden netleştirmeye açar           |
| Yüksek | Önceki kazanan açıklanmadan yeni çekiliş yapılabiliyor, projeksiyon onu atlıyordu | Sunucu `DRAW_PENDING` ile reddeder; ekran sonuçtan sonra 3 saniye bekletir |
| Yüksek | "Tümünü sil", pencere açıkken eklenen kayıtları da siliyordu                      | `all` için güncel `revision` zorunlu                                       |
| Orta   | Toplu çekilişte adaşlardan biri kazanınca operatör numarasını görmüyordu          | `sharesName` alanı; numara, yoksa uyarı gösterilir                         |
| Orta   | `Öğrenci No.` başlığındaki nokta numara sütununu sessizce düşürüyordu             | Başlıkta noktalama yok sayılır; aktarılmayan sütunlar önizlemede yazılır   |
| Orta   | Aynı ağdan 11 sunum ekranı istek sınırını aşabiliyordu                            | Sınır dakikada 1800, yaklaşık 30 ekran                                     |

Aynı turda makaranın son adı da kısaltıldı ve `zod` tarayıcı paketinden çıkarıldı.

## Kalan sınırlar

- Numarasız iki adaş farklı kişi diye onaylanırsa kazananın hangisi olduğu ekrandan anlaşılamaz. Numara ekleyin.
- Aynı kişi iki farklı adla ya da numarayla yazılırsa sistem bunu bilemez. Listeyi kilitlemeden gözden geçirin.
- 3 saniyelik bekleme ekrandadır; sunucu yalnız açıklanma anını zorunlu tutar.
- Vercel'de her örnek veritabanına en çok 5 bağlantı açar; örnek sayısı arttıkça toplam büyür.
- Denenmedi: gerçek salon ağı, fiziksel projeksiyon, işlem ortasında sunucunun kapanması, yedekten geri yükleme.

## 1.2.0: QR kaydı ve `/admin`

Farklı modelde tek kontrol (2026-12-22). Yüksek bulgu yok.

| Önem  | Bulgu                                                                 | Sonuç                                                                   |
| ----- | --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Orta  | Kayıt sürerken adaş onayı her yeni kayıtta reddediliyordu             | Düzeltildi: onay yalnız o addaki kişilere bağlı                         |
| Orta  | Yavaş ağda canlı yenileme listeyi ve açık formu düşürebiliyordu       | Düzeltildi: yenilemeler birleşir, hatada liste kalır                    |
| Orta  | Çerez saklamayan tarayıcıda tekrar gönderim ikinci kayıt açabiliyordu | Düzeltildi: çerez geri gelmezse kayıt yazılmaz, görevliye yönlendirilir |
| Orta  | Oturumu biten QR ekranı eski kodu gösterebiliyordu                    | Düzeltildi: erişim kaybında kod kalkar, giriş istenir                   |
| Düşük | Boşluklu yazılmış numara ayrı kişi sayılıyordu                        | Düzeltildi: rakam numaralar boşluksuz saklanır                          |

Denenmedi: gerçek telefon, yazıcı, projeksiyon, salon ağı.

## 1.3.0: kazananlar ekranı ve paneli

Farklı modelde tek kontrol (2026-12-22).

| Önem   | Bulgu                                                                                  | Sonuç                                                                                                            |
| ------ | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Yüksek | Başka sekmede çekiliş sürerken reddedilen istek, adı panele duyurulmadan koyabiliyordu | Düzeltildi: bekleyen sonuç önce sahnede gösterilir                                                               |
| Yüksek | Geç kalan sunum ekranı atladığı kazananı doğrudan panelde gösterir                     | Bilerek böyle: ad organizatör ekranında zaten açıklanmıştır                                                      |
| Orta   | Kalabalık kapanış listesi ekrana sığmıyordu                                            | Düzeltildi: yazı satır sayısına göre küçülür, 16 kişiden sonra sütun eklenir; 64 kişiden sonra kaydırmak gerekir |
| Orta   | Tamamlama sırasında biten oturum girişe yönlendirmiyordu                               | Düzeltildi                                                                                                       |
| Düşük  | Demoda çift tıklama kapanışı atlıyordu                                                 | Düzeltildi                                                                                                       |

## 1.4.0: sıralı çekiliş

Farklı modelde tek kontrol (2026-12-22).

| Önem   | Bulgu                                                                                           | Sonuç                                                                    |
| ------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Yüksek | Başka sekme ödülü bitirirse seri sonraki ödüle geçebiliyordu                                    | Düzeltildi: seri yalnız başladığı ödülde çalışır                         |
| Yüksek | Sunum ekranının bağlantısı 5,5 saniyeden uzun koparsa kazanan sahnede atlanıp yan listeye düşer | Kabul edildi: ad organizatör ekranında, yan listede ve kapanışta görünür |
| Orta   | Sekme arka plandayken seri sürebilir                                                            | Kabul edildi: aynı bilgisayarda sunum sekmesine geçmek serbest olmalı    |
| Orta   | Ses ayarı seriyi yarıda kesebiliyordu                                                           | Düzeltildi: seri boyunca kilitli                                         |
| Orta   | Aynı adlı iki ödülün yan listesi karışıyordu                                                    | Düzeltildi                                                               |
| Düşük  | Sunum ekranındaki sayaç 13'te kalıyordu                                                         | Düzeltildi                                                               |
