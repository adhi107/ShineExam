import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
  SafeAreaView,
  BackHandler,
  Animated,
  Dimensions,
  StatusBar,
} from "react-native";
import ShineLogo from "./ShineLogo";
import { useAuth } from "../context/AuthContext";
import { useTenant } from "../context/TenantContext";

export interface DrawerNavigationItem {
  id: string;
  label: string;
  icon: string;
  badgeCount?: number;
  onPress: () => void;
  active?: boolean;
}

interface AppDrawerProps {
  visible: boolean;
  onClose: () => void;
  items: DrawerNavigationItem[];
  activeId?: string;
  onLogoutPress?: () => void;
}

const { width } = Dimensions.get("window");
const DRAWER_WIDTH = Math.min(width * 0.82, 320);

export const AppDrawer: React.FC<AppDrawerProps> = ({
  visible,
  onClose,
  items,
  activeId,
  onLogoutPress,
}) => {
  const { user, userId, role } = useAuth();
  const { theme, tenant } = useTenant();

  const slideAnim = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;

  const primaryColor = theme?.primaryColor || "#2563eb";

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(slideAnim, {
          toValue: 0,
          tension: 70,
          friction: 12,
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: -DRAWER_WIDTH,
          duration: 250,
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 250,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const backHandler = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => backHandler.remove();
  }, [visible, onClose]);

  if (!visible) return null;

  const roleLabel =
    role === "super_admin"
      ? "Super Administrator"
      : role === "admin"
      ? "Institutional Admin"
      : "Candidate / Student";

  const brandName = tenant?.brandTitle || tenant?.name || "Shine Exam";
  const userInitial = (userId || "U").charAt(0).toUpperCase();

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent={true}
    >
      <View style={styles.overlayContainer}>
        {/* Backdrop */}
        <Animated.View
          style={[styles.backdrop, { opacity: backdropOpacity }]}
          pointerEvents="auto"
        >
          <TouchableOpacity
            style={StyleSheet.absoluteFillObject}
            onPress={onClose}
            activeOpacity={1}
          />
        </Animated.View>

        {/* Drawer Panel */}
        <Animated.View
          style={[
            styles.drawerSheet,
            { width: DRAWER_WIDTH, transform: [{ translateX: slideAnim }] },
          ]}
        >
          <SafeAreaView style={styles.drawerInner}>
            {/* Drawer Header */}
            <View style={styles.drawerHeader}>
              <View style={styles.drawerBrandRow}>
                <View style={[styles.brandLogoSmall, { backgroundColor: primaryColor }]}>
                  <Text style={styles.brandLogoEmoji}>🎓</Text>
                </View>
                <View style={styles.brandTextBlock}>
                  <Text style={styles.brandName} numberOfLines={1}>{brandName}</Text>
                  <Text style={styles.brandTagline}>Examination Portal</Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={onClose}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* Navigation Items */}
            <ScrollView
              style={styles.itemsList}
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              <Text style={styles.sectionLabel}>MAIN NAVIGATION</Text>

              {items.map((item) => {
                const isActive = item.active || item.id === activeId;
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[
                      styles.navItem,
                      isActive && [styles.navItemActive, { backgroundColor: primaryColor + "12" }],
                    ]}
                    onPress={() => {
                      onClose();
                      item.onPress();
                    }}
                    activeOpacity={0.7}
                  >
                    <View
                      style={[
                        styles.navIconWrap,
                        isActive && { backgroundColor: primaryColor + "20" },
                      ]}
                    >
                      <Text style={styles.navIcon}>{item.icon}</Text>
                    </View>
                    <Text
                      style={[
                        styles.navLabel,
                        isActive && [styles.navLabelActive, { color: primaryColor }],
                      ]}
                    >
                      {item.label}
                    </Text>
                    {typeof item.badgeCount === "number" && item.badgeCount > 0 && (
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>{item.badgeCount}</Text>
                      </View>
                    )}
                    {isActive && (
                      <View style={[styles.activeIndicator, { backgroundColor: primaryColor }]} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Footer */}
            <View style={styles.drawerFooter}>
              {/* User Info */}
              <View style={styles.userSection}>
                <View style={[styles.userAvatar, { backgroundColor: primaryColor }]}>
                  <Text style={styles.avatarLetter}>{userInitial}</Text>
                </View>
                <View style={styles.userInfo}>
                  <Text style={styles.userName} numberOfLines={1}>
                    {userId || "User"}
                  </Text>
                  <Text style={styles.userRoleText}>{roleLabel}</Text>
                </View>
              </View>

              {/* Logout Button */}
              {onLogoutPress && (
                <TouchableOpacity
                  style={styles.logoutBtn}
                  onPress={() => {
                    onClose();
                    onLogoutPress();
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.logoutIcon}>🚪</Text>
                  <Text style={styles.logoutText}>Sign Out</Text>
                </TouchableOpacity>
              )}
            </View>
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlayContainer: {
    flex: 1,
    flexDirection: "row",
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
  },
  drawerSheet: {
    height: "100%",
    backgroundColor: "#ffffff",
    borderRightWidth: 0,
    shadowColor: "#000",
    shadowOffset: { width: 6, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 20,
    zIndex: 100,
  },
  drawerInner: {
    flex: 1,
    justifyContent: "space-between",
  },
  drawerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  drawerBrandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  brandLogoSmall: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  brandLogoEmoji: { fontSize: 20 },
  brandTextBlock: { flex: 1 },
  brandName: { fontSize: 14, fontWeight: "900", color: "#0f172a" },
  brandTagline: { fontSize: 11, color: "#64748b", fontWeight: "500", marginTop: 1 },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "#f8fafc",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  closeBtnText: { fontSize: 13, color: "#64748b", fontWeight: "800" },
  itemsList: { flex: 1, paddingHorizontal: 12, paddingTop: 16 },
  sectionLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: "#94a3b8",
    letterSpacing: 1,
    marginBottom: 8,
    paddingHorizontal: 12,
  },
  navItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 3,
    position: "relative",
    overflow: "hidden",
  },
  navItemActive: {},
  navIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
    backgroundColor: "#f8fafc",
  },
  navIcon: { fontSize: 18 },
  navLabel: { fontSize: 14, fontWeight: "600", color: "#475569", flex: 1 },
  navLabelActive: { fontWeight: "800" },
  badge: {
    backgroundColor: "#ef4444",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  badgeText: { color: "#ffffff", fontSize: 10, fontWeight: "800" },
  activeIndicator: {
    position: "absolute",
    right: 0,
    top: "25%",
    bottom: "25%",
    width: 3.5,
    borderRadius: 2,
  },
  drawerFooter: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    backgroundColor: "#fafbfc",
    gap: 12,
  },
  userSection: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  userAvatar: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarLetter: { fontSize: 18, fontWeight: "900", color: "#ffffff" },
  userInfo: { flex: 1 },
  userName: { fontSize: 14, fontWeight: "800", color: "#0f172a" },
  userRoleText: { fontSize: 11, color: "#64748b", fontWeight: "600", marginTop: 2 },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fef2f2",
    borderWidth: 1.5,
    borderColor: "#fecaca",
    paddingVertical: 10,
    borderRadius: 10,
    gap: 8,
  },
  logoutIcon: { fontSize: 15 },
  logoutText: { fontSize: 14, fontWeight: "800", color: "#dc2626" },
});

export default AppDrawer;
