import React from "react";
import { View, Text, StyleSheet } from "react-native";

interface BadgeProps {
  label: string;
  variant?: "success" | "danger" | "warning" | "info" | "neutral" | "primary";
  size?: "sm" | "md";
}

export const Badge: React.FC<BadgeProps> = ({ label, variant = "info", size = "md" }) => {
  const getStyles = () => {
    switch (variant) {
      case "success":
        return { bg: "#ecfdf5", text: "#059669", border: "#a7f3d0" };
      case "danger":
        return { bg: "#fef2f2", text: "#dc2626", border: "#fecaca" };
      case "warning":
        return { bg: "#fffbeb", text: "#d97706", border: "#fde68a" };
      case "neutral":
        return { bg: "#f1f5f9", text: "#475569", border: "#cbd5e1" };
      case "primary":
      case "info":
      default:
        return { bg: "#eff6ff", text: "#2563eb", border: "#bfdbfe" };
    }
  };

  const styleConfig = getStyles();
  const isSm = size === "sm";

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: styleConfig.bg,
          borderColor: styleConfig.border,
          paddingHorizontal: isSm ? 6 : 8,
          paddingVertical: isSm ? 2 : 3,
        },
      ]}
    >
      <Text
        style={[
          styles.badgeText,
          {
            color: styleConfig.text,
            fontSize: isSm ? 10 : 11,
          },
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    borderWidth: 1,
    borderRadius: 6,
    alignSelf: "flex-start",
  },
  badgeText: {
    fontWeight: "800",
    letterSpacing: 0.2,
  },
});

export default Badge;
