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
