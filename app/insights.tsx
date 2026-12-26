import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Href, useRouter } from "expo-router";
import { collection, getDocsFromServer, limit, orderBy, query, where } from "firebase/firestore";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { MoodChart } from "../components/MoodChart";
import { useAuth } from "../context/AuthContext";
import { useTopSpacing } from "../hooks/useTopSpacing";
import { db } from "../utils/firebaseConfig";
import {
  buildInsights, DreamRecord, formatDreamDate, formatScore, InsightPeriod, Insights, SymbolInsight, toDreamRecord,
} from "../utils/insights";

const PERIODS: { value: InsightPeriod; label: string; previous: string }[] = [
  { value: 7, label: "7 gün", previous: "önceki 7 güne" },
  { value: 28, label: "4 hafta", previous: "önceki 4 haftaya" },
  { value: 84, label: "12 hafta", previous: "önceki 12 haftaya" },
];
const TABS = [
  { value: "emotions", label: "Duygular", icon: "heart-outline" },
  { value: "symbols", label: "Semboller", icon: "shapes-outline" },
] as const;
// Twice the longest period, so it can be compared with the one before it.
const DAYS_TO_LOAD = 168;
const MAX_SYMBOLS = 30;

export default function InsightsScreen() {
  const { user } = useAuth();
  const topSpacing = useTopSpacing(52);
  const router = useRouter();
  const [dreams, setDreams] = useState<DreamRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [period, setPeriod] = useState<InsightPeriod>(28);
  const [tab, setTab] = useState<(typeof TABS)[number]["value"]>("emotions");

  const load = useCallback(async () => {
    if (!user) return;
    setFailed(false);
    try {
      // getDocs would return an empty list instead of failing while offline.
      const snapshot = await getDocsFromServer(query(
        collection(db, "dream_history"),
        where("uid", "==", user.uid),
        where("createdAt", ">=", new Date(Date.now() - DAYS_TO_LOAD * 86_400_000).toISOString()),
        orderBy("createdAt", "desc"),
        limit(400),
      ));
      setDreams(snapshot.docs.map((entry) => toDreamRecord(entry.id, entry.data())));
    } catch (error) {
      console.warn("[Insights] Dreams could not be loaded", error);
      setFailed(true);
    }
  }, [user]);

  useEffect(() => { load(); }, [load]);

  const insights = dreams && buildInsights(dreams, period);
  const { previous } = PERIODS.find(({ value }) => value === period)!;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: topSpacing }]}>
        <TouchableOpacity accessibilityLabel="Geri" hitSlop={10} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={27} color="#c084fc" />
        </TouchableOpacity>
        <Text style={styles.title}>Rüya İçgörülerim</Text>
        <View style={{ width: 27 }} />
      </View>

      {failed ? (
        <Message icon="cloud-offline-outline" text="Rüyaların yüklenemedi. Bağlantını kontrol edip tekrar dene." action="Tekrar Dene" onPress={load} />
      ) : !insights ? (
        <ActivityIndicator style={styles.loader} size="large" color="#c084fc" />
      ) : dreams.length === 0 ? (
        <Message icon="moon-outline" text="İçgörüler, yorumlattığın rüyalardan oluşur. İlk rüyanı anlat, burası dolmaya başlasın." action="Rüyanı Anlat" onPress={() => router.dismissTo("/" as Href)} />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.periodRow}>
            {PERIODS.map(({ value, label }) => (
              <Segment key={value} label={label} isSelected={value === period} onPress={() => setPeriod(value)} />
            ))}
          </View>

          {insights.dreamCount === 0 ? (
            <Text style={styles.emptyPeriod}>Bu aralıkta kayıtlı rüyan yok. Daha uzun bir aralık seçebilirsin.</Text>
          ) : <>
            <Summary insights={insights} previous={previous} />
            <View style={styles.periodRow}>
              {TABS.map(({ value, label, icon }) => (
                <Segment key={value} label={label} icon={icon} isSelected={value === tab} onPress={() => setTab(value)} />
              ))}
            </View>
            {tab === "emotions" ? <Emotions insights={insights} period={period} /> : <Symbols key={period} symbols={insights.symbols} />}
          </>}

          <Text style={styles.disclaimer}>Bu özet AI yorumlarından hesaplanır; kişisel farkındalık içindir, tıbbi değerlendirme değildir.</Text>
        </ScrollView>
      )}
    </View>
  );
}

function Summary({ insights, previous }: { insights: Insights; previous: string }) {
  const { dreamCount, averageMood, moodChange } = insights;
  return (
    <View style={styles.card}>
      <View style={styles.statRow}>
        <View style={styles.stat}>
          <Text style={styles.statLabel}>Rüya</Text>
          <Text style={styles.statValue}>{dreamCount}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statLabel}>Ortalama ruh hali</Text>
          <Text style={styles.statValue}>
            {averageMood === null ? "–" : formatScore(averageMood)}
            {averageMood !== null && <Text style={styles.statUnit}> /10</Text>}
          </Text>
        </View>
      </View>
      {moodChange !== null && (
        <View style={styles.changeRow}>
          <Ionicons name={moodChange > 0 ? "arrow-up" : moodChange < 0 ? "arrow-down" : "remove"} size={15} color="#e8dcf8" />
          <Text style={styles.changeText}>
            {moodChange === 0
              ? `Ruh halin ${previous} göre aynı.`
              : `Ruh halin ${previous} göre ${formatScore(Math.abs(moodChange))} puan ${moodChange > 0 ? "yükseldi" : "düştü"}.`}
          </Text>
        </View>
      )}
    </View>
  );
}

function Emotions({ insights, period }: { insights: Insights; period: InsightPeriod }) {
  const { emotions, buckets } = insights;
  const highest = Math.max(...emotions.map(({ count }) => count));
  return <>
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{period === 7 ? "Günlük ruh hali" : "Haftalık ruh hali ortalaması"}</Text>
      <MoodChart key={period} buckets={buckets} />
    </View>
    {emotions.length > 0 && (
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Baskın duygular</Text>
        <Text style={styles.cardSubtitle}>Kaç rüyada öne çıktığı</Text>
        {emotions.map(({ name, count }) => (
          <View key={name} accessible accessibilityLabel={`${name}: ${count} rüya`} style={styles.barRow}>
            <Text style={styles.barName}>{name}</Text>
            <View style={styles.barLine}>
              <View style={[styles.bar, { flexGrow: count }]} />
              <Text style={styles.barCount}>{count}</Text>
              <View style={{ flexGrow: highest - count, flexBasis: 0 }} />
            </View>
          </View>
        ))}
      </View>
    )}
  </>;
}

function Symbols({ symbols }: { symbols: SymbolInsight[] }) {
  const [openName, setOpenName] = useState<string | null>(null);
  if (symbols.length === 0) return <Text style={styles.emptyPeriod}>Bu aralıktaki rüyalarda sembol bulunmadı.</Text>;

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Rüyalarındaki semboller</Text>
      <Text style={styles.cardSubtitle}>Anlamını ve geçtiği rüyaları görmek için dokun</Text>
      {symbols.slice(0, MAX_SYMBOLS).map(({ name, count, meaning, dreams }) => {
        const isOpen = name === openName;
        return (
          <View key={name} style={styles.symbol}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              style={styles.symbolRow}
              onPress={() => setOpenName(isOpen ? null : name)}
            >
              <Text style={styles.symbolName}>{name}</Text>
              <Text style={styles.symbolCount}>{count} rüya</Text>
              <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={17} color="rgba(232,220,248,.62)" />
            </TouchableOpacity>
            {isOpen && (
              <View style={styles.symbolDetail}>
                {meaning ? <Text style={styles.symbolMeaning}>{meaning}</Text> : null}
                {dreams.slice(0, 3).map(({ id, createdAt, dream }) => (
                  <View key={id} style={styles.excerpt}>
                    <Text style={styles.excerptDate}>{formatDreamDate(createdAt)}</Text>
                    <Text numberOfLines={2} style={styles.excerptText}>{dream}</Text>
                  </View>
                ))}
                {dreams.length > 3 && <Text style={styles.excerptDate}>ve {dreams.length - 3} rüya daha</Text>}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

function Segment({ label, icon, isSelected, onPress }: {
  label: string; icon?: keyof typeof Ionicons.glyphMap; isSelected: boolean; onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      style={[styles.segment, isSelected && styles.segmentSelected]}
      onPress={() => { Haptics.selectionAsync(); onPress(); }}
    >
      {icon && <Ionicons name={icon} size={16} color={isSelected ? "#120a1f" : "#c084fc"} />}
      <Text style={[styles.segmentText, isSelected && styles.segmentTextSelected]}>{label}</Text>
    </TouchableOpacity>
  );
}

function Message({ icon, text, action, onPress }: {
  icon: keyof typeof Ionicons.glyphMap; text: string; action: string; onPress: () => void;
}) {
  return (
    <View style={styles.message}>
      <Ionicons name={icon} size={44} color="#c084fc" />
      <Text style={styles.messageText}>{text}</Text>
      <TouchableOpacity accessibilityRole="button" style={styles.messageButton} onPress={onPress}>
        <Text style={styles.messageButtonText}>{action}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#120a1f" },
  header: { paddingHorizontal: 22, paddingBottom: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: "rgba(192,132,252,.2)" },
  title: { color: "#fff", fontSize: 20, fontWeight: "800" },
  loader: { flex: 1 },
  content: { padding: 18, paddingBottom: 48, gap: 14 },
  periodRow: { flexDirection: "row", gap: 8 },
  segment: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 13, borderWidth: 1, borderColor: "rgba(192,132,252,.3)", backgroundColor: "rgba(26,11,46,.6)" },
  segmentSelected: { backgroundColor: "#c084fc", borderColor: "#c084fc" },
  segmentText: { color: "#e8dcf8", fontSize: 13, fontWeight: "700" },
  segmentTextSelected: { color: "#120a1f" },
  card: { backgroundColor: "#1a0b2e", borderWidth: 1, borderColor: "rgba(192,132,252,.25)", borderRadius: 16, padding: 17 },
  cardTitle: { color: "#fff", fontSize: 16, fontWeight: "800", marginBottom: 6 },
  cardSubtitle: { color: "rgba(232,220,248,.62)", fontSize: 12, marginBottom: 8 },
  statRow: { flexDirection: "row", gap: 16 },
  stat: { flex: 1 },
  statLabel: { color: "rgba(232,220,248,.62)", fontSize: 12 },
  statValue: { color: "#fff", fontSize: 32, fontWeight: "700", marginTop: 2 },
  statUnit: { color: "rgba(232,220,248,.62)", fontSize: 15, fontWeight: "600" },
  changeRow: { flexDirection: "row", alignItems: "center", gap: 7, marginTop: 12 },
  changeText: { flex: 1, color: "#e8dcf8", fontSize: 13, lineHeight: 18 },
  barRow: { paddingVertical: 7 },
  barName: { color: "#e8dcf8", fontSize: 13, marginBottom: 5 },
  barLine: { flexDirection: "row", alignItems: "center" },
  bar: { flexBasis: 0, height: 10, borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: "#a970f0" },
  barCount: { width: 34, paddingLeft: 8, color: "#fff", fontSize: 13, fontWeight: "700" },
  symbol: { borderTopWidth: 1, borderTopColor: "rgba(232,220,248,.1)" },
  symbolRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10 },
  symbolName: { flex: 1, color: "#fff", fontSize: 15, fontWeight: "700" },
  symbolCount: { color: "rgba(232,220,248,.75)", fontSize: 13 },
  symbolDetail: { paddingBottom: 14, gap: 10 },
  symbolMeaning: { color: "#e8dcf8", fontSize: 13, lineHeight: 20 },
  excerpt: { borderLeftWidth: 2, borderLeftColor: "rgba(192,132,252,.4)", paddingLeft: 11 },
  excerptDate: { color: "rgba(232,220,248,.62)", fontSize: 11, fontWeight: "700" },
  excerptText: { color: "rgba(232,220,248,.8)", fontSize: 13, lineHeight: 19, marginTop: 2 },
  emptyPeriod: { color: "rgba(232,220,248,.7)", fontSize: 14, lineHeight: 20, textAlign: "center", paddingVertical: 36, paddingHorizontal: 20 },
  disclaimer: { color: "rgba(232,220,248,.6)", fontSize: 11, lineHeight: 16, textAlign: "center", paddingHorizontal: 12 },
  message: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 36, gap: 16 },
  messageText: { color: "rgba(232,220,248,.8)", fontSize: 15, lineHeight: 22, textAlign: "center" },
  messageButton: { minHeight: 46, justifyContent: "center", paddingHorizontal: 26, borderRadius: 25, backgroundColor: "#c084fc" },
  messageButtonText: { color: "#120a1f", fontSize: 15, fontWeight: "800" },
});
