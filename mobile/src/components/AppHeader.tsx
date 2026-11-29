import React, { useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Platform,
  StatusBar,
  Animated,
} from "react-native";
import ShineLogo from "./ShineLogo";
import { useTenant } from "../context/TenantContext";

interface AppHeaderProps {
  title?: string;
  onMenuPress?: () => void;
  showMenuButton?: boolean;
  rightAction?: React.ReactNode;
  showLogo?: boolean;
  subtitle?: string;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  title,
  onMenuPress,
  showMenuButton = true,
  rightAction,
  showLogo = true,
  subtitle,
}) => {
  const { theme } = useTenant();
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handleMenuPressIn = () => {
    Animated.spring(scaleAnim, {
      toValue: 0.92,
      useNativeDriver: true,
      tension: 200,
      friction: 10,
    }).start();
  };

  const handleMenuPressOut = () => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
      tension: 200,
      friction: 10,
    }).start();
    onMenuPress?.();
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />
      <View style={styles.headerRow}>
        <View style={styles.leftGroup}>
          {showMenuButton && (
            <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
              <TouchableOpacity
                style={styles.menuButton}
                onPressIn={handleMenuPressIn}
                onPressOut={handleMenuPressOut}
                accessibilityLabel="Open Navigation Menu"
                accessibilityRole="button"
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <View style={styles.hamburgerLine} />
                <View style={[styles.hamburgerLine, { width: 14 }]} />
                <View style={styles.hamburgerLine} />
              </TouchableOpacity>
            </Animated.View>
          )}

          {showLogo ? (
            <ShineLogo size="sm" showText={!title} />
          ) : null}

          {title ? (
            <View style={styles.titleBlock}>
              <Text style={styles.titleText} numberOfLines={1}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={styles.subtitleText} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={styles.rightGroup}>
          {rightAction ? (
            rightAction
          ) : (
            <View style={styles.statusIndicator}>
              <View style={[styles.onlineDot, { backgroundColor: "#10b981" }]} />
              <Text style={styles.onlineText}>Live</Text>
            </View>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    paddingTop: Platform.OS === "android" ? StatusBar.currentHeight || 0 : 0,
    shadowColor: "#0f172a",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 3,
    zIndex: 100,
  },
  headerRow: {
    height: 56,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  leftGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  menuButton: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: "#f8fafc",
    justifyContent: "center",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  hamburgerLine: {
    width: 18,
    height: 2,
    backgroundColor: "#1e293b",
    borderRadius: 2,
  },
  titleBlock: {
    flex: 1,
  },
  titleText: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0f172a",
    letterSpacing: -0.2,
  },
  subtitleText: {
    fontSize: 11,
    color: "#64748b",
    fontWeight: "500",
    marginTop: 1,
  },
  rightGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statusIndicator: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#f0fdf4",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#bbf7d0",
  },
  onlineDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  onlineText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#16a34a",
  },
});

export default AppHeader;
