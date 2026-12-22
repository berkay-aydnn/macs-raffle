# Arayüz denetimi

2026-12-22 · Unslop Anything `048f9c5` ve UI/UX Pro Max `08bf7cb`

## 1. tur

| Bulgu                                                                    | Düzeltme                                |
| ------------------------------------------------------------------------ | --------------------------------------- |
| Kazananın tam adı, kısaltılmış adlar arasında yaklaşırken belli oluyordu | Makarada kısaltılmış, açıklamada tam ad |
| Maskeli modda "Ali Y." iki kişiyi gösterebiliyordu                       | Numaranın son üç hanesi eklendi         |
| "Parola" ve "şifre" karışıktı                                            | Hepsi "şifre"                           |
| Odaklanmamış atlama bağlantısı tam sayfa görüntülerde çıkıyordu          | Yalnız odakta görünür                   |
| Açıklama alanı eksikti                                                   | İsteğe bağlı alan eklendi               |

Dedektör 37 dosyada 3 küçük uyarı verdi (iki `reduced-motion`, bir `hover-no-focus`). Üçü de yanlış alarm: ikisi de
`base.css` içinde tüm uygulama için tanımlı.

## 2. tur

Uçtan uca test her ana ekranda axe çalıştırır ve altı genişlikte yatay taşmaya bakar: ihlal ve taşma yok. 390 ve
1440 px görüntüleri elle incelendi.

## Denetlenmeyenler

Gerçek kullanıcı denemesi, ekran okuyucu, %200 yakınlaştırma, fiziksel cihaz, koyu tema (uygulamada yok).
