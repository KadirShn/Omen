# 🔮 Omen 2.0 — Reklamsız AI Rüya Günlüğü

Omen, kullanıcıların rüyalarını kaydetmesine, yapay zekâ destekli yorumlar almasına ve rüyalarından esinlenen özgün görseller oluşturmasına yardımcı olan Android ve iPhone için bir mobil uygulamadır.

[![React Native](https://img.shields.io/badge/React%20Native-0.81-61DAFB?logo=react&logoColor=white)](https://reactnative.dev/)
[![Expo](https://img.shields.io/badge/Expo-SDK%2054-000020?logo=expo&logoColor=white)](https://expo.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Firebase](https://img.shields.io/badge/Firebase-Auth%20%2B%20Firestore-FFCA28?logo=firebase&logoColor=black)](https://firebase.google.com/)

## Omen 2.0 yenilikleri

- Reklam ve reklam SDK’sı içermeyen deneyim
- Bütünsel, duygu veya sembol odaklı analiz seçimi
- Sembol haritası ve bağlama göre olası anlamlar
- Kişisel düşünme sorusu ve uygulanabilir küçük adım
- Önceki rüyayla tekrar eden örüntü karşılaştırması
- Anonim hesapta 1 başlangıç kredisi
- Doğrulanmış hesapta en fazla 2 kredi ve günlük 1 kredi yenilemesi
- Zorunlu e-posta doğrulaması ve sunucu taraflı kredi kontrolü
- İsteğe bağlı kredi paketleri (2.1): süresi dolmayan 5, 15 ve 40 analizlik paketler, Google Play ödemesiyle

> [!IMPORTANT]
> Omen'in ürettiği içerikler eğlence ve kişisel farkındalık amaçlıdır. Uygulama tıbbi tanı, terapi, ruh sağlığı hizmeti veya kesin gelecek tahmini sunmaz.

## Uygulamadan görüntüler

<p align="center">
  <img src="screenshots/ss1.png" alt="Omen rüya giriş ekranı" width="300" />
  &nbsp;&nbsp;
  <img src="screenshots/ss2.png" alt="Omen AI analiz ve görsel sonucu" width="300" />
</p>

## Öne çıkan özellikler

- Misafir modunda anonim kullanım ve e-posta hesabına güvenli geçiş
- Google Gemini ile şema doğrulamalı rüya analizi
- Duygu, ruh hâli ve arketiplerin yapılandırılmış gösterimi
- Rüyadan esinlenen görsel üretimi ve güvenli görsel proxy'si
- Önceki rüyayı bağlama ekleyerek devamlılık sağlayan analiz akışı
- Rüya geçmişini görüntüleme ve kayıtları tek tek silme
- Rüya içgörüleri: ruh hali grafiği, baskın duygular ve tekrar eden semboller (cihazda hesaplanır, ek AI çağrısı yapmaz)
- Uygulama içinden hesap ve ilişkili tüm verileri kalıcı olarak silme
- Uygunsuz veya hatalı AI çıktısını bildirme
- Sunucu taraflı kredi sistemi, günlük kredi yenilemesi ve hız sınırlama
- Google Play ile kredi satın alma; yarıda kalan ödemeler uygulama açılınca kendiliğinden tamamlanır
- Ağ hatası, zaman aşımı ve başarısız AI isteğinde güvenli kredi iadesi
- Türkçe ve İngilizce yerelleştirme altyapısı

## Mimari

```mermaid
flowchart LR
    A["React Native / Expo uygulaması"] -->|"Firebase ID token"| W["Cloudflare Worker"]
    A -->|"Kullanıcıya ait okumalar"| F["Cloud Firestore"]
    W -->|"Token doğrulama ve yönetici işlemleri"| FB["Firebase Auth + Firestore REST API"]
    W -->|"Yapılandırılmış analiz"| G["Google Gemini"]
    W -->|"Tokenlı görsel proxy"| P["Görsel üretim servisi"]
```

Mobil istemci hiçbir zaman Gemini API anahtarına veya Firebase servis hesabına erişmez. Güven gerektiren işlemler Cloudflare Worker tarafından yürütülür.

### Analiz akışı

1. Firebase Authentication kullanıcıyı anonim veya e-posta hesabıyla doğrular.
2. Mobil uygulama Firebase ID token'ı ile Worker'a analiz isteği gönderir.
3. Worker token'ı doğrular, hız sınırını ve kredi durumunu kontrol eder.
4. Gemini çıktısı çalışma zamanında beklenen şemaya göre doğrulanır.
5. Görsel isteği, üretim prompt'unu açık URL'de göstermeyen süreli bir token üzerinden sunulur.
6. Başarılı sonuç kullanıcı geçmişine kaydedilir; AI hatasında harcanan kredi iade edilir.

### Satın alma akışı

1. Uygulama paketleri ve fiyatları Google Play'den alır; fiyat kodda yazmaz.
2. Ödeme, kullanıcının hesap kimliğiyle ilişkilendirilerek Google Play'de yapılır. Misafir hesaplar satın alamaz.
3. Worker satın almayı Google Play Developer API ile doğrular, satın alma kaydını ve krediyi tek işlemde yazar, sonra satın almayı tüketir. Aynı satın alma ikinci kez kredi vermez.
4. Önce ücretsiz kredi, sonra satın alınan kredi harcanır. Başarısız analizde kredi alındığı bakiyeye döner.
5. Günlük zamanlanmış görev, Google Play'de iade edilen satın alımların harcanmamış kredilerini geri alır.

## Teknoloji yığını

| Katman | Teknolojiler |
| --- | --- |
| Mobil | React Native, Expo SDK 54, Expo Router, TypeScript |
| Arayüz | React Native Reanimated, Expo Haptics, i18next |
| Kimlik | Firebase Authentication — anonim ve e-posta/şifre |
| Veri | Cloud Firestore, güvenlik kuralları ve bileşik indeksler |
| Backend | Cloudflare Workers, TypeScript, Wrangler |
| Ödeme | Google Play Billing (`expo-iap`) ve Google Play Developer API |
| Yapay zekâ | Google Gemini (`gemini-3.5-flash-lite`) |
| Test ve kalite | TypeScript, ESLint, Vitest |
| Dağıtım | EAS Build, Google Play, App Store |

## Güvenlik ve gizlilik

- Secret değerler kaynak kodda ve mobil pakette tutulmaz.
- Worker, Firebase ID token'ını her korumalı istekte doğrular.
- Firestore kuralları kullanıcıyı yalnızca kendisine ait verilere sınırlar.
- Kredi güncellemeleri sunucu tarafında optimistic concurrency ile gerçekleştirilir.
- AI çağrıları kullanıcı, ağ ve toplam için günlük sınırlarla korunur; sınırlar `wrangler.toml` içindedir. Satın alınmış kredisi olanların bütçesi ayrıdır.
- Satın alımlar yalnızca Google doğrularsa ve satın almayı başlatan hesapla eşleşirse işlenir.
- Rüya geçmişini yalnızca Worker yazar; istemci sadece kendi kayıtlarını okuyup silebilir.
- Hesap silme, yakın zamanda yapılmış bir oturum açma gerektirir.
- Görsel bağlantıları tahmin edilmesi zor, süreli token kullanır.
- Kullanıcı uygulama içinden tekil rüyalarını veya hesabıyla birlikte tüm verilerini silebilir.
- AI içerikleri şema ve güvenlik kontrollerinden geçirilir; kullanıcılar sonuçları bildirebilir.

Yayınlanan yasal sayfalar:

- [Gizlilik Politikası](https://omen-proxy.shnkadir.workers.dev/privacy)
- [Destek](https://omen-proxy.shnkadir.workers.dev/support)
- [Hesap ve Veri Silme](https://omen-proxy.shnkadir.workers.dev/delete-account)

## Proje yapısı

```text
.
├── app/                    # Expo Router ekranları ve rotalar
├── components/             # Yeniden kullanılabilir arayüz bileşenleri
├── context/                # Kimlik ve satın alma bağlamları
├── hooks/                  # Kredi durumu ve tema hook'ları
├── locales/                # Yerelleştirme dosyaları
├── utils/                  # Firebase ve Worker API istemcileri
├── cloudflare-worker/      # Güvenli backend ve AI uçları
├── firestore.rules         # Firestore erişim kuralları
├── firestore.indexes.json  # Firestore bileşik indeksleri
├── app.json                # Expo, Android ve iOS yapılandırması
└── eas.json                # EAS build profilleri
```

## Yerel geliştirme

### Gereksinimler

- Node.js 20+
- npm (mobil uygulama) ve pnpm (Cloudflare Worker) — pnpm için Corepack önerilir
- Android Studio ve Android SDK
- Firebase projesi
- Cloudflare hesabı
- Gemini API anahtarı

### Mobil uygulama

```powershell
npm install
Copy-Item .env.example .env
npm run android
```

`.env` dosyasındaki `EXPO_PUBLIC_*` değerlerini kendi Firebase web uygulaması yapılandırmanızla doldurun. Bu dosyaya servis hesabı veya Gemini secret'ı eklemeyin.

### Cloudflare Worker

```powershell
Set-Location cloudflare-worker
corepack enable
pnpm install
Copy-Item .dev.vars.example .dev.vars
pnpm dev
```

Yerel Worker için gereken değişkenler:

```text
GEMINI_API_KEY
FIREBASE_API_KEY
FIREBASE_PROJECT_ID
FIREBASE_CLIENT_EMAIL
FIREBASE_PRIVATE_KEY
IMAGE_TOKEN_KEY
```

## Kalite kontrolleri

```powershell
npm run check
```

Bu komut mobil uygulama ve Worker için tip kontrolünü, lint'i ve Worker testlerini çalıştırır. Worker testleri; AI yanıt şeması, istek doğrulama ve kritik yardımcı işlevleri kapsar.

## Dağıtım sırası

Production dağıtımında bağımlı güvenlik değişiklikleri nedeniyle sıra önemlidir:

1. Cloudflare Worker secret'larını tanımlayın ve Worker'ı deploy edin.
2. `/health`, `/privacy` ve `/delete-account` uçlarını doğrulayın.
3. Firestore kurallarını ve indekslerini deploy edin.
4. EAS production AAB oluşturun ve Google Play'e yükleyin.

```powershell
pnpm --dir cloudflare-worker deploy
firebase deploy --only "firestore:rules,firestore:indexes"
eas build --platform android --profile production
```

Ayrıntılı yayın kontrol listeleri: [Google Play](PLAY_RELEASE_CHECKLIST.md) ve [App Store](APP_STORE_CHECKLIST.md).

## Paket kimliği

```text
com.kadirshn.omenn
```

---

Omen, React Native/Expo ile production odaklı mobil geliştirme; Firebase tabanlı kimlik ve veri yönetimi; Cloudflare Workers üzerinde güvenli serverless backend; üretken AI akışlarını tek projede bir araya getirir.
