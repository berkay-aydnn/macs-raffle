# Ürün tanımı

MACS etkinliklerinde, girişteki QR koduyla kaydolan katılımcılar arasından rastgele kazanan seçen web uygulaması.

## Kapsam

- Organizatör girişi; admin tüm etkinlikleri, organizatör kendi etkinliklerini görür
- QR ile kayıt: ad soyad ve öğrenci numarası (öğrenci olmayanlar numarasız)
- Telefonu olmayanlar için elle ekleme: tek tek, metin yapıştırma, CSV
- Bir etkinlikte birden çok ödül ya da ödülsüz isim seçimi
- Liste kilitleme, çekiliş, sunum ekranı, sonuçlar, CSV ve yazdırma, işlem kaydı

## Kapsam dışı

Ödeme, bahis, ücretli bilet, katılımcı hesabı, XLSX, yedek kazanan akışı, herkese açık sonuç sayfası, kullanıcı
yönetim ekranı (hesaplar komut satırından açılır).

## İşlevsel gereksinimler ve kabul kriterleri

| #   | Gereksinim                                      | Kabul                                                             |
| --- | ----------------------------------------------- | ----------------------------------------------------------------- |
| F1  | Bir kişi etkinlikte en fazla bir kez kazanır    | 100 kişiyle 100 seçimde herkes tam bir kez çıkar, 101. reddedilir |
| F2  | Seçim eşit olasılıklı ve sunucuda yapılır       | `crypto.randomInt`, kalan havuz üzerinden                         |
| F3  | Tekrarlanan istek yeni kazanan üretmez          | Aynı anahtar aynı sonucu döndürür                                 |
| F4  | Eski sekme çekiliş başlatamaz                   | Eski `revision` 409 alır                                          |
| F5  | Kilitten sonra liste ve ödüller değişmez        | API ve veritabanı reddeder                                        |
| F6  | Aynı adlı kişiler sessizce birleştirilmez       | Belirsiz kayıt çözülmeden kilitlenemez                            |
| F7  | Sonuç yenileme ve yeniden başlatmada korunur    | Uçtan uca test                                                    |
| F8  | Sunum ekranı kazananı açıklanmadan alamaz       | API testi                                                         |
| F9  | Kazanan sayısı katılımcı sayısını aşamaz        | Kilitleme reddedilir                                              |
| F10 | QR'ı okutup formu gönderen herkes listeye girer | 200 eşzamanlı kayıtta kayıp ve tekrar yok                         |
| F11 | Bir telefon ve bir numara bir kez kaydolur      | Tekrar gönderim aynı kaydı döndürür, kullanılan numara reddedilir |
| F12 | Kayıt açıkken liste kilitlenemez                | Kilitleme reddedilir                                              |

## İşlevsel olmayan gereksinimler

20.000 katılımcıya kadar; WCAG 2.2 AA hedefi; 360–1920 px; LCP ≤ 2,5 sn, INP ≤ 200 ms, CLS ≤ 0,1 (ölçümler
`docs/audits` altında); telefon, adres, kimlik no gibi veriler istenmez.
