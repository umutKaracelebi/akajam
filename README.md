# Akajam teslim sistemi

Okul game jam'i için tek sayfalık teslim sistemi. Katılımcı takım formunu doldurur, projesini
**herkese açık bir GitHub repo linkiyle** ya da **klasör seçerek** gönderir. Her teslim bu repoda
tek bir commit olarak şu yapıda toplanır:

```
submissions/<takim-adi-slug>/
  takim-formu.pdf     ← formdan üretilir (Türkçe karakterli)
  teslim.json         ← makinece okunur kayıt (form + kaynak repo linki/commit + dosya özeti)
  proje/              ← ekibin oyun projesi, alt klasörleriyle
```

## Nasıl çalışır

```
Tarayıcı (web/)                          Netlify Functions (netlify/functions → lib/)              GitHub
───────────────                          ────────────────────────────────────────────              ──────
Klasör seç → deterministik ZIP + SHA-256
  POST /api/upload/init  ───────────────▶ oturum + imzalı token (Blobs'ta meta)
  PUT  /api/upload/chunk ×N (2 MiB, 3 paralel, SHA-256'lı, yeniden denemeli) ─▶ Netlify Blobs
  GET  /api/upload/status (devam ettirme: hangi parçalar alındı?)
GitHub linki ya da yükleme bitti
  POST /api/submit ─────────────────────▶ form doğrulama, erişim kodu, hız sınırı,
                                          (GitHub yönteminde) repo herkese açık mı?  ──────────▶ REST API
                                          iş kuyruğa alınır → background function
                                            ZIP/tarball aç, yolları temizle, PDF üret,
                                            tek commit oluştur → git receive-pack push ───────▶ akajam repo
  GET /api/job (2,5 sn'de bir) ◀──────── queued / processing / done / failed
```

Neden git push? GitHub'ın içerik oluşturan API isteklerinde ikincil hız sınırı var (~80/dk, ~500/saat).
Her dosya için ayrı istek atan bir sistem, yüzlerce asset'li birkaç takımla teslim saatinde tıkanır.
Bunun yerine sunucu git nesnelerini kendisi üretip tek bir packfile olarak push eder. Sonuç her zaman
tek commit olur. Ref güncellemesi "eski sha" kontrolüyle atomik yapılır; aynı anda gelen teslimler
çakışırsa baştan okunup tekrar denenir. Aynı takım adı ikinci kez gelirse `-2`, `-3` eklenir.

## Netlify kurulumu (bir kez)

1. **GitHub token'ı oluştur:** GitHub → Settings → Developer settings → Fine-grained tokens →
   *Generate new token*.
   - Repository access: **Only select repositories → `umutKaracelebi/akajam`**
   - Permissions → Repository permissions → **Contents: Read and write** (Metadata: Read otomatik gelir)
   - Son kullanma tarihini jam bitiminden biraz sonrasına ayarla.
2. **Netlify'da siteyi bağla:** app.netlify.com → *Add new project → Import an existing project →
   GitHub → umutKaracelebi/akajam*. Build ayarları `netlify.toml`'dan gelir (publish: `web`,
   functions: `netlify/functions`); bir şey değiştirme.
3. **Ortam değişkenleri:** *Project configuration → Environment variables* bölümüne ekle
   (değerleri "Secret" olarak işaretle, kapsam: Functions):

   | Değişken | Zorunlu | Açıklama |
   |---|---|---|
   | `GITHUB_TOKEN` | evet | 1. adımdaki fine-grained token |
   | `UPLOAD_SECRET` | evet | En az 32 karakter rastgele dize. Üretmek için: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
   | `JAM_ACCESS_CODE` | önerilir | Sınıfta duyurulan kısa kod. Doluysa form bu kodu ister. Spam'e karşı en etkili önlem. |
   | `SUBMISSIONS_CLOSE_AT` | isteğe bağlı | Örn. `2026-12-19T13:00:00+03:00`. Bu saatten sonra yeni teslim alınmaz; önceden başlamış yüklemelere 30 dk ek süre tanınır. |
   | `GITHUB_REPO`, `GITHUB_BRANCH` | isteğe bağlı | Varsayılan `umutKaracelebi/akajam`, `main` |
   | `JAM_NAME`, `REPO_PUBLIC`, `MAX_TOTAL_MB`, `MAX_FILE_MB`, `MAX_FILES` | isteğe bağlı | bkz. `.env.example` |

4. **Deploy et** (Deploys → Trigger deploy). Ardından siteyi aç. Üstte "Teslim sistemi henüz hazır
   değil" uyarısı görünmüyorsa ayarlar tamamdır. Küçük bir deneme klasörüyle teslim yap ve repoda
   `submissions/` altında göründüğünü kontrol et (denemeyi sonra repodan silebilirsin).

**Netlify kredisi (ücretsiz plan: ayda 300 kredi, katı sınır; bitince site duraklatılır).** Production
deploy başına 15 kredi harcanır. Hesaplama GB-saat başına 10, istekler 10.000 başına 2 kredidir.
Tahminen 1 GB'lık bir klasör yüklemesi ~1 kredi tutar. Bant genişliği (GB başına 20 kredi) belgelere
göre siteden dışarı giden veridir; içeri gelen yüklemeler bu kapsamda değildir. Function'ın GitHub'a
yaptığı push'un bant genişliği sayılıp sayılmadığı belgelerde açık değil. Jam sırasında
*Team → Usage* sayfasını izle.

Teslim commit'lerinin mesajında `[skip ci]` olduğu için Netlify bu commit'lerde yeniden deploy
yapmaz. Ayrıca `netlify.toml`'daki `ignore` kuralı yalnızca `submissions/` değiştiğinde build'i atlar.
Böylece build kredisi harcanmaz.

## Sınırlar ve güvenlik

- **Akajam ebat sınırı koymaz.** Geçerli olan yalnızca GitHub'ın kuralları: tek dosya **100 MB'ı
  geçemez** ve tek bir push en fazla ~2 GB olabilir (pay bırakılarak teslim başına 1,9 GB). Bunları
  aşan dosyalar daha yüklemeden sayfada gösterilir. İsteyen organizatör `MAX_TOTAL_MB`,
  `MAX_FILE_MB` ve `MAX_FILES` ile daha düşük sınır koyabilir.
- Büyük teslimler için hat akışlıdır. Tarayıcı zip'i belleğe kopyalamadan oluşturur. Sunucu
  8 MB'tan büyük dosyaları belleğe almadan doğrudan yükleme parçalarından okur; packfile'ı da
  GitHub'a akış hâlinde gönderir. Ölçüm: 631 MB ve 1,39 GB'lık teslimlerde function'ın ek belleği
  ~220 MB'ta sabit kaldı (Netlify sınırı 1 GB), işleme 16 ve 43 saniye sürdü.
- Yükleme parçası 2 MiB'dir, Netlify'ın ~4,5 MB'lık ikili gövde sınırının epey altında kalır.
  Her parçanın SHA-256'sı yüklemeden önce bildirilir ve sunucuda doğrulanır.
- GitHub token'ı yalnızca Netlify ortam değişkenindedir. Tarayıcıya, yanıtlara ve loglara gitmez
  (loglardaki token benzeri değerler `[gizli]` olarak maskelenir).
- Takım klasör adı `[a-z0-9-]` ile sınırlıdır (Türkçe harfler dönüştürülür). Proje içindeki yollarda
  `..`, mutlak yol, `.git`, Windows'ta ayrılmış adlar (`con`, `aux`…), kontrol karakterleri ve çok uzun
  adlar atlanır. Atlananlar `teslim.json` içinde listelenir.
- ZIP/tar açılırken bildirilen ve gerçek boyutlar ile CRC doğrulanır (zip bombası / bozuk arşiv koruması).
- Kötüye kullanıma karşı: isteğe bağlı erişim kodu, IP başına saatlik hız sınırı (IP'nin kendisi değil,
  HMAC özeti saklanır), bal küpü alanı, imzalı yükleme ve iş tokenları, imzasız background çağrılarının
  reddi.
- GitHub yönteminde yalnızca **herkese açık** repolar kabul edilir. Gizli veya olmayan repo için
  kullanıcıya klasör yöntemi önerilir.
- Eksik veya başarısız teslim asla "başarılı" gösterilmez. Arayüz yalnızca commit push edildikten sonra
  "Teslim tamamlandı" der. Hata olursa "Tekrar dene" düğmesi zaten yüklenmiş parçaları atlayarak devam eder.

## Geliştirme

```bash
npm install
npm test                 # 30 test: form, slug, yol güvenliği, ZIP/tar, PDF, git push, uçtan uca akış
npm run dev              # http://localhost:8888 — Netlify'daki handler'ların aynısı
```

`npm run dev` için hedef seç:

- `DEV_GIT_DIR=/yol/bare.git npm run dev`: teslimler yerel bir bare git deposuna yazılır. Güvenli
  deneme için `git init --bare -b main /tmp/akajam.git` ile bir depo oluşturup içine bir ilk commit
  push et.
- `GITHUB_TOKEN=… npm run dev`: gerçek `GITHUB_REPO`'ya yazar, dikkatli kullan.

CI (isteğe bağlı): `docs/ci-test.yml.ornek` dosyasını `.github/workflows/test.yml` olarak kopyala.
Bu dosyayı `gh` ile push edebilmek için önce `gh auth refresh -s workflow` gerekir (ya da GitHub
web arayüzünden ekle).

Fontlar: `assets/fonts/` altındaki Noto Sans alt kümeleri (OFL) ve PDF logosu
(`assets/brand/akajam-wordmark-pdf.png`) `npm run build:fonts` ile `lib/*.generated.mjs` içine
gömülür. Ayrıntılar betiğin başındaki açıklamada. Logonun orijinali `assets/brand/` altında,
sitede kullanılan kırpılmış hâlleri `web/assets/` altında.

## Dosyalar

| Yol | İçerik |
|---|---|
| `web/` | Teslim sayfası (`index.html`, `app.js`, `style.css`) ve ortak modüller (`shared/rules.js`: doğrulama, slug, yol kuralları; `shared/zip.js`: deterministik ZIP) |
| `netlify/functions/` | İnce Netlify sarmalayıcıları (`/api/*` yolları) |
| `lib/` | Handler'lar, işleme hattı, git packfile/receive-pack, GitHub istemcisi, arşiv okuyucular, PDF, güvenlik |
| `tests/` | `node:test` testleri |
| `teslim-rehberi.md` | Katılımcılar için adım adım anlatım |
