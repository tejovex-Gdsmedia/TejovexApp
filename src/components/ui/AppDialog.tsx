import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { colors } from "../../constants/colors";
import { isWeb } from "../../constants/layout";
import { webData } from "../../web/globalStyles";

interface AppDialogProps {
  visible: boolean;
  title: string;
  message: string;
  onDismiss: () => void;
  /** If set, shows Cancel + this button. Otherwise shows a single OK button. */
  confirmText?: string;
  confirmStyle?: "default" | "destructive";
  onConfirm?: () => void;
  /** Label for the single OK button (default: "OK"). */
  okText?: string;
  /** If set (and confirmText isn't), shows a Copy button alongside OK that copies this value. */
  copyText?: string;
}

export default function AppDialog({
  visible,
  title,
  message,
  onDismiss,
  confirmText,
  confirmStyle = "default",
  onConfirm,
  okText = "OK",
  copyText,
}: AppDialogProps) {
  const isConfirm = Boolean(confirmText);
  const hasCopy = Boolean(copyText) && !isConfirm;
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (visible) setCopied(false);
  }, [visible]);

  const handleCopy = async () => {
    await Clipboard.setStringAsync(copyText ?? "");
    setCopied(true);
  };

  return (
    <Modal
      transparent
      visible={visible}
      // Callers clear the text as they close, so a fade-out would show an empty box.
      animationType={isWeb ? "none" : "fade"}
      statusBarTranslucent
      onRequestClose={onDismiss}
    >
      <Pressable style={styles.backdrop} onPress={isConfirm ? undefined : onDismiss}>
        <View style={styles.card} role="alertdialog" aria-label={title} {...webData({ pop: "" })}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>

          {isConfirm ? (
            <View style={styles.row}>
              <Pressable accessibilityRole="button" style={[styles.btn, styles.btnCancel]} onPress={onDismiss}>
                <Text style={styles.btnCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                style={[
                  styles.btn,
                  confirmStyle === "destructive" ? styles.btnDestructive : styles.btnPrimary,
                ]}
                onPress={() => { onConfirm?.(); onDismiss(); }}
              >
                <Text style={styles.btnActionText}>{confirmText}</Text>
              </Pressable>
            </View>
          ) : hasCopy ? (
            <View style={styles.row}>
              <Pressable accessibilityRole="button" style={[styles.btn, styles.btnCancel]} onPress={onDismiss}>
                <Text style={styles.btnCancelText}>{okText}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={[styles.btn, styles.btnPrimary]} onPress={handleCopy}>
                <Text style={styles.btnActionText}>{copied ? "Copied!" : "Copy"}</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable accessibilityRole="button" style={[styles.btn, styles.btnPrimary, styles.btnFull]} onPress={onDismiss}>
              <Text style={styles.btnActionText}>{okText}</Text>
            </Pressable>
          )}
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  card: {
    width: "100%",
    maxWidth: 400,
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 24,
    shadowColor: colors.primaryDeep,
    shadowOpacity: 0.18,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: "600",
    color: colors.text,
    marginBottom: 8,
      },
  message: {
    fontSize: 14,
    color: colors.muted,
        lineHeight: 20,
    marginBottom: 20,
  },
  row: {
    flexDirection: "row",
    gap: 10,
  },
  btn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  btnFull: { flex: undefined, width: "100%" },
  btnCancel: { backgroundColor: colors.backgroundAlt },
  btnPrimary: { backgroundColor: colors.primary },
  btnDestructive: { backgroundColor: colors.danger },
  btnCancelText: { fontSize: 14, fontWeight: "600", color: colors.text },
  btnActionText: { fontSize: 14, fontWeight: "600", color: colors.white },
});
