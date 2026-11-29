import React from "react";
import { StatusBar } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "./context/AuthContext";
import { TenantProvider } from "./context/TenantContext";
import AppNavigator from "./navigation/AppNavigator";

export const App: React.FC = () => {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />
      <TenantProvider>
        <AuthProvider>
          <AppNavigator />
        </AuthProvider>
      </TenantProvider>
    </SafeAreaProvider>
  );
};

export default App;
