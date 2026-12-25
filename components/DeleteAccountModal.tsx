import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";

interface DeleteAccountModalProps {
  isDeleting: boolean;
  error: string;
  onConfirm: (password: string) => void;
  onClose: () => void;
}

export function DeleteAccountModal({ isDeleting, error, onConfirm, onClose }: DeleteAccountModalProps) {
  const [password, setPassword] = useState("");
  const isDisabled = isDeleting || !password;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => { if (!isDeleting) onClose(); }}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.container}>
        <View accessibilityViewIsModal style={styles.card}>
          <Text style={styles.title}>Son onay</Text>
          <Text style={styles.subtitle}>
            Hesabın ve tüm rüyaların kalıcı olarak silinecek. Onaylamak için şifreni yaz.
          </Text>
          <TextInput
            accessibilityLabel="Şifre"
            style={styles.input}
            placeholder="Şifre"
            placeholderTextColor="rgba(192,132,252,.4)"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            editable={!isDeleting}
            value={password}
            onChangeText={setPassword}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: isDisabled }}
            style={[styles.deleteButton, isDisabled && styles.disabled]}
            disabled={isDisabled}
            onPress={() => onConfirm(password)}
          >
            {isDeleting
              ? <ActivityIndicator color="#fff" />
              : <Text style={styles.deleteText}>Kalıcı Olarak Sil</Text>}
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={styles.cancelButton} disabled={isDeleting} onPress={onClose}>
            <Text style={styles.cancelText}>Vazgeç</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 28, backgroundColor: "rgba(0,0,0,.7)" },
  card: { backgroundColor: "#1a0b2e", borderRadius: 20, borderWidth: 1, borderColor: "rgba(192,132,252,.35)", padding: 22 },
  title: { color: "#fff", fontSize: 19, fontWeight: "800" },
  subtitle: { color: "rgba(232,220,248,.7)", fontSize: 14, lineHeight: 20, marginTop: 6, marginBottom: 16 },
  input: { color: "#fff", fontSize: 16, padding: 14, borderRadius: 13, borderWidth: 1, borderColor: "rgba(192,132,252,.3)", backgroundColor: "rgba(0,0,0,.3)" },
  error: { color: "#ff8aaa", fontSize: 13, fontWeight: "600", marginTop: 10 },
  deleteButton: { minHeight: 50, justifyContent: "center", alignItems: "center", marginTop: 16, borderRadius: 13, backgroundColor: "#c2185b" },
  disabled: { opacity: 0.5 },
  deleteText: { color: "#fff", fontSize: 15, fontWeight: "800" },
  cancelButton: { minHeight: 48, justifyContent: "center", alignItems: "center" },
  cancelText: { color: "#c084fc", fontSize: 15, fontWeight: "700" },
});
