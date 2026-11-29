import React from "react";
import { View, Text, StyleSheet, Modal, TouchableOpacity } from "react-native";

export type AlertVariant = "info" | "warning" | "error" | "suspended" | "success";

interface AlertDialogProps {
  visible: boolean;
  title: string;
  message: string;
  variant?: AlertVariant;
  buttonText?: string;
  onClose: () => void;
}

export const AlertDialog: React.FC<AlertDialogProps> = ({
  visible,
  title,
  message,
  variant = "info",
  buttonText = "OK",
  onClose,
}) => {
  if (!visible) return null;

  const getVariantStyles = () => {
    switch (variant) {
      case "suspended":
      case "error":
        return { icon: "🚫", color: "#ef4444", bg: "#dc2626" };
      case "warning":
        return { icon: "⚠️", color: "#f59e0b", bg: "#d97706" };
      case "success":
        return { icon: "✅", color: "#10b981", bg: "#059669" };
      case "info":
      default:
        return { icon: "ℹ️", color: "#3b82f6", bg: "#2563eb" };
    }
  };

  const vConfig = getVariantStyles();

  return (
    <Modal visible={visible} transparent={true} animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.dialogCard}>
          <Text style={styles.icon}>{vConfig.icon}</Text>
          <Text style={[styles.title, { color: variant === "suspended" ? "#dc2626" : "#0f172a" }]}>
            {title}
          </Text>
          <Text style={styles.message}>{message}</Text>

          <TouchableOpacity
            style={[styles.btn, { backgroundColor: vConfig.bg }]}
            onPress={onClose}
            activeOpacity={0.8}
          >
            <Text style={styles.btnText}>{buttonText}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.65)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    zIndex: 10000,
  },
  dialogCard: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 24,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 10,
  },
  icon: {
    fontSize: 36,
    marginBottom: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 8,
    textAlign: "center",
  },
  message: {
    fontSize: 13,
    color: "#475569",
    lineHeight: 19,
    textAlign: "center",
    marginBottom: 20,
  },
  btn: {
    width: "100%",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#ffffff",
  },
});

export default AlertDialog;
