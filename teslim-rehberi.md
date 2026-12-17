# Akajam oyun teslim rehberi

Teslim tek bir sayfadan yapılır: takım formunu doldur, oyun projeni gönder. GitHub hesabın olmasa da olur.

> **Önemli:** Gönderdiğin proje dosyaları ve formdan üretilen `takim-formu.pdf`, Akajam'ın
> **herkese açık** GitHub reposunda yayımlanır. Herkes görebilir. Forma e-posta, telefon, adres gibi
> kişisel bilgi yazma; ekip üyeleri için ad ve görev yeterli.

## 1. Formu doldur

- **Oyun adı**, **takım adı**, **ekip üyeleri** (her satıra bir kişi: `Ada — kod`)
- **Kısa açıklama**: oyun ne, nasıl bir deneyim (2–3 cümle)
- **Kontroller / nasıl oynanır**: tuşlar ve oyunu açma adımı (ör. "Godot'ta `main.tscn`'i aç, F5")
- **Kullanılan araçlar ve oyun motoru**: ör. "Godot 4.3, Aseprite"
- **Oynanabilir sürüm / itch.io linki**: varsa (isteğe bağlı)
- **Ek notlar**: bilinen hata, sadece Windows'ta test edildi vb. (isteğe bağlı)

Yazdıkların tarayıcında saklanır. Sayfa yenilense de kaybolmaz.

## 2. Projeni gönder: iki yoldan birini seç

### A) GitHub reposu varsa

Repo linkini yapıştır (ör. `https://github.com/kullanici/oyun`). Repo **public (herkese açık)**
olmalı. Gizli repoya erişemeyiz; o durumda sayfa seni B yoluna yönlendirir. Dosyaların Akajam
reposuna kopyalanır ve orijinal repo linkin teslim kaydına eklenir.

### B) GitHub yoksa: “Klasör seç”

1. **Klasör seç** düğmesine bas ve oyun projesinin **ana klasörünü** seç
   (Godot: `project.godot` dosyasının olduğu klasör; Unity: `Assets` ve `ProjectSettings` klasörlerinin olduğu klasör).
2. Tarayıcı "bu klasördeki dosyaları yükle?" diye sorarsa **Yükle**'ye bas.
3. Sayfa dosya sayısını, toplam boyutu ve dosya listesini gösterir. Şunlar otomatik atlanır:
   `.git`, `node_modules`, `.godot`, `.import`, Unity'nin `Library/Temp/Logs/obj/UserSettings`,
   Unreal'ın `Intermediate/Saved/DerivedDataCache` klasörleri.
4. **Ebat sınırı yok.** Tek kural GitHub'dan geliyor: **100 MB'tan büyük tek bir dosya** yüklenemez
   (toplam teslim en fazla ~1,9 GB). Böyle bir dosya varsa sayfa adını gösterir; o dosyayı çıkar.
   Oynanabilir build'i itch.io'ya koyup linkini formda verebilirsin. Büyük teslimlerin yüklenmesi
   internet hızına göre uzun sürebilir; yarıda kalırsa kaldığı yerden devam eder.

Klasör seçme çoğu iPhone/iPad'de çalışmaz. Bilgisayardan yükle ya da GitHub yolunu kullan.

## 3. Onayla ve “Teslim et”

İki onay kutusunu işaretle (oyun jam'de ekibimizce yapıldı + dosyaların herkese açık repoda
yer alması). Organizatör bir **erişim kodu** duyurduysa onu da gir.

Gönderirken sayfa şu adımları gösterir: *paketleniyor → yükleniyor (% ve MB) → Akajam reposuna
yazılıyor → tamamlandı*. **"Teslim tamamlandı"** yazısını ve **"Repoda klasörü aç"** düğmesini
görmeden teslimin bitmiş sayılmaz. Bu sırada sayfayı kapatma.

## Bir şey ters giderse

- **"Teslim tamamlanmadı"** görürsen yazan nedeni oku ve **Tekrar dene**'ye bas. Yüklenmiş parçalar
  tekrar yüklenmez, kaldığı yerden devam eder.
- Sayfa kapandıysa aynı tarayıcıda sayfayı aç, aynı klasörü yeniden seç ve gönder. Yükleme kaldığı
  yerden devam eder.
- Aynı takım adıyla ikinci kez gönderirsen önceki silinmez; yeni teslim `takim-adi-2` klasörüne gider.
  Hangisinin geçerli olduğunu organizatöre söyle.
- Sorun sürerse ekrandaki hata mesajıyla birlikte organizatöre yaz.
