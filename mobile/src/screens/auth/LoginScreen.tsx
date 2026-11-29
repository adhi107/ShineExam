import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  SafeAreaView,
  Animated,
  Dimensions,
  StatusBar,
} from "react-native";
import { useAuth } from "../../context/AuthContext";
import { useTenant } from "../../context/TenantContext";
import { UserRole } from "../../types/user";
import { authApi } from "../../api/authApi";
import Button from "../../components/Button";
import Input from "../../components/Input";
import AlertDialog, { AlertVariant } from "../../components/AlertDialog";

const { width, height } = Dimensions.get("window");

export const LoginScreen: React.FC = () => {
  const { login, isSuspended, suspensionReason, acknowledgeSuspension } = useAuth();
  const { tenant, theme } = useTenant();

  const [selectedRole, setSelectedRole] = useState<UserRole>("answerer");
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [alertState, setAlertState] = useState<{
    visible: boolean;
    title: string;
    message: string;
    variant: AlertVariant;
    buttonText?: string;
  } | null>(null);

  // Animation refs
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(40)).current;
  const cardSlide = useRef(new Animated.Value(60)).current;
  const cardOpacity = useRef(new Animated.Value(0)).current;
  const segmentSlide = useRef(new Animated.Value(0)).current;

  const primaryColor = theme?.primaryColor || "#2563eb";
  const isAdmin = selectedRole === "admin" || selectedRole === "super_admin";

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 600,
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.timing(cardOpacity, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
        Animated.timing(cardSlide, {
          toValue: 0,
          duration: 500,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, []);

  // Animate segment toggle
  useEffect(() => {
    Animated.spring(segmentSlide, {
      toValue: isAdmin ? 1 : 0,
      tension: 80,
      friction: 12,
      useNativeDriver: false,
    }).start();
  }, [isAdmin]);

  const handleLogin = async () => {
    if (!userId.trim() || !password.trim()) {
      setAlertState({
        visible: true,
        title: "Missing Credentials",
        message: "Please enter your User ID and password to proceed.",
        variant: "warning",
      });
      return;
    }

    setIsLoading(true);
    try {
      const res = await authApi.login({
        userId: userId.trim(),
        password: password.trim(),
        role: selectedRole,
      });
      await login({
        userId: res.userId || userId.trim(),
        role: res.role || selectedRole,
        token: res.token,
        tenantId: res.tenantId,
        securitySessionId: res.sessionId,
      });
    } catch (err: any) {
      const msg: string = err?.message || "Login failed";
      if (msg.toLowerCase().includes("mismatch") || msg.toLowerCase().includes("registered as")) {
        setAlertState({
          visible: true,
          title: "Role Mismatch",
          message: msg,
          variant: "warning",
          buttonText: "Switch Role",
        });
      } else if (msg.toLowerCase().includes("expired")) {
        setAlertState({
          visible: true,
          title: "Account Validity Expired",
          message:
            "Your examination eligibility period has expired. Please contact your administrator to renew your account.",
          variant: "warning",
        });
      } else if (
        msg.toLowerCase().includes("suspended") ||
        msg.toLowerCase().includes("screenshot") ||
        msg.toLowerCase().includes("blocked")
      ) {
        setAlertState({
          visible: true,
          title: "Account Suspended",
          message:
            msg ||
            "Your account is suspended due to security policy violations. Contact your administrator to unblock your account.",
          variant: "suspended",
        });
      } else {
        setAlertState({
          visible: true,
          title: "Invalid Credentials",
          message: msg || "Please check your User ID and password and try again.",
          variant: "error",
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = () => {
    setAlertState({
      visible: true,
      title: "Password Recovery",
      message:
        "For security and verification, candidate password resets are managed directly by your Organization Administration. Please contact your exam coordinator with your User ID.",
      variant: "info",
      buttonText: "Understood",
    });
  };

  const brandName = tenant?.brandTitle || tenant?.name || "EXAM PORTAL";

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#f8fafc" />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.container}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Top Brand Header */}
          <Animated.View
            style={[
              styles.headerSection,
              { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
            ]}
          >
            <View style={[styles.logoBadge, { backgroundColor: primaryColor }]}>
              <Text style={styles.logoEmoji}>🎓</Text>
            </View>
            <View style={styles.headerTextBlock}>
              <Text style={styles.brandName}>{brandName}</Text>
              <Text style={styles.brandTagline}>
                {isAdmin ? "Administration Portal" : "Student Examination Portal"}
              </Text>
            </View>
          </Animated.View>

          {/* Welcome Text */}
          <Animated.View
            style={[
              styles.welcomeSection,
              { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
            ]}
          >
            <Text style={[styles.welcomeEyebrow, { color: primaryColor }]}>WELCOME BACK</Text>
            <Text style={styles.welcomeTitle}>
              {isAdmin ? "Sign In as Admin" : "Candidate Login"}
            </Text>
            <Text style={styles.welcomeSubtitle}>
              {isAdmin
                ? "Manage tests, users, results and examination operations"
                : "Access your timed assessments, classes, and study portal"}
            </Text>
          </Animated.View>

          {/* Login Card */}
          <Animated.View
            style={[
              styles.loginCard,
              {
                opacity: cardOpacity,
                transform: [{ translateY: cardSlide }],
              },
            ]}
          >
            {/* Segmented Role Switcher */}
            <View style={styles.segmentedContainer}>
              <View style={styles.segmentedTrack}>
                <Animated.View
                  style={[
                    styles.segmentThumb,
                    {
                      left: segmentSlide.interpolate({
                        inputRange: [0, 1],
                        outputRange: ["2%", "50%"],
                      }),
                      width: "48%",
                    },
                  ]}
                />
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={styles.segmentBtn}
                  onPress={() => setSelectedRole("answerer")}
                >
                  <Text style={[styles.segmentBtnText, !isAdmin && styles.segmentBtnTextActive]}>
                    Test Taker
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={styles.segmentBtn}
                  onPress={() => setSelectedRole("admin")}
                >
                  <Text style={[styles.segmentBtnText, isAdmin && styles.segmentBtnTextActive]}>
                    Admin
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Input Fields */}
            <View style={styles.formFields}>
              <Input
                label="EMAIL OR USER ID"
                placeholder="Enter your email or user ID"
                value={userId}
                onChangeText={setUserId}
                autoCapitalize="none"
                autoCorrect={false}
              />

              <Input
                label="PASSWORD"
                placeholder="Enter your password"
                value={password}
                onChangeText={setPassword}
                isPassword
              />

              <TouchableOpacity
                style={styles.forgotBtn}
                onPress={handleForgotPassword}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={[styles.forgotText, { color: primaryColor }]}>Forgot password?</Text>
              </TouchableOpacity>

              <Button
                title={
                  isLoading
                    ? "Signing in..."
                    : isAdmin
                    ? "Sign In as Admin →"
                    : "Sign In as Test Taker →"
                }
                loading={isLoading}
                onPress={handleLogin}
                size="lg"
                style={styles.submitBtn}
              />
            </View>

            {/* Security Note */}
            <View style={styles.securityNote}>
              <Text style={styles.securityIcon}>🛡️</Text>
              <Text style={styles.securityText}>
                Your session is encrypted & protected with secure authentication
              </Text>
            </View>
          </Animated.View>

          {/* Help Footer */}
          <Animated.View style={{ opacity: cardOpacity }}>
            <TouchableOpacity onPress={handleForgotPassword} style={styles.helpFooter}>
              <Text style={styles.helpText}>
                Need help signing in?{" "}
                <Text style={[styles.helpLink, { color: primaryColor }]}>
                  Contact your administrator.
                </Text>
              </Text>
            </TouchableOpacity>
          </Animated.View>
        </ScrollView>

        {/* Suspended Dialog */}
        {isSuspended && (
          <AlertDialog
            visible={isSuspended}
            title="Account Suspended"
            message={
              suspensionReason ||
              "Your account has been suspended due to an unauthorized screen capture or security violation. Please contact your system administrator to unblock your account."
            }
            variant="suspended"
            buttonText="Acknowledge & Exit"
            onClose={acknowledgeSuspension}
          />
        )}

        {/* General Alert */}
        {alertState && (
          <AlertDialog
            visible={alertState.visible}
            title={alertState.title}
            message={alertState.message}
            variant={alertState.variant}
            buttonText={alertState.buttonText || "OK"}
            onClose={() => setAlertState(null)}
          />
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 32,
    paddingBottom: 48,
  },
  headerSection: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 28,
    gap: 14,
  },
  logoBadge: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#2563eb",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 6,
  },
  logoEmoji: {
    fontSize: 26,
  },
  headerTextBlock: {
    flex: 1,
  },
  brandName: {
    fontSize: 18,
    fontWeight: "900",
    color: "#0f172a",
    letterSpacing: 0.5,
  },
  brandTagline: {
    fontSize: 12,
    color: "#64748b",
    fontWeight: "500",
    marginTop: 2,
  },
  welcomeSection: {
    marginBottom: 24,
  },
  welcomeEyebrow: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  welcomeTitle: {
    fontSize: 28,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 8,
    letterSpacing: -0.5,
  },
  welcomeSubtitle: {
    fontSize: 14,
    color: "#64748b",
    lineHeight: 20,
  },
  loginCard: {
    backgroundColor: "#ffffff",
    borderRadius: 24,
    padding: 24,
    marginBottom: 20,
    shadowColor: "#0f172a",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 6,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  segmentedContainer: {
    marginBottom: 24,
  },
  segmentedTrack: {
    flexDirection: "row",
    backgroundColor: "#f1f5f9",
    borderRadius: 14,
    padding: 4,
    position: "relative",
    overflow: "hidden",
  },
  segmentThumb: {
    position: "absolute",
    top: 4,
    bottom: 4,
    backgroundColor: "#ffffff",
    borderRadius: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 11,
    alignItems: "center",
    borderRadius: 10,
    zIndex: 1,
  },
  segmentBtnText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#64748b",
  },
  segmentBtnTextActive: {
    fontWeight: "800",
    color: "#0f172a",
  },
  formFields: {
    gap: 4,
  },
  forgotBtn: {
    alignSelf: "flex-end",
    marginTop: 4,
    marginBottom: 20,
  },
  forgotText: {
    fontSize: 13,
    fontWeight: "700",
  },
  submitBtn: {
    marginBottom: 4,
    borderRadius: 14,
  },
  securityNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingTop: 16,
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  securityIcon: {
    fontSize: 16,
  },
  securityText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748b",
    flex: 1,
    lineHeight: 16,
  },
  helpFooter: {
    alignItems: "center",
    paddingVertical: 8,
  },
  helpText: {
    fontSize: 13,
    color: "#64748b",
    textAlign: "center",
  },
  helpLink: {
    fontWeight: "700",
  },
});

export default LoginScreen;
