import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { Href, useRouter } from "expo-router";
import React, { useState } from "react";
import { EmailAuthProvider, reauthenticateWithCredential } from "firebase/auth";
import { ActivityIndicator, Alert, Linking, Platform, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { DeleteAccountModal } from "../components/DeleteAccountModal";
import { useAuth } from "../context/AuthContext";
import { useCredits } from "../hooks/useCredits";
import { useTopSpacing } from "../hooks/useTopSpacing";
import { deleteAccountAndData, legalUrls } from "../utils/api";

export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const { credits, purchasedCredits, salesEnabled } = useCredits();
  const router = useRouter();
  const topSpacing = useTopSpacing(42);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const handleLogout = () => {
    Alert.alert("Çıkış Yap", "Hesabından çıkmak istediğine emin misin?", [
      { text: "Vazgeç", style: "cancel" },
      { text: "Çıkış Yap", style: "destructive", onPress: async () => {
        await logout();
        router.replace("/");
      } },
    ]);
  };

  const deleteAccount = async (password: string) => {
    if (!user?.email) return;
    setIsDeleting(true);
    setDeleteError("");
    try {
      // Firebase only deletes accounts right after a sign-in.
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
    } catch (error) {
      const code = (error as { code?: string }).code;
      setDeleteError(
        code === "auth/network-request-failed"
          ? "Bağlantı kurulamadı. İnternetini kontrol et."
          : code === "auth/too-many-requests"
            ? "Çok fazla deneme yapıldı. Biraz sonra tekrar dene."
            : "Şifre hatalı. Tekrar dene.",
      );
      setIsDeleting(false);
      return;
    }
    try {
      await deleteAccountAndData(user);
      setIsDeleteModalOpen(false);
      await logout();
      Alert.alert("Hesap silindi", "Hesabın ve rüya geçmişin kalıcı olarak silindi.");
      router.replace("/");
    } catch {
      setIsDeleteModalOpen(false);
      Alert.alert("Silme tamamlanamadı", "Bağlantını kontrol edip tekrar dene. Sorun sürerse web silme sayfasını kullanabilirsin.");
    } finally {
      setIsDeleting(false);
    }
  };

  const confirmDeletion = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    Alert.alert(
      "Hesabı ve tüm verileri sil",
      `Bu işlem hesabını, profilini ve tüm rüya geçmişini kalıcı olarak siler.${
        purchasedCredits > 0 ? ` Satın aldığın ${purchasedCredits} kredi de silinir.` : ""
      } Geri alınamaz.`,
      [
        { text: "Vazgeç", style: "cancel" },
        { text: "Devam Et", style: "destructive", onPress: () => {
          setDeleteError("");
          setIsDeleteModalOpen(true);
        } },
      ],
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />
      <LinearGradient colors={["#1a0b2e", "#0d0417", "#000"]} style={StyleSheet.absoluteFill} />
      {isDeleteModalOpen && (
        <DeleteAccountModal
          isDeleting={isDeleting}
          error={deleteError}
          onConfirm={deleteAccount}
          onClose={() => setIsDeleteModalOpen(false)}
        />
      )}
      <TouchableOpacity accessibilityLabel="Geri" style={[styles.backButton, { top: topSpacing }]} onPress={() => router.back()}>
        <Ionicons name="arrow-back" size={27} color="#c084fc" />
      </TouchableOpacity>

      <ScrollView contentContainerStyle={[styles.content, { paddingTop: topSpacing + 63 }]}>
        <Ionicons name="person-circle" size={88} color="#e8dcf8" />
        <Text style={styles.title}>Rüya Gözcüsü</Text>
        <Text style={styles.versionBadge}>OMEN 2.0 · REKLAMSIZ</Text>
        <Text style={styles.email}>{user?.email}</Text>

        <View style={styles.statsCard}>
          <Text style={styles.statsLabel}>MİSTİK ENERJİ</Text>
          <Text style={styles.statsValue}>{credits === null ? "…" : credits + purchasedCredits} ✨</Text>
        </View>

        {salesEnabled && (
          <MenuButton icon="sparkles-outline" label="Kredi Al" onPress={() => router.push("/credits" as Href)} />
        )}
        <MenuButton icon="book-outline" label="Rüya Geçmişim" onPress={() => router.push("/history" as Href)} />
        <MenuButton icon="analytics-outline" label="Rüya İçgörülerim" onPress={() => router.push("/insights" as Href)} />
        <MenuButton icon="shield-checkmark-outline" label="Gizlilik Politikası" onPress={() => Linking.openURL(legalUrls.privacy)} />
        <MenuButton icon="log-out-outline" label="Çıkış Yap" onPress={handleLogout} />

        <TouchableOpacity style={styles.deleteButton} onPress={confirmDeletion} disabled={isDeleting}>
          {isDeleting ? <ActivityIndicator color="#ff4d7d" /> : <>
            <Ionicons name="trash-outline" size={20} color="#ff4d7d" />
            <Text style={styles.deleteText}>Hesabımı ve Verilerimi Sil</Text>
          </>}
        </TouchableOpacity>
        <TouchableOpacity onPress={() => Linking.openURL(legalUrls.deletion)}>
          <Text style={styles.webDelete}>Web üzerinden silme talebi</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

function MenuButton({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" style={styles.menuButton} onPress={onPress}>
      <Ionicons name={icon} size={21} color="#c084fc" />
      <Text style={styles.menuText}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,.35)" />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  backButton: { position: "absolute", left: 22, zIndex: 10, width: 42, height: 42, justifyContent: "center", alignItems: "center", borderRadius: 21, backgroundColor: "rgba(26,11,46,.75)", borderWidth: 1, borderColor: "rgba(192,132,252,.3)" },
  content: { alignItems: "center", paddingHorizontal: 28, paddingBottom: 50 },
  title: { fontSize: 29, fontFamily: Platform.OS === "ios" ? "Georgia" : "serif", color: "#fff", letterSpacing: 3, marginTop: 6 },
  versionBadge: { color: "#c084fc", fontSize: 10, fontWeight: "900", letterSpacing: 1.5, marginTop: 10 },
  email: { fontSize: 14, color: "rgba(255,255,255,.55)", marginTop: 8, marginBottom: 24 },
  statsCard: { width: "100%", backgroundColor: "rgba(20,10,30,.75)", borderWidth: 1, borderColor: "rgba(192,132,252,.35)", borderRadius: 18, paddingVertical: 18, alignItems: "center", marginBottom: 22 },
  statsLabel: { color: "rgba(255,255,255,.5)", fontSize: 11, letterSpacing: 3 },
  statsValue: { color: "#c084fc", fontSize: 34, fontWeight: "900", marginTop: 7 },
  menuButton: { width: "100%", minHeight: 54, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 17, marginBottom: 10, borderRadius: 14, backgroundColor: "rgba(26,11,46,.65)", borderWidth: 1, borderColor: "rgba(192,132,252,.2)" },
  menuText: { flex: 1, color: "#eee", fontSize: 15, fontWeight: "600" },
  deleteButton: { width: "100%", minHeight: 54, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 9, marginTop: 18, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,0,85,.45)", backgroundColor: "rgba(255,0,85,.08)" },
  deleteText: { color: "#ff4d7d", fontWeight: "700" },
  webDelete: { color: "rgba(255,255,255,.5)", textDecorationLine: "underline", padding: 16, fontSize: 12 },
});
