import { Linking, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { legalUrls } from "../utils/api";

interface AiConsentModalProps {
  visible: boolean;
  onAccept: () => void;
  onClose: () => void;
}

/** App Store rule 5.1.2(i): name the AI services and ask before any dream is sent to them. */
export function AiConsentModal({ visible, onAccept, onClose }: AiConsentModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <View accessibilityViewIsModal style={styles.card}>
          <ScrollView bounces={false}>
            <Text accessibilityRole="header" style={styles.title}>Rüyan yapay zekâ ile yorumlanır</Text>
            <Text style={styles.text}>Devam edersen şu bilgiler paylaşılır:</Text>
            <Text style={styles.item}>
              <Text style={styles.strong}>Google Gemini: </Text>
              yazdığın rüya ve karşılaştırma için varsa bir önceki rüyan.
            </Text>
            <Text style={styles.item}>
              <Text style={styles.strong}>Pollinations.ai: </Text>
              görsel çizilsin diye rüyandan türetilen kısa bir sahne açıklaması.
            </Text>
            <Text style={styles.text}>
              E-postan ve hesap bilgilerin paylaşılmaz. Google, gönderilen metinleri hizmetlerini geliştirmek için
              kullanabilir; rüyana gerçek isim, adres veya telefon yazma.
            </Text>
          </ScrollView>
          <TouchableOpacity accessibilityRole="button" style={styles.acceptButton} onPress={onAccept}>
            <Text style={styles.acceptText}>İzin Ver ve Yorumla</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={styles.linkButton} onPress={onClose}>
            <Text style={styles.linkText}>Vazgeç</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="link" style={styles.linkButton} onPress={() => Linking.openURL(legalUrls.privacy)}>
            <Text style={styles.linkText}>Gizlilik Politikası</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 24, paddingVertical: 60, backgroundColor: "rgba(0,0,0,.7)" },
  card: { flexShrink: 1, backgroundColor: "#1a0b2e", borderRadius: 20, borderWidth: 1, borderColor: "rgba(192,132,252,.35)", padding: 22 },
  title: { color: "#fff", fontSize: 20, fontWeight: "800", marginBottom: 12 },
  text: { color: "rgba(232,220,248,.8)", fontSize: 14, lineHeight: 21, marginBottom: 12 },
  item: { color: "#e8dcf8", fontSize: 14, lineHeight: 21, marginBottom: 10, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: "rgba(192,132,252,.5)" },
  strong: { color: "#fff", fontWeight: "800" },
  acceptButton: { minHeight: 50, justifyContent: "center", alignItems: "center", borderRadius: 25, backgroundColor: "#c084fc", marginTop: 6 },
  acceptText: { color: "#120a1f", fontSize: 15, fontWeight: "900" },
  linkButton: { minHeight: 44, justifyContent: "center", alignItems: "center" },
  linkText: { color: "#c084fc", fontSize: 14, fontWeight: "700" },
});
