import React, { useState, useRef } from "react";
import {
  View,
  StyleSheet,
  Text,
  Alert,
  TouchableOpacity,
  Animated,
  Dimensions,
  Platform,
} from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import StudentDashboardScreen from "../screens/student/StudentDashboardScreen";
import MyTestsScreen from "../screens/student/MyTestsScreen";
import StudentTestSeriesScreen from "../screens/student/StudentTestSeriesScreen";
import CurrentAffairsScreen from "../screens/student/CurrentAffairsScreen";
import PerformanceAnalyticsScreen from "../screens/student/PerformanceAnalyticsScreen";
import VideoClassesScreen from "../screens/student/VideoClassesScreen";
import DocumentsScreen from "../screens/student/DocumentsScreen";
import BookmarksScreen from "../screens/student/BookmarksScreen";
import ResultsListScreen from "../screens/student/ResultsListScreen";
import AnnouncementsScreen from "../screens/student/AnnouncementsScreen";
import ProfileScreen from "../screens/student/ProfileScreen";
import AppHeader from "../components/AppHeader";
import AppDrawer, { DrawerNavigationItem } from "../components/AppDrawer";
import ConfirmDialog from "../components/ConfirmDialog";
import { useAuth } from "../context/AuthContext";
import { useTenant } from "../context/TenantContext";

export type StudentTabParamList = {
  Dashboard: undefined;
  Tests: undefined;
  TestSeries: undefined;
  CurrentAffairs: undefined;
  Classes: undefined;
  Reports: undefined;
  Analytics: undefined;
  Bookmarks: undefined;
  Documents: undefined;
  Announcements: undefined;
  Profile: undefined;
};

const Tab = createBottomTabNavigator<StudentTabParamList>();
const { width } = Dimensions.get("window");

interface StudentNavigatorProps {
  onStartExam: (testId: string) => void;
  onOpenReport: (attemptId: string) => void;
}

// Custom animated tab bar icon
const AnimatedTabIcon: React.FC<{ icon: string; label: string; focused: boolean; color: string }> = ({
  icon,
  label,
  focused,
  color,
}) => {
  const scale = useRef(new Animated.Value(1)).current;

  React.useEffect(() => {
    if (focused) {
      Animated.sequence([
        Animated.spring(scale, { toValue: 1.2, tension: 200, friction: 8, useNativeDriver: true }),
        Animated.spring(scale, { toValue: 1, tension: 200, friction: 8, useNativeDriver: true }),
      ]).start();
    }
  }, [focused]);

  return (
    <Animated.View style={{ alignItems: "center", transform: [{ scale }] }}>
      <Text style={{ fontSize: focused ? 20 : 18 }}>{icon}</Text>
    </Animated.View>
  );
};

export const StudentNavigator: React.FC<StudentNavigatorProps> = ({
  onStartExam,
  onOpenReport,
}) => {
  const { logout } = useAuth();
  const { theme } = useTenant();
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [activeTabName, setActiveTabName] = useState<keyof StudentTabParamList>("Dashboard");

  const tabNavigationRef = useRef<any>(null);
  const primaryColor = theme?.primaryColor || "#2563eb";

  const navigateToTab = (tabName: keyof StudentTabParamList) => {
    setActiveTabName(tabName);
    if (tabNavigationRef.current) {
      tabNavigationRef.current.navigate(tabName);
    }
  };

  const drawerItems: DrawerNavigationItem[] = [
    { id: "Dashboard", label: "Dashboard", icon: "🏠", onPress: () => navigateToTab("Dashboard"), active: activeTabName === "Dashboard" },
    { id: "Tests", label: "My Tests", icon: "📝", onPress: () => navigateToTab("Tests"), active: activeTabName === "Tests" },
    { id: "TestSeries", label: "Test Series", icon: "🎯", onPress: () => navigateToTab("TestSeries"), active: activeTabName === "TestSeries" },
    { id: "CurrentAffairs", label: "Current Affairs", icon: "📰", onPress: () => navigateToTab("CurrentAffairs"), active: activeTabName === "CurrentAffairs" },
    { id: "Classes", label: "Video Classes", icon: "🎬", onPress: () => navigateToTab("Classes"), active: activeTabName === "Classes" },
    { id: "Reports", label: "Results & Reports", icon: "📊", onPress: () => navigateToTab("Reports"), active: activeTabName === "Reports" },
    { id: "Analytics", label: "Performance", icon: "📈", onPress: () => navigateToTab("Analytics"), active: activeTabName === "Analytics" },
    { id: "Documents", label: "Study Documents", icon: "📚", onPress: () => navigateToTab("Documents"), active: activeTabName === "Documents" },
    { id: "Bookmarks", label: "Saved Items", icon: "⭐", onPress: () => navigateToTab("Bookmarks"), active: activeTabName === "Bookmarks" },
    { id: "Announcements", label: "Announcements", icon: "📢", onPress: () => navigateToTab("Announcements"), active: activeTabName === "Announcements" },
    { id: "Profile", label: "My Profile", icon: "👤", onPress: () => navigateToTab("Profile"), active: activeTabName === "Profile" },
  ];

  const tabIcons: Record<string, string> = {
    Dashboard: "🏠",
    Tests: "📝",
    TestSeries: "🎯",
    CurrentAffairs: "📰",
    Classes: "🎬",
    Reports: "📊",
    Analytics: "📈",
    Bookmarks: "⭐",
    Documents: "📚",
    Announcements: "📢",
    Profile: "👤",
  };

  return (
    <View style={styles.container}>
      {/* Premium Top Header */}
      <AppHeader onMenuPress={() => setDrawerVisible(true)} />

      {/* Main Tab Navigator */}
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: primaryColor,
          tabBarInactiveTintColor: "#94a3b8",
          tabBarStyle: {
            backgroundColor: "#ffffff",
            borderTopColor: "#f1f5f9",
            borderTopWidth: 1,
            height: Platform.OS === "ios" ? 82 : 64,
            paddingBottom: Platform.OS === "ios" ? 24 : 8,
            paddingTop: 8,
            shadowColor: "#000",
            shadowOffset: { width: 0, height: -2 },
            shadowOpacity: 0.06,
            shadowRadius: 8,
            elevation: 10,
          },
          tabBarLabelStyle: {
            fontSize: 10,
            fontWeight: "700",
            marginTop: 2,
          },
          tabBarIcon: ({ focused, color }) => (
            <AnimatedTabIcon
              icon={tabIcons[route.name] || "📌"}
              label={route.name}
              focused={focused}
              color={color}
            />
          ),
          tabBarItemStyle: {
            paddingTop: 2,
          },
        })}
        screenListeners={({ navigation, route }) => {
          tabNavigationRef.current = navigation;
          return {
            state: () => {
              setActiveTabName(route.name as keyof StudentTabParamList);
            },
          };
        }}
      >
        <Tab.Screen
          name="Dashboard"
          options={{ tabBarLabel: "Home" }}
        >
          {({ navigation }) => (
            <StudentDashboardScreen
              onStartTest={(testId) => onStartExam(testId)}
              onNavigateToTab={(tabName) => navigateToTab(tabName as keyof StudentTabParamList)}
              onOpenReport={(attemptId) => onOpenReport(attemptId)}
            />
          )}
        </Tab.Screen>

        <Tab.Screen name="Tests" options={{ tabBarLabel: "Tests" }}>
          {() => (
            <MyTestsScreen
              onStartTest={(testId) => onStartExam(testId)}
              onViewResult={(attemptId) => onOpenReport(attemptId)}
            />
          )}
        </Tab.Screen>

        <Tab.Screen name="TestSeries" options={{ tabBarLabel: "Series" }}>
          {() => (
            <StudentTestSeriesScreen
              onStartExam={(testId) => onStartExam(testId)}
            />
          )}
        </Tab.Screen>

        <Tab.Screen
          name="CurrentAffairs"
          options={{ tabBarLabel: "Affairs" }}
          component={CurrentAffairsScreen}
        />

        <Tab.Screen name="Classes" options={{ tabBarLabel: "Classes" }}>
          {() => (
            <VideoClassesScreen
              onSelectVideo={(video) => {
                // Video player is handled inside VideoClassesScreen
              }}
            />
          )}
        </Tab.Screen>

        <Tab.Screen name="Reports" options={{ tabBarLabel: "Reports" }}>
          {() => <ResultsListScreen onSelectResult={(attemptId) => onOpenReport(attemptId)} />}
        </Tab.Screen>

        <Tab.Screen
          name="Analytics"
          options={{ tabBarLabel: "Analytics" }}
          component={PerformanceAnalyticsScreen}
        />

        <Tab.Screen
          name="Documents"
          options={{ tabBarLabel: "Docs" }}
          component={DocumentsScreen}
        />

        <Tab.Screen name="Bookmarks" options={{ tabBarLabel: "Saved" }}>
          {() => <BookmarksScreen onOpenTest={(testId) => onStartExam(testId)} />}
        </Tab.Screen>

        <Tab.Screen
          name="Announcements"
          options={{ tabBarLabel: "News" }}
          component={AnnouncementsScreen}
        />

        <Tab.Screen
          name="Profile"
          options={{ tabBarLabel: "Profile" }}
          component={ProfileScreen}
        />
      </Tab.Navigator>

      {/* Slide-in Navigation Drawer */}
      <AppDrawer
        visible={drawerVisible}
        onClose={() => setDrawerVisible(false)}
        items={drawerItems}
        activeId={activeTabName}
        onLogoutPress={() => setShowLogoutConfirm(true)}
      />

      {/* Logout Confirmation */}
      <ConfirmDialog
        visible={showLogoutConfirm}
        title="Sign Out"
        message="Are you sure you want to log out of your candidate examination portal?"
        confirmText="Sign Out"
        confirmVariant="danger"
        onConfirm={logout}
        onCancel={() => setShowLogoutConfirm(false)}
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

export default StudentNavigator;
