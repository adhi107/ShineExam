import React, { useState } from "react";
import { getApiBaseUrl } from "../../config/env";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  ActivityIndicator,
  Alert,
  StatusBar,
} from "react-native";
import { useAuth } from "../../context/AuthContext";
import { useTenant } from "../../context/TenantContext";
import { learningApi } from "../../api/learningApi";
import ConfirmDialog from "../../components/ConfirmDialog";

export const ProfileScreen: React.FC = () => {
  const { userId, user, logout } = useAuth();
  const { theme, tenant } = useTenant();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);

  const primaryColor = theme?.primaryColor || "#2563eb";
  const userInitial = (userId || "U").charAt(0).toUpperCase();
  const brandName = tenant?.brandTitle || tenant?.name || "Shine Exam";

  const handleChangePassword = async () => {
    if (!currentPassword) {
      Alert.alert("Required", "Please enter your current password.");
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      Alert.alert("Validation", "New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert("Validation", "New passwords do not match.");
      return;
    }

    try {
      setSavingPassword(true);
      await learningApi.changePassword({
        userId,
        currentPassword,
        newPassword,
      });
      Alert.alert("✅ Password Updated", "Your password has been successfully changed.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to update password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const infoItems = [
    { label: "User ID", value: userId, icon: "🆔" },
    { label: "Account Type", value: "Candidate / Student", icon: "🎓" },
    { label: "Organization", value: brandName, icon: "🏢" },
    { label: "Status", value: "Active & Enrolled", icon: "✅" },
  ];

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#f8fafc" />

      {/* Header */}
      <View style={styles.pageHeader}>
        <Text style={styles.pageTitle}>My Profile</Text>
        <Text style={styles.pageSubtitle}>Manage your account and security settings</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Avatar Card */}
        <View style={styles.avatarCard}>
          <View style={[styles.avatarCircle, { backgroundColor: primaryColor }]}>
            <Text style={styles.avatarLetter}>{userInitial}</Text>
          </View>
          <Text style={styles.displayName}>{userId}</Text>
          <Text style={styles.displayRole}>Candidate · {brandName}</Text>
          <View style={styles.statusChip}>
            <View style={styles.statusDot} />
            <Text style={styles.statusText}>Active Session</Text>
          </View>
        </View>

        {/* Info Grid */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>Account Information</Text>
          </View>
          {infoItems.map((item, idx) => (
            <View key={idx} style={[styles.infoRow, idx < infoItems.length - 1 && styles.infoRowBorder]}>
              <Text style={styles.infoIcon}>{item.icon}</Text>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>{item.label}</Text>
                <Text style={styles.infoValue}>{item.value}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Change Password Card */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>🔒 Change Password</Text>
          </View>
          <Text style={styles.sectionSubtitle}>
            Keep your account secure with a strong personal password
          </Text>

          {/* Current Password */}
          <Text style={styles.inputLabel}>Current Password</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.textInput}
              placeholder="Enter current password"
              placeholderTextColor="#94a3b8"
              secureTextEntry={!showCurrentPwd}
              value={currentPassword}
              onChangeText={setCurrentPassword}
            />
            <TouchableOpacity
              onPress={() => setShowCurrentPwd(!showCurrentPwd)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.eyeIcon}>{showCurrentPwd ? "🙈" : "👁️"}</Text>
            </TouchableOpacity>
          </View>

          {/* New Password */}
          <Text style={styles.inputLabel}>New Password (min 6 characters)</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.textInput}
              placeholder="Enter new password"
              placeholderTextColor="#94a3b8"
              secureTextEntry={!showNewPwd}
              value={newPassword}
              onChangeText={setNewPassword}
            />
            <TouchableOpacity
              onPress={() => setShowNewPwd(!showNewPwd)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.eyeIcon}>{showNewPwd ? "🙈" : "👁️"}</Text>
            </TouchableOpacity>
          </View>

          {/* Confirm Password */}
          <Text style={styles.inputLabel}>Confirm New Password</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.textInput}
              placeholder="Re-enter new password"
              placeholderTextColor="#94a3b8"
              secureTextEntry={!showConfirmPwd}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
            />
            <TouchableOpacity
              onPress={() => setShowConfirmPwd(!showConfirmPwd)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.eyeIcon}>{showConfirmPwd ? "🙈" : "👁️"}</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.submitBtn, { backgroundColor: primaryColor }]}
            onPress={handleChangePassword}
            disabled={savingPassword}
            activeOpacity={0.8}
          >
            {savingPassword ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color="#ffffff" />
                <Text style={styles.submitBtnText}>Updating...</Text>
              </View>
            ) : (
              <Text style={styles.submitBtnText}>Update Password</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* App Info */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>ℹ️ App Information</Text>
          </View>
          {[
            { label: "App Version", value: "1.0.0" },
            { label: "Platform", value: "Mobile (React Native)" },
            { label: "Backend", value: getApiBaseUrl() ? getApiBaseUrl().replace(/^https?:\/\//, "").split("/")[0] : "Not configured" },
          ].map((item, idx) => (
            <View key={idx} style={[styles.infoRow, idx < 2 && styles.infoRowBorder]}>
              <View style={styles.infoContent}>
                <Text style={styles.infoLabel}>{item.label}</Text>
                <Text style={styles.infoValue}>{item.value}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Session / Logout Card */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>🚪 Session Management</Text>
          </View>
          <Text style={styles.sectionSubtitle}>
            Securely log out from all active sessions on this device
          </Text>

          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={() => setShowLogoutConfirm(true)}
            activeOpacity={0.8}
          >
            <Text style={styles.logoutIcon}>🚪</Text>
            <Text style={styles.logoutBtnText}>Sign Out of Exam Portal</Text>
          </TouchableOpacity>
        </View>

        <View style={{ height: 20 }} />
      </ScrollView>

      <ConfirmDialog
        visible={showLogoutConfirm}
        title="Sign Out"
        message="Are you sure you want to sign out? You will need to log in again to access your exams."
        confirmText="Sign Out"
        confirmVariant="danger"
        onConfirm={logout}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f8fafc" },
  pageHeader: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  pageTitle: { fontSize: 22, fontWeight: "900", color: "#0f172a", marginBottom: 2 },
  pageSubtitle: { fontSize: 13, color: "#64748b" },
  scroll: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  avatarCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 28,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  avatarCircle: {
    width: 72,
    height: 72,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 6,
  },
  avatarLetter: { fontSize: 32, fontWeight: "900", color: "#ffffff" },
  displayName: { fontSize: 20, fontWeight: "900", color: "#0f172a", marginBottom: 4 },
  displayRole: { fontSize: 13, fontWeight: "600", color: "#64748b", marginBottom: 14 },
  statusChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 7,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#10b981" },
  statusText: { fontSize: 12, fontWeight: "700", color: "#15803d" },
  sectionCard: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  sectionTitleRow: { marginBottom: 14 },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: "#0f172a" },
  sectionSubtitle: { fontSize: 13, color: "#64748b", marginBottom: 16, lineHeight: 18 },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    gap: 12,
  },
  infoRowBorder: { borderBottomWidth: 1, borderBottomColor: "#f8fafc" },
  infoIcon: { fontSize: 20, width: 28, textAlign: "center" },
  infoContent: { flex: 1 },
  infoLabel: { fontSize: 11, fontWeight: "600", color: "#94a3b8", marginBottom: 2 },
  infoValue: { fontSize: 14, fontWeight: "700", color: "#0f172a" },
  inputLabel: { fontSize: 12, fontWeight: "700", color: "#334155", marginBottom: 6, marginTop: 12 },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingHorizontal: 14,
    marginBottom: 4,
  },
  textInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 14,
    color: "#0f172a",
  },
  eyeIcon: { fontSize: 18, paddingLeft: 8 },
  submitBtn: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 3,
  },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  submitBtnText: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#fef2f2",
    borderWidth: 1.5,
    borderColor: "#fecaca",
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 8,
  },
  logoutIcon: { fontSize: 16 },
  logoutBtnText: { color: "#dc2626", fontSize: 15, fontWeight: "800" },
});

export default ProfileScreen;
