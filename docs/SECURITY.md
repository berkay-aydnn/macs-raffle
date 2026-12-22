# Güvenlik notları

- **Şifre:** scrypt (N=2^16, r=8, p=2), kişiye özel salt.
- **Oturum:** 32 bayt rastgele token; veritabanında yalnız HMAC özeti; 12 saat. Çerez `HttpOnly`, `Secure`,
  `SameSite=Strict`, `__Host-` önekli: macsclub.com.tr'nin diğer alt alanlarıyla paylaşılmaz.
- **CSRF:** Değişiklik isteklerinde `Origin` denetimi ve JSON zorunluluğu.
- **Yetki:** Her sorgu etkinlik sahibine bağlıdır; başkasının etkinliği 404 döner.
- **XSS:** `v-html` lint hatasıdır; CSP yalnız kendi kaynağımızdan script çalıştırır.
- **SQL injection:** Drizzle ve parametreli sorgular.
- **Hız sınırı:** Tüm sayaçlar PostgreSQL'dedir, sunucu örnekleri paylaşır. Giriş IP ve IP + kullanıcı adı başına, diğer
  istekler IP başına sınırlıdır (dakikada 300; sunum ekranı 1800, yaklaşık 30 ekran).
- **CSV:** Formül başlatan hücreler etkisizleştirilir.
- **Sunum:** Token adresin `#` kısmındadır, sunucu günlüklerine düşmez; 24 saatte biter, iptal edilebilir.
- **Günlükler:** İstek kimliği, yöntem, yol, durum, süre. Ad, token, şifre yazılmaz.

## Sınırlar

Sunucuya veya veritabanına yönetici erişimi olan biri kodu ya da trigger'ları değiştirebilir. Liste özeti (SHA-256) ve
işlem kaydı sonradan denetime yardım eder; bağımsız biçimde kanıtlanabilir adalet sağlamaz ve öyle sunulmaz.
