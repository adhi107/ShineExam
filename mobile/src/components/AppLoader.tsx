import React from "react";
import { View, Text, StyleSheet, ActivityIndicator } from "react-native";
import { useTenant } from "../context/TenantContext";

interface AppLoaderProps {
  message?: string;
  size?: "small" | "large";
}

export const AppLoader: React.FC<AppLoaderProps> = ({
  message = "Loading...",
  size = "large",
}) => {
  const { theme } = useTenant();

  return (
    <View style={styles.container}>
      <ActivityIndicator size={size} color={theme.primaryColor || "#2563eb"} />
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  message: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: "600",
    color: "#64748b",
  },
});

export default AppLoader;
