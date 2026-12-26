# Omen — App Store Yayın Kontrol Listesi

Uygulama kimliği (bundle ID): `com.kadirshn.omenn`
İlk iPhone sürümü: `2.2.0` (derleme numarasını EAS artırır)

Mağaza metinleri `store.config.json`, ekran görüntüleri `app-store-assets` içindedir. App Store Connect'in ana alanı 6.3 inç (`iphone-6.3`) ister ve bunları diğer iPhone boylarına kendisi uyarlar.

## 1. Derleme ve yükleme

İlk seferde Apple hesabıyla giriş gerekir; EAS sertifikayı, profili ve uygulama kaydını kendisi oluşturur:

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

Derleme App Store Connect'e (TestFlight) düştükten sonra metinleri gönderin:

```bash
npx eas-cli@latest metadata:push
```

Uygulama kaydı elle açılacaksa: App Store Connect → Uygulamalar → + → Yeni Uygulama. Ad `Omen: Rüya Günlüğü`, dil Türkçe, SKU `omen-ios`.

## 2. App Store Connect'te elle doldurulanlar

**Fiyat:** Ücretsiz. **Ülkeler:** Arayüz yalnızca Türkçe; Türkiye ile başlamak yeterlidir. AB ülkeleri seçilirse Apple ayrıca “tacir” (trader) beyanı ister.

**Uygulama gizliliği** (App Privacy). Takip (tracking) sorusuna her veri için **Hayır**, “kullanıcının kimliğiyle ilişkili mi” sorusuna **Evet** deyin; amaç hepsinde **App Functionality**:

| Apple'daki ad | Omen'deki karşılığı |
| --- | --- |
| Contact Info → Email Address | Hesap e-postası |
| Identifiers → User ID | Firebase kullanıcı kimliği |
| User Content → Other User Content | Rüya metinleri ve yorumları; ücretsiz Gemini metinleri kullanabildiği için **Other Purposes** da işaretlenir |
| Other Data | Kredi bakiyesi ve kötüye kullanıma karşı kısa süre tutulan IP özeti |

**Yaş sınırı:** `store.config.json` cevapları temel soruları doldurur (rüyalarda hafif korku ve hafif fantastik şiddet geçebilir). Yeni sorularda: kullanıcılar arası mesajlaşma yok, reklam yok, kullanıcı içeriği başkalarına gösterilmez. Uygulama küçük adımlar önerdiği için “Health or Wellness Topics” **Evet**. Sonuç: 9+.

**İnceleme bilgileri:** Ad, telefon ve e-posta. E-postası doğrulanmış bir deneme hesabının bilgilerini yalnızca App Store Connect'e yazın, repoya koymayın. İnceleme notu:

> Omen is a Turkish dream journal. Users write a dream and receive an AI-generated reflection (symbols, emotions, a question to think about) and an illustration; mood and symbol trends are shown over time. It does not predict the future or give medical advice.
>
> No login is needed to try it: type a dream of at least 10 characters on the first screen and tap "Rüyamı Yorumla". Before anything is sent, the app names the AI services (Google Gemini, Pollinations.ai) and asks for permission. A guest has one free analysis. The demo account also shows the history, the insights and account deletion (profile icon → "Hesabımı ve Verilerimi Sil"). AI output can be reported with "AI çıktısını bildir". The iPhone app sells nothing.

## 3. iPhone sürümünün farkları

- Kredi satışı iPhone'da kapalıdır ve ödeme modülü uygulamaya eklenmez. Android'de satış açılsa da iPhone'da görünmez. Açmak için Apple uygulama içi satın alma ürünleri ve Worker'da Apple doğrulaması gerekir.
- İlk analizden önce yapay zekâ izni istenir (App Store kuralı 5.1.2). Paylaşılan veri veya servis değişirse `hooks/useAiConsent.ts` içindeki sürüm artırılmalıdır.
- `/support` sayfası Worker kodunda hazırdır. Worker yayınlandıktan sonra `store.config.json` içindeki `supportUrl` buraya çevrilebilir; o zamana kadar iletişim adresini de içeren gizlilik sayfası kullanılır.

## 4. iPhone denemesi

```bash
npx eas-cli@latest build --platform ios --profile ios-simulator
gh workflow run iphone-test.yml --ref <dal> -f build_url=<derlemenin indirme adresi>
```

GitHub'daki “iPhone test” işi uygulamayı iPhone 17 Pro Max simülatöründe açar, `.maestro/iphone.yaml` adımlarını izler ve ekran görüntülerini saklar. Her çalıştırma canlı sunucuda bir misafir analizi kullanır.
