# Canlıya alma

Hedef: `https://cekilis.macsclub.com.tr`. Üç yol var; ilki önerilir.

## A. Docker Compose (VPS ya da Docker kurulu Plesk sunucusu)

1. Docker Engine ve Compose eklentisini kurun: <https://docs.docker.com/engine/install/>
2. Kodu alın ve ayarları yazın:

   ```bash
   sudo git clone https://github.com/berkay-aydnn/macs-raffle.git /opt/macs-raffle
   sudo chown -R "$USER" /opt/macs-raffle     # .env ve git pull için
   cd /opt/macs-raffle
   printf 'POSTGRES_PASSWORD=%s\nSESSION_SECRET=%s\nAPP_URL=https://cekilis.macsclub.com.tr\n' \
     "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" > .env
   chmod 600 .env
   ```

3. Başlatın. Migration'lar uygulamadan önce kendiliğinden çalışır.

   ```bash
   docker compose up -d --build --wait app
   curl http://127.0.0.1:3000/api/health     # {"status":"ok"}
   ```

4. Organizatör hesabı açın (şifre sorulur, en az 12 karakter). Aynı komut şifre sıfırlar.

   ```bash
   docker compose run --rm app node dist/create-user.js --username ad.soyad --role organizer
   ```

5. **DNS:** `cekilis` için sunucunun IP'sine `A` (varsa `AAAA`) kaydı ekleyin. Ana sitenin kayıtlarına dokunmayın.
6. **HTTPS ve proxy**, ikisinden biri:
   - 80/443 boşsa: `docker compose --profile caddy up -d`. Sertifikayı Caddy alır.
   - Plesk ya da nginx varsa: alt alan adını ve Let's Encrypt sertifikasını panelden oluşturun, sonra
     [deploy/nginx.conf.example](../deploy/nginx.conf.example) içeriğini ekleyin.
7. Tarayıcıda giriş yapıp sahte listeyle bir deneme çekilişi yapın.

### Güncelleme ve geri dönüş

```bash
git checkout main && git pull && docker compose up -d --build --wait app
git checkout <önceki-commit> && docker compose up -d --build --wait app    # geri dönüş
```

`git checkout main` gereklidir: geri dönüş ve `Deploy` iş akışı klonu belirli bir commit'te bırakır, orada `git pull`
çalışmaz. Geri dönüş veritabanı şemasını geri almaz. Şema değiştiren bir sürümden önce yedek alın.

### Yedek ve geri yükleme

```bash
docker compose exec -T db pg_dump -U raffle -Fc raffle > raffle-$(date +%F).dump
docker compose stop app
docker compose exec -T db pg_restore -U raffle -d raffle --clean --if-exists --single-transaction < raffle-TARIH.dump
docker compose start app
```

Yedekler kişisel veri içerir: sunucu dışında, erişimi kısıtlı bir yerde tutun, depoya koymayın.

### Günlükler

`docker compose logs -f app`. Dosyalar 5 × 10 MB ile sınırlıdır. Kullanıcının gördüğü hata, yanıttaki `X-Request-Id`
ile günlükte bulunur.

### GitHub üzerinden dağıtım

`Deploy` iş akışı elle başlatılır ve CI geçmeden çalışmaz. Dosyanın başındaki dört secret'ı ekleyin; kod sunucuda
`/opt/macs-raffle` altında, sahibi dağıtım kullanıcısı olan bir klon olmalıdır.

## B. Vercel ve Neon (deneme)

`scripts/build-vercel.ts` web çıktısını ve API'yi tek fonksiyon olarak paketler.

```bash
vercel link
vercel integration add neon --meta region=fra1 --meta auth=false -e production
openssl rand -hex 32 | vercel env add SESSION_SECRET production
vercel env pull /güvenli/yol/prod.env --environment production     # depo dışına
DATABASE_URL='<DATABASE_URL_UNPOOLED>' npm run db:migrate
DATABASE_URL='<DATABASE_URL_UNPOOLED>' npm run user:create -- --username ad --role admin
vercel deploy --prod
```

Özel alan adı bağlanırsa `APP_URL` ortam değişkenini yeni adrese ayarlayıp yeniden dağıtın; yoksa giriş istekleri
kaynak denetiminde reddedilir. Migration'lar Vercel'de kendiliğinden çalışmaz.

## C. Yönetilen platform

PostgreSQL ve Docker imajı çalıştıran bir hizmet yeterlidir: imajı `Dockerfile` ile derleyin, `.env.example`
değişkenlerini girin, sürümden önce `node dist/migrate.js` çalıştırın, sağlık adresi `/api/health`.

## Ortam değişkenleri

| Ad                                              | Anlam                                                 |
| ----------------------------------------------- | ----------------------------------------------------- |
| `DATABASE_URL`                                  | PostgreSQL adresi (Compose kendisi üretir)            |
| `SESSION_SECRET`                                | En az 32 karakter; değişirse herkes çıkış yapmış olur |
| `APP_URL`                                       | Sitenin tam adresi; CSRF denetimi buna bakar          |
| `TRUST_PROXY`                                   | API'nin önündeki proxy sayısı (Compose'da 1)          |
| `POSTGRES_PASSWORD`, `APP_PORT`, `SITE_ADDRESS` | Yalnız Compose                                        |
