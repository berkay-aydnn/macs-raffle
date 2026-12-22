# Güvenlik notları

- **Şifre:** scrypt (N=2^16, r=8, p=2), kişiye özel salt.
- **Oturum:** 32 bayt rastgele token; veritabanında yalnız HMAC özeti; 12 saat. Çerez `HttpOnly`, `Secure`,
  `SameSite=Strict`, `__Host-` önekli: macsclub.com.tr'nin diğer alt alanlarıyla paylaşılmaz.
- **CSRF:** Değişiklik isteklerinde `Origin` denetimi ve JSON zorunluluğu.
- **Yetki:** Her sorgu etkinlik sahibine bağlıdır; başkasının etkinliği 404 döner.
- **XSS:** `v-html` lint hatasıdır; CSP yalnız kendi kaynağımızdan script çalıştırır.
- **SQL injection:** Drizzle ve parametreli sorgular.
- **Hız sınırı:** Tüm sayaçlar PostgreSQL'dedir, sunucu örnekleri paylaşır. Giriş denemeleri IP ve IP + kullanıcı adı
  başına sınırlıdır ve şifre denetlenmeden sayılır. Diğer istekler oturum açmış kullanıcıya, oturum yoksa
  IP'ye yazılır (dakikada 300). Sunum istekleri geçerli bağlantıya, yoksa IP'ye yazılır (dakikada 1800, yaklaşık 30
  ekran). Böylece salonla aynı IP'den çıkan biri organizatörün ya da projeksiyonun sınırını dolduramaz.
- **İstek boyutu:** Gövdeler 100 kB ile sınırlıdır. Tek istisna olan liste yüklemesinin (en çok 12 MB) gövdesi ancak
  oturum doğrulandıktan sonra okunur; hesabı olmayan biri sunucuya büyük veri açtıramaz.
- **QR kaydı:** Hesapsızdır; adresteki 96 bit rastgele kod yalnız kendini listeye eklemeye yarar, başkalarının adını
  göstermez. Telefon, rastgele `HttpOnly` çerezin HMAC özetiyle tanınır (IP ya da cihaz bilgisi saklanmaz). Sınır IP
  başına dakikada 1200'dür, çünkü salondaki herkes aynı IP'den çıkabilir.
- **CSV:** Formül başlatan hücreler etkisizleştirilir.
- **Sunum:** Token adresin `#` kısmındadır, sunucu günlüklerine düşmez; 24 saatte biter, iptal edilebilir.
- **Günlükler:** İstek kimliği, yöntem, yol, durum, süre. Ad, token, şifre yazılmaz.

## Sınırlar

QR kaydı kimlik doğrulamaz ve yalnız ad sorar: kodun fotoğrafını alan biri salon dışından kaydolabilir, ikinci bir telefon
kullanan ya da çerezini silen biri yeniden kaydolabilir. Aynı ad iki kez gelirse kilitlemeden önce organizatöre sorulur;
başka bir adla gelen ikinci kayıt fark edilmez. Önlem: kodu etkinlik başlayınca açmak, giriş bitince kapatmak, sızdıysa
yenilemek ve kilitlemeden önce listeye bakmak; kazananın adını kimliğinden doğrulamak.

Aynı IP'den biri, kimliği henüz bilinmeyenlerin ortak sınırını doldurabilir ve bunu yineleyebilir: QR kaydı her seferinde
bir dakikaya, yeni giriş 15 dakikaya kadar durur. Önlem: organizatör etkinlikten önce giriş yapsın; giriş engellenirse
mobil veriyi kullansın.

Sunucuya veya veritabanına yönetici erişimi olan biri kodu ya da trigger'ları değiştirebilir. Liste özeti (SHA-256) ve
işlem kaydı sonradan denetime yardım eder; bağımsız biçimde kanıtlanabilir adalet sağlamaz ve öyle sunulmaz.
