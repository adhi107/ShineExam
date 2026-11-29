import React, { useState } from "react";
import { View, StyleSheet } from "react-native";
import { useAuth } from "../context/AuthContext";
import AdminDashboardScreen from "../screens/admin/AdminDashboardScreen";
import SuperAdminDashboardScreen from "../screens/admin/SuperAdminDashboardScreen";
import SecurityViolationsScreen from "../screens/admin/SecurityViolationsScreen";

export const AdminNavigator: React.FC = () => {
  const { role, switchActiveTenant } = useAuth();
  const [currentScreen, setCurrentScreen] = useState<"super_admin" | "dashboard" | "violations">(
    role === "super_admin" ? "super_admin" : "dashboard"
  );
  const [inspectedTenantId, setInspectedTenantId] = useState<string | null>(null);

  const handleEnterTenantAdmin = async (tenantId: string) => {
    setInspectedTenantId(tenantId);
    await switchActiveTenant(tenantId);
    setCurrentScreen("dashboard");
  };

  const handleReturnToSuperAdmin = async () => {
    setInspectedTenantId(null);
    await switchActiveTenant("");
    setCurrentScreen("super_admin");
  };

  if (currentScreen === "super_admin" && role === "super_admin") {
    return <SuperAdminDashboardScreen onEnterTenantAdmin={handleEnterTenantAdmin} />;
  }

  if (currentScreen === "violations") {
    return <SecurityViolationsScreen onBack={() => setCurrentScreen("dashboard")} />;
  }

  return (
    <View style={styles.container}>
      <AdminDashboardScreen
        onNavigateToViolations={() => setCurrentScreen("violations")}
        inspectedTenantId={inspectedTenantId}
        onReturnToSuperAdmin={role === "super_admin" ? handleReturnToSuperAdmin : undefined}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
});

export default AdminNavigator;
