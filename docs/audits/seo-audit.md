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
| Mobil    | 99         | 100             | 92              | 100 | 1,8 sn | 0   | 0 ms |
| Masaüstü | 100        | 100             | 92              | 100 | 0,3 sn | 0   | 0 ms |

INP gerçek kullanıcı verisi ister, **ölçülmedi**. "En iyi uygulama" puanını düşüren CSP uyarısı `zod`'un tarayıcı
paketine girmesindendi; paket ayrıldı.
