import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";

const reasons = [
  { value: "offensive", label: "Uygunsuz / saldırgan" },
  { value: "unsafe", label: "Tehlikeli yönlendirme" },
  { value: "misleading", label: "Yanıltıcı içerik" },
];

interface ReportMenuProps {
  visible: boolean;
  onSelect: (reason: string) => void;
  onClose: () => void;
}

// Android's Alert shows at most three buttons, which would drop "Vazgeç".
export function ReportMenu({ visible, onSelect, onClose }: ReportMenuProps) {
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
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View accessibilityViewIsModal style={styles.card}>
          <Text style={styles.title}>AI çıktısını bildir</Text>
          <Text style={styles.subtitle}>Bu çıktıda ne sorun var?</Text>
          {reasons.map(({ value, label }) => (
            <TouchableOpacity
              key={value}
              accessibilityRole="button"
              style={styles.reasonButton}
              onPress={() => onSelect(value)}
            >
              <Text style={styles.reasonText}>{label}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity accessibilityRole="button" style={styles.cancelButton} onPress={onClose}>
            <Text style={styles.cancelText}>Vazgeç</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 28, backgroundColor: "rgba(0,0,0,.7)" },
  card: { backgroundColor: "#1a0b2e", borderRadius: 20, borderWidth: 1, borderColor: "rgba(192,132,252,.35)", padding: 22 },
  title: { color: "#fff", fontSize: 19, fontWeight: "800" },
  subtitle: { color: "rgba(232,220,248,.7)", fontSize: 14, marginTop: 6, marginBottom: 16 },
  reasonButton: { minHeight: 50, justifyContent: "center", paddingHorizontal: 16, marginBottom: 10, borderRadius: 13, borderWidth: 1, borderColor: "rgba(192,132,252,.3)", backgroundColor: "rgba(192,132,252,.08)" },
  reasonText: { color: "#e8dcf8", fontSize: 15, fontWeight: "600" },
  cancelButton: { minHeight: 48, justifyContent: "center", alignItems: "center" },
  cancelText: { color: "#c084fc", fontSize: 15, fontWeight: "700" },
});
