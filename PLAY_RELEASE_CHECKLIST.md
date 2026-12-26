# Omen 2.0 — Google Play Yayın Kontrol Listesi

Uygulama kimliği: `com.kadirshn.omenn`  
Hedef platform: Android  
Sürüm: `2.1.0` (`versionCode` EAS tarafından artırılır)

## 1. Cloudflare Worker

1. `cloudflare-worker/wrangler.toml` içindeki `SUPPORT_EMAIL` değerini takip edilen destek e-postasıyla değiştirin.
2. En düşük yetkili Firebase servis hesabını kullanın.
3. Secret değerlerini kaynak koda yazmadan ekleyin:

```bash
cd cloudflare-worker
pnpm exec wrangler secret put GEMINI_API_KEY
pnpm exec wrangler secret put FIREBASE_API_KEY
pnpm exec wrangler secret put FIREBASE_PROJECT_ID
pnpm exec wrangler secret put FIREBASE_CLIENT_EMAIL
pnpm exec wrangler secret put FIREBASE_PRIVATE_KEY
pnpm exec wrangler secret put IMAGE_TOKEN_KEY
pnpm run deploy
```

`IMAGE_TOKEN_KEY` en az 32 rastgele karakter olmalıdır.

`wrangler.toml` içindeki `AI_*` değerleri günlük Gemini kullanımını sınırlar. Toplam tavan `AI_DAILY_LIMIT` değeridir; acil durumda `AI_ENABLED = "false"` ile analizleri durdurup yeniden dağıtın.

Gemini tarafında ayrıca:

- Ücretli katmanı kullanın. Ücretsiz katmanda Google, gönderilen rüya metinlerini ürün geliştirmede kullanabilir.
- Google Cloud'da bütçe uyarısı ve API kotası tanımlayın.
- Anahtarı yalnızca Generative Language API ile sınırlayın.

Dağıtımdan sonra `/health`, `/privacy` ve `/delete-account` yollarını doğrulayın. Mobil `.env` içindeki `EXPO_PUBLIC_API_URL` değerini dağıtılan Worker URL’sine ayarlayın.

## 2. Firebase

1. Anonymous ve Email/Password Authentication yöntemlerini etkinleştirin.
2. Android paket adının `com.kadirshn.omenn` olduğunu doğrulayın.
3. Kuralları ve indeksi **Worker dağıtımından sonra** yayımlayın. Yeni kurallar geçmişi yalnızca Worker’ın yazmasına izin verir; eski Worker ile birlikte yayımlanırsa rüyalar geçmişe kaydedilmez. İndeks dosyası `rate_limits` için TTL (otomatik silme) ilkesini de içerir:

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

4. Play incelemesi için e-postası doğrulanmış ayrı bir test hesabı oluşturun.
5. `content_reports` ve `deletion_requests` koleksiyonlarını düzenli işleyin.

## 3. Play Console beyanları

- Ads: “Uygulama reklam içeriyor” seçeneğini **Hayır** olarak güncelleyin.
- Privacy policy: `https://WORKER_URL/privacy`
- Account deletion URL: `https://WORKER_URL/delete-account`
- App access: doğrulanmış inceleme hesabının e-posta/şifresini sağlayın.
- Uygulama kategorisini Lifestyle veya Health & Fitness içinden mağaza metnine göre seçin; tıbbi fayda iddiasında bulunmayın.
- Data Safety formunda satın alma geçmişini (Purchase history), e-posta, User ID, rüya metni, analiz ve uygulama etkileşimlerini değerlendirin.
- Reklam SDK’sı kaldırıldığı için Advertising ID, reklam konumu ve UMP kaynaklı veri beyanlarını yeni AAB üzerinde tekrar kontrol edin.

### Tek komutla mağazaya gönderme

Bir kez: Play Console'da yayın yetkisi olan bir Google servis hesabının JSON anahtarını `npx eas-cli@latest credentials -p android` ile EAS'a yükleyin. Anahtarı repoya koymayın.

Sonraki her sürümde `app.json` ve `package.json` içindeki `version` değerini artırıp çalıştırın:

```bash
npm run release
```

Kontrolleri çalıştırır, paketi EAS'ta derler ve Play'in üretim kanalına gönderir. `versionCode` otomatik artar.

### Kredi satışını açma

Satış, aşağıdaki adımlar bitene kadar kapalıdır (`CREDIT_SALES_ENABLED = "false"`). Uygulama bu sürede paketleri göstermez, 2.1.0 güvenle yayınlanabilir.

1. **Vergi:** İstisna belgesini ve banka bildirimini tamamlayın (vergi dairesi veya mali müşavir).
2. **Ödeme profili:** Play Console → Ayarlar → Ödemeler profili. Satıcı adresiniz mağazada görünür.
3. **2.1.0'ı yükleyin.** Play, ürün oluşturmaya ancak ödeme izni içeren bir paket yüklendikten sonra izin verir.
4. **Ürünler:** Play Console → Play ile para kazanma → Ürünler → Tek seferlik ürünler. Kimlikler birebir aynı olmalı, sonradan değiştirilemez:

| Ürün kimliği | Ad | Fiyat (KDV dahil) |
| --- | --- | --- |
| `omen_credits_5` | 5 analiz kredisi | ₺39,99 |
| `omen_credits_15` | 15 analiz kredisi | ₺89,99 |
| `omen_credits_40` | 40 analiz kredisi | ₺199,99 |

5. **Doğrulama yetkisi:** Worker'ın `FIREBASE_CLIENT_EMAIL` secret'ındaki servis hesabını Play Console → Kullanıcılar ve izinler bölümünden davet edip Omen için “Finansal verileri görüntüleme” ve “Siparişleri ve abonelikleri yönetme” izinlerini verin. Google Cloud'da Google Play Android Developer API etkin olmalı.
6. **Worker:** Yeni Worker'ı ve Firestore kurallarını yayınlayın. `CREDIT_SALES_ENABLED` değerini `"true"` yapıp yeniden yayınlayın.
7. **Test:** Play Console → Ayarlar → Lisans testi bölümüne kendi Google hesabınızı ekleyin; satın alma ekranında “test kartı” yazar ve para çekilmez. Her paketi alın, birini iade edip kredinin ertesi gün düştüğünü doğrulayın.

**Fiyat değiştirme:** Yalnızca Play Console'daki ürün fiyatını değiştirin. Uygulama yeni fiyatı kendiliğinden gösterir; güncelleme gerekmez. Paketteki analiz sayısını değiştirmek için `utils/creditPacks.ts` ile `cloudflare-worker/src/purchases.ts` birlikte değişmelidir.

**Satışı durdurma:** `CREDIT_SALES_ENABLED = "false"` yapıp Worker'ı yayınlayın veya ürünleri Play Console'da pasif yapın. Önceden alınan krediler çalışmaya devam eder.

## 4. V2 smoke testi

- Anonim kullanıcı 1 krediyle başlayabilmeli.
- E-posta hesabı doğrulanmadan analiz yapılamamalı.
- Doğrulanmış hesap en fazla 2 kredi taşımalı ve UTC gün değişiminde 1 kredi yenilenmeli.
- Üç analiz odağı da farklı ve geçerli sonuç üretmeli.
- Sembol haritası, düşünme sorusu, küçük adım ve örüntü izi görünmeli.
- Rüya geçmişi, içerik bildirimi ve şifre onaylı hesap silme çalışmalı.
- Satış kapalıyken “Kredi Al” görünmemeli; açıkken paketler Play fiyatıyla görünmeli ve kredi hemen eklenmeli.
- Uygulamada reklam, reklam gizlilik menüsü veya reklam ağı isteği bulunmamalı.

## 5. Son teknik doğrulama

```bash
npm ci
npm run check
npx expo prebuild --platform android --clean
eas build --platform android --profile production
```

Internal testing’de en az iki fiziksel Android cihazda ve farklı ekran boyutlarında smoke test yapın.
