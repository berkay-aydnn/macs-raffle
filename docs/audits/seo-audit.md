# SEO ve performans denetimi

2026-12-22 · EveryInfra SEO Suite `c839522` (`site_audit.py`, `sitemap_audit.py`) ve Lighthouse, Vercel denemesindeki
ana sayfa üzerinde. Yalnız `/` arama motorlarına açıktır.

| Bulgu                                     | Sonuç                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------- |
| Başlık 64 karakter                        | 54'e indirildi                                                            |
| H1 ve metin yalnız JavaScript ile geliyor | `noscript` içeriği eklendi                                                |
| Twitter kartı yok                         | Eklendi                                                                   |
| Canonical ve sitemap başka alan adında    | Bilerek: hedef adres `cekilis.macsclub.com.tr`; DNS açılınca geçerli olur |
| JSON-LD yok, metin kısa, `llms.txt` yok   | Bilerek eklenmedi: bu bir araç, içerik sitesi değil                       |

Panel, sonuç ve sunum adresleri `noindex` başlığı alır; asıl koruma oturum denetimidir.

## Lighthouse (laboratuvar ölçümü, tek koşu)

|          | Performans | Erişilebilirlik | En iyi uygulama | SEO | LCP    | CLS | TBT  |
| -------- | ---------- | --------------- | --------------- | --- | ------ | --- | ---- |
| Mobil    | 100        | 100             | 100             | 100 | 1,4 sn | 0   | 0 ms |
| Masaüstü | 100        | 100             | 100             | 100 | 0,4 sn | 0   | 0 ms |

1.1.0 kış temasından sonra (yine tek koşu): mobil performans 94, masaüstü 92; diğer kategoriler 100. LCP 1,4 / 0,4 sn,
CLS 0,04 / 0,01. Sürekli yağan kar Speed Index'i yükseltir, içeriğin gelişini geciktirmez.

INP gerçek kullanıcı verisi ister, **ölçülmedi**. İlk ölçümde "En iyi uygulama" 92 idi; nedeni `zod`'un tarayıcı
paketindeki CSP uyarısıydı, paket ayrılınca kalktı.
