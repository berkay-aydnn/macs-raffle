# Mimari

Tek depo, tek süreç: Express hem `/api`'yi hem derlenmiş Vue uygulamasını sunar, veri PostgreSQL'dedir. API durum
tutmaz; bu yüzden aynı kod Docker'da ve Vercel fonksiyonu olarak çalışır.

```text
Tarayıcı ──HTTPS──> Caddy / nginx ──> Express (SPA + /api) ──> PostgreSQL
Projeksiyon ─────── GET /api/presentation/:id, saniyede bir ──────┘
```

## Durumlar

```text
DRAFT ──lock──> READY ──ilk çekiliş──> ACTIVE ──complete──> COMPLETED ──archive──> ARCHIVED
  └────unlock─────┘
```

`REQUESTING / PLAYING / REVEALING / RESULT` yalnız arayüz durumudur, veritabanında yoktur.

## Çekiliş işlemi

Tek transaction içinde:

1. Etkinlik satırı `FOR UPDATE` ile kilitlenir; aynı etkinliğin istekleri sıraya girer.
2. `Idempotency-Key` işlenmişse kayıtlı sonuç döner.
3. Durum, `revision`, aktif ödül ve kalan miktar doğrulanır.
4. Kazanmamış katılımcılar okunur; `crypto.randomInt` ile kısmi Fisher–Yates seçimi yapılır.
5. `draw_requests`, `draws` ve `audit_logs` yazılır, `revision` artar, commit edilir.

## Veritabanı güvenceleri

- `UNIQUE (event_id, participant_id)`: ikinci kez kazanma
- Bileşik foreign key'ler: başka etkinliğin katılımcısı, ödülü
- Trigger'lar: kilitli liste, ödül kapasitesi, silinemez sonuç ve kayıt; katılımcı ve ödül başka etkinliğe taşınamaz,
  başlamış etkinlik hazırlığa dönemez

## Açıklama zamanı

Sonuç hemen kaydedilir, `reveal_at` animasyon sonuna ayarlanır. Sunum API'si bu andan önce kazananı ve değişen sayıları
vermez. Organizatörün yanıtı kazananı içerir, çünkü animasyonun duracağı adı bilmesi gerekir; arayüz animasyon bitene
kadar göstermez.

## Güvenlik sınırları

Ayrıntı: [SECURITY.md](SECURITY.md). API sözleşmesi: [API_CONTRACT.md](API_CONTRACT.md) ve `docs/openapi.json`.
