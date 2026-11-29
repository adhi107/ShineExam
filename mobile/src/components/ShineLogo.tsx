import React from "react";
import { View, Text, StyleSheet, Image } from "react-native";
import { useTenant } from "../context/TenantContext";

interface ShineLogoProps {
  size?: "sm" | "md" | "lg";
  showText?: boolean;
  inverse?: boolean;
  compact?: boolean;
}

export const ShineLogo: React.FC<ShineLogoProps> = ({
  size = "md",
  showText = true,
  inverse = false,
  compact = false,
}) => {
  const { tenant, theme } = useTenant();

  const getDimension = () => {
    switch (size) {
      case "sm":
        return { iconSize: 28, fontSize: 15, subSize: 9 };
      case "lg":
        return { iconSize: 48, fontSize: 24, subSize: 12 };
      case "md":
      default:
        return { iconSize: 36, fontSize: 18, subSize: 10 };
    }
  };

  const dim = getDimension();
  const brandTitle = tenant?.brandTitle || tenant?.name || theme.brandTitle || "SHINE EXAM";

  return (
    <View style={styles.container}>
      {tenant?.logoUrl ? (
        <Image
          source={{ uri: tenant.logoUrl }}
          style={{ width: dim.iconSize, height: dim.iconSize, borderRadius: 8 }}
          resizeMode="contain"
        />
      ) : (
        <View
          style={[
            styles.iconBox,
            {
              width: dim.iconSize,
              height: dim.iconSize,
              backgroundColor: theme.primaryColor || "#2563eb",
            },
          ]}
        >
          <Text style={[styles.iconText, { fontSize: dim.fontSize * 0.9 }]}>⚡</Text>
        </View>
      )}

      {showText && !compact && (
        <View style={styles.textContainer}>
          <Text
            style={[
              styles.title,
              { fontSize: dim.fontSize, color: inverse ? "#ffffff" : "#0f172a" },
            ]}
            numberOfLines={1}
          >
            {brandTitle}
          </Text>
          <Text
            style={[
              styles.subtitle,
              { fontSize: dim.subSize, color: inverse ? "#94a3b8" : "#64748b" },
            ]}
          >
            EXAM PORTAL
          </Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconBox: {
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#2563eb",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  iconText: {
    color: "#ffffff",
  },
  textContainer: {
    justifyContent: "center",
  },
  title: {
    fontWeight: "900",
    color: "#0f172a",
    letterSpacing: -0.3,
  },
  subtitle: {
    fontWeight: "700",
    color: "#64748b",
    letterSpacing: 1.2,
    marginTop: -2,
  },
});

export default ShineLogo;
