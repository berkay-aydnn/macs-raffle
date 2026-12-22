# MACS Çekiliş tasarım sistemi

Kaynak: macsclub.com.tr'nin `:root` değerleri ve ekran görüntüsü, 2026-12-22. Sitedeki buz mavisi ve ASCII kar
mevsimlik temadır, alınmadı. Değerler [tokens.css](tokens.css) dosyasındadır ve `apps/web/src/styles/base.css` onu
doğrudan içe aktarır.

- **Renk:** Lacivert `#07132b` marka ve birincil düğme. Pembe `#f2317c` yalnız vurgu ve çekiliş düğmesi. Beyaz
  üstünde pembe metin gerekiyorsa `--pink-ink`.
- **Yazı:** Sitedeki gibi sistem yazı tipi; sayılarda JetBrains Mono (`.num`).
- **Biçim:** Hap düğme, 8 px alan, 16 px kapsayıcı. Kapsayıcı yalnız gerçekten gruplamak için; iç içe kart yok.
- **Boşluk:** `--s1`–`--s8`. Dokunma alanı en az 44 px.
- **Hareket:** Yalnız çekiliş alanında. Doğrusal hareket yok; `prefers-reduced-motion` açıkken makara yok.
- **Tema:** Hazırlık ve sonuçlar açık, çekiliş ve sunum lacivert (`.on-dark`). Koyu tema seçeneği yok.
- **Dil:** Kısa, "siz" kipi. Emoji, süs ikonu, uydurma sayı yok.

Sayfalar: [setup](pages/setup.md) · [draw](pages/draw.md) · [presentation](pages/presentation.md) ·
[results](pages/results.md)
