# MACS Çekiliş tasarım sistemi

Kış etkinliği teması. Kaynak: macsclub.com.tr'nin mevsimlik kış teması (gece laciverti, buz mavisi, kehribar, karakterle
çizilen kar), 2026-12-22. Değerler [tokens.css](tokens.css) dosyasındadır ve `apps/web/src/styles/base.css` onu
doğrudan içe aktarır.

- **Renk:** Dünya soğuk, kazanan sıcak. Gece `#0b1d38`, buz `#7dd3fc` vurgu ve çekiliş düğmesi. Kehribar `#fbbf24`
  yalnız kazanan adı ve ağaç ışıkları. Beyaz üstünde buz rengi metin gerekiyorsa `--accent-ink`.
- **Sahne:** `features/winter`: gece, çam ormanı, yağan kar; kazanan çıkınca kar topu patlar. Kar orta bölümde
  soluktur ki adlar okunsun.
- **Yazı:** Sitedeki gibi sistem yazı tipi; sayılarda JetBrains Mono (`.num`).
- **Biçim:** Hap düğme, 8 px alan, 16 px kapsayıcı. Kapsayıcı yalnız gerçekten gruplamak için; iç içe kart yok.
- **Boşluk:** `--s1`–`--s8`. Dokunma alanı en az 44 px.
- **Hareket:** Çekiliş ve karşılama ekranında; iş ekranları durağan. `prefers-reduced-motion` açıkken makara, geri
  sayım ve yağış yok.
- **Tema:** Hazırlık ve sonuçlar açık (kar beyazı), çekiliş ve sunum lacivert (`.on-dark`). Koyu tema seçeneği yok.
- **Dil:** Kısa, "siz" kipi. Emoji, süs ikonu, uydurma sayı yok.

Sayfalar: [join](pages/join.md) · [setup](pages/setup.md) · [draw](pages/draw.md) · [presentation](pages/presentation.md) ·
[results](pages/results.md)
