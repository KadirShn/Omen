import { Ionicons } from "@expo/vector-icons";
import { Href, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useAuth } from "../context/AuthContext";
import { usePurchases } from "../context/PurchasesContext";
import { useCredits } from "../hooks/useCredits";
import { useTopSpacing } from "../hooks/useTopSpacing";
import { legalUrls } from "../utils/api";
import { CreditOffer } from "../utils/creditPacks";

export default function CreditsScreen() {
  const { isAnonymous } = useAuth();
  const topSpacing = useTopSpacing(52);
  const { credits, purchasedCredits, salesEnabled } = useCredits();
  const { buyingId, loadOffers, buy, checkPurchases } = usePurchases();
  const router = useRouter();
  const [offers, setOffers] = useState<CreditOffer[] | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  const load = useCallback(async () => {
    setOffers(null);
    try {
      setOffers(await loadOffers());
    } catch (error) {
      console.warn("[Purchases] Packs could not be loaded", error);
      setOffers([]);
    }
  }, [loadOffers]);

  useEffect(() => {
    if (salesEnabled && !isAnonymous) load();
  }, [salesEnabled, isAnonymous, load]);

  const check = async () => {
    setIsChecking(true);
    await checkPurchases();
    setIsChecking(false);
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <View style={[styles.header, { paddingTop: topSpacing }]}>
        <TouchableOpacity accessibilityLabel="Geri" accessibilityRole="button" hitSlop={10} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={27} color="#c084fc" />
        </TouchableOpacity>
        <Text style={styles.title}>Analiz Kredileri</Text>
        <View style={{ width: 27 }} />
      </View>

      {credits === null ? (
        <ActivityIndicator style={styles.loader} size="large" color="#c084fc" />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.balance}>
            <Balance label="Ücretsiz" value={credits} />
            <Balance label="Satın alınan" value={purchasedCredits} />
          </View>

          {!salesEnabled ? (
            <Message text="Kredi paketleri henüz satışta değil. Ücretsiz krediyle devam edebilirsin." />
          ) : isAnonymous ? (
            <Message
              text="Kredi satın almak için önce hesabını doğrula. Böylece telefon değiştirsen de kredilerin seninle gelir."
              action="Hesabını Bağla"
              onPress={() => router.push("/auth" as Href)}
            />
          ) : offers === null ? (
            <ActivityIndicator style={styles.offersLoader} size="large" color="#c084fc" />
          ) : offers.length === 0 ? (
            <Message text="Paketler Google Play'den alınamadı. Bağlantını kontrol edip tekrar dene." action="Tekrar Dene" onPress={load} />
          ) : (
            offers.map((offer) => (
              <Offer
                key={offer.id}
                offer={offer}
                isBuying={buyingId === offer.id}
                isDisabled={buyingId !== null}
                onPress={() => buy(offer.id)}
              />
            ))
          )}

          <View style={styles.facts}>
            <Fact icon="refresh-outline" text="Analiz tamamlanamazsa kredin iade edilir." />
            {salesEnabled && <>
              <Fact icon="infinite-outline" text="Satın alınan kredilerin süresi dolmaz." />
              <Fact icon="gift-outline" text="Önce ücretsiz kredin kullanılır; günlük yenileme aynen devam eder." />
              <Fact icon="lock-closed-outline" text="Ödemeyi Google Play alır; kart bilgilerin Omen'e ulaşmaz." />
            </>}
          </View>

          {!isAnonymous && salesEnabled && (
            <TouchableOpacity accessibilityRole="button" style={styles.link} disabled={isChecking} onPress={check}>
              {isChecking
                ? <ActivityIndicator color="#c084fc" />
                : <Text style={styles.linkText}>Satın Alımlarımı Kontrol Et</Text>}
            </TouchableOpacity>
          )}
          <TouchableOpacity accessibilityRole="link" style={styles.link} onPress={() => Linking.openURL(legalUrls.privacy)}>
            <Text style={styles.linkText}>Gizlilik Politikası</Text>
          </TouchableOpacity>
          <Text style={styles.disclaimer}>
            Yorumlar yapay zekâ ile üretilir; eğlence ve kişisel farkındalık içindir.
          </Text>
        </ScrollView>
      )}
    </View>
  );
}

function Balance({ label, value }: { label: string; value: number }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value} kredi`} style={styles.balanceItem}>
      <Text style={styles.balanceLabel}>{label}</Text>
      <Text style={styles.balanceValue}>{value}</Text>
    </View>
  );
}

function Offer({ offer, isBuying, isDisabled, onPress }: {
  offer: CreditOffer; isBuying: boolean; isDisabled: boolean; onPress: () => void;
}) {
  const { credits, displayPrice, unitPrice, isRecommended } = offer;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`${credits} analiz, ${displayPrice}`}
      accessibilityState={{ disabled: isDisabled, busy: isBuying }}
      style={[styles.offer, isRecommended && styles.offerRecommended, isDisabled && !isBuying && styles.offerDisabled]}
      disabled={isDisabled}
      onPress={onPress}
    >
      <View style={styles.offerText}>
        <View style={styles.offerTitleRow}>
          <Text style={styles.offerTitle}>{credits} analiz</Text>
          {isRecommended && <Text style={styles.badge}>Önerilen</Text>}
        </View>
        {unitPrice && <Text style={styles.offerUnit}>Analiz başına {unitPrice}</Text>}
      </View>
      <View style={styles.price}>
        {isBuying ? <ActivityIndicator color="#120a1f" /> : <Text style={styles.priceText}>{displayPrice}</Text>}
      </View>
    </TouchableOpacity>
  );
}

function Fact({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={styles.fact}>
      <Ionicons name={icon} size={18} color="#c084fc" />
      <Text style={styles.factText}>{text}</Text>
    </View>
  );
}

function Message({ text, action, onPress }: { text: string; action?: string; onPress?: () => void }) {
  return (
    <View style={styles.message}>
      <Text style={styles.messageText}>{text}</Text>
      {action && (
        <TouchableOpacity accessibilityRole="button" style={styles.messageButton} onPress={onPress}>
          <Text style={styles.messageButtonText}>{action}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#120a1f" },
  header: { paddingHorizontal: 22, paddingBottom: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: "rgba(192,132,252,.2)" },
  title: { color: "#fff", fontSize: 20, fontWeight: "800" },
  loader: { flex: 1 },
  content: { padding: 18, paddingBottom: 48, gap: 14 },
  balance: { flexDirection: "row", gap: 12, backgroundColor: "#1a0b2e", borderWidth: 1, borderColor: "rgba(192,132,252,.25)", borderRadius: 16, padding: 17 },
  balanceItem: { flex: 1 },
  balanceLabel: { color: "rgba(232,220,248,.62)", fontSize: 12 },
  balanceValue: { color: "#fff", fontSize: 32, fontWeight: "700", marginTop: 2 },
  offersLoader: { paddingVertical: 60 },
  offer: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 82, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: "rgba(192,132,252,.25)", backgroundColor: "#1a0b2e" },
  offerRecommended: { borderColor: "#c084fc", borderWidth: 2, backgroundColor: "#251040" },
  offerDisabled: { opacity: 0.5 },
  offerText: { flex: 1, gap: 4 },
  offerTitleRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  offerTitle: { color: "#fff", fontSize: 18, fontWeight: "800" },
  offerUnit: { color: "rgba(232,220,248,.7)", fontSize: 13 },
  badge: { color: "#e8dcf8", fontSize: 11, fontWeight: "800", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(192,132,252,.3)" },
  price: { minWidth: 96, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, borderRadius: 22, backgroundColor: "#c084fc" },
  priceText: { color: "#120a1f", fontSize: 15, fontWeight: "900" },
  facts: { gap: 10, paddingVertical: 6 },
  fact: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  factText: { flex: 1, color: "rgba(232,220,248,.8)", fontSize: 13, lineHeight: 19 },
  link: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  linkText: { color: "#c084fc", fontSize: 14, fontWeight: "700" },
  disclaimer: { color: "rgba(232,220,248,.6)", fontSize: 11, lineHeight: 16, textAlign: "center" },
  message: { alignItems: "center", gap: 16, paddingVertical: 28, paddingHorizontal: 18 },
  messageText: { color: "rgba(232,220,248,.8)", fontSize: 15, lineHeight: 22, textAlign: "center" },
  messageButton: { minHeight: 46, justifyContent: "center", paddingHorizontal: 26, borderRadius: 25, backgroundColor: "#c084fc" },
  messageButtonText: { color: "#120a1f", fontSize: 15, fontWeight: "800" },
});
