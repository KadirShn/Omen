import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

interface EnergyBarProps {
  credits: number | null;
  purchasedCredits: number;
  isDeveloper: boolean;
  nextRefreshAt: string | null;
  isAnonymous: boolean;
  onBuy?: () => void;
}

export function EnergyBar({
  credits, purchasedCredits, isDeveloper, nextRefreshAt, isAnonymous, onBuy,
}: EnergyBarProps) {
  if (credits === null) return null;

  const dailyMax = isAnonymous ? 1 : 2;
  const total = credits + purchasedCredits;
  const refreshLabel = nextRefreshAt
    ? new Date(nextRefreshAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })
    : "00:00";

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Ionicons name="sparkles" size={16} color="#c084fc" />
          <Text style={styles.energyLabel}>ANALİZ KREDİSİ</Text>
        </View>
        <Text style={styles.creditsText}>
          {isDeveloper ? "∞" : total > dailyMax ? total : `${total} / ${dailyMax}`}
        </Text>
      </View>

      {!isDeveloper && (
        <View style={styles.creditRow}>
          {Array.from({ length: dailyMax }, (_, index) => (
            <View key={index} style={[styles.creditDot, index < credits && styles.creditDotActive]} />
          ))}
        </View>
      )}

      <Text style={styles.helperText}>
        {isDeveloper
          ? "Geliştirici hesabı: sınırsız analiz"
          : isAnonymous
            ? "Hesabını doğrula; günlük yenilenen kredilere eriş."
            : `Her gün 1 kredi yenilenir · sonraki yenileme ${refreshLabel}`}
      </Text>

      {!isDeveloper && (purchasedCredits > 0 || onBuy) && (
        <View style={styles.purchasedRow}>
          <Text style={styles.purchasedText}>
            {purchasedCredits > 0 ? `Satın alınan: ${purchasedCredits} kredi` : "Daha fazla analiz ister misin?"}
          </Text>
          {onBuy && (
            <TouchableOpacity accessibilityRole="button" style={styles.buyButton} onPress={onBuy}>
              <Text style={styles.buyText}>Kredi Al</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginVertical: 16, padding: 16, borderRadius: 18, backgroundColor: "rgba(26,11,46,.68)", borderWidth: 1, borderColor: "rgba(192,132,252,.28)" },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  energyLabel: { color: "rgba(232,220,248,.78)", fontSize: 12, fontWeight: "800", letterSpacing: 1.2 },
  creditsText: { color: "#fff", fontSize: 19, fontWeight: "900", fontVariant: ["tabular-nums"] },
  creditRow: { flexDirection: "row", gap: 8, paddingTop: 13 },
  creditDot: { flex: 1, height: 7, borderRadius: 4, backgroundColor: "rgba(255,255,255,.1)" },
  creditDotActive: { backgroundColor: "#9f67d2" },
  helperText: { color: "rgba(232,220,248,.55)", fontSize: 11, lineHeight: 16, paddingTop: 10 },
  purchasedRow: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 10 },
  purchasedText: { flex: 1, color: "#e8dcf8", fontSize: 13, fontWeight: "600" },
  buyButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 18, borderRadius: 22, borderWidth: 1, borderColor: "#c084fc" },
  buyText: { color: "#c084fc", fontSize: 13, fontWeight: "800" },
});
