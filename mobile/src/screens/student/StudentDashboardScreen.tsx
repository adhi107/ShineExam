import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Modal,
  SafeAreaView,
  Animated,
  Dimensions,
  StatusBar,
} from "react-native";
import { useAuth } from "../../context/AuthContext";
import { useTenant } from "../../context/TenantContext";
import { studentApi, StudentDashboardInsights, StudentNotification } from "../../api/studentApi";
import { examApi } from "../../api/examApi";
import { learningApi } from "../../api/learningApi";
import { AssignedTest } from "../../types/exam";
import Card from "../../components/Card";
import Badge from "../../components/Badge";

const { width } = Dimensions.get("window");

interface StudentDashboardScreenProps {
  onStartTest: (testId: string) => void;
  onNavigateToTab: (tab: string) => void;
  onOpenReport: (attemptId: string) => void;
}

export const StudentDashboardScreen: React.FC<StudentDashboardScreenProps> = ({
  onStartTest,
  onNavigateToTab,
}) => {
  const { user, userId } = useAuth();
  const { tenant, theme } = useTenant();

  const primaryColor = theme?.primaryColor || "#2563eb";

  const [insights, setInsights] = useState<StudentDashboardInsights>({
    testsTaken: 0,
    testsPassed: 0,
    avgScore: 0,
    bestScore: 0,
    streak: 0,
  });
  const [history, setHistory] = useState<any[]>([]);
  const [activeTests, setActiveTests] = useState<AssignedTest[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [notifications, setNotifications] = useState<StudentNotification[]>([]);
  const [bookmarks, setBookmarks] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifModalVisible, setNotifModalVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Animations
  const headerFade = useRef(new Animated.Value(0)).current;
  const statsSlide = useRef(new Animated.Value(30)).current;
  const statsFade = useRef(new Animated.Value(0)).current;
  const cardsFade = useRef(new Animated.Value(0)).current;

  const loadData = useCallback(async () => {
    try {
      const [insRes, testRes, notifRes, catRes, histRes, bmRes] = await Promise.all([
        studentApi.getDashboardInsights(userId).catch(() => ({
          insights: { testsTaken: 0, testsPassed: 0, avgScore: 0, bestScore: 0, streak: 0 },
        })),
        examApi.getAssignedTests(userId).catch(() => ({ tests: [] })),
        studentApi.getNotifications(userId).catch(() => ({ notifications: [], unreadCount: 0 })),
        studentApi.getCategories(userId).catch(() => ({ categories: [] })),
        examApi.getTestHistory(userId).catch(() => ({ history: [] })),
        learningApi.getBookmarks(userId).catch(() => ({ bookmarks: [] })),
      ]);

      const safeInsights = insRes?.insights || { testsTaken: 0, testsPassed: 0, avgScore: 0, bestScore: 0, streak: 0 };
      setInsights({
        testsTaken: safeInsights.testsTaken ?? 0,
        testsPassed: safeInsights.testsPassed ?? 0,
        avgScore: typeof safeInsights.avgScore === 'number' ? Math.round(safeInsights.avgScore * 100) / 100 : 0,
        bestScore: typeof safeInsights.bestScore === 'number' ? Math.round(safeInsights.bestScore * 100) / 100 : 0,
        streak: safeInsights.streak ?? 0,
      });
      const allTests = testRes?.tests || [];
      setActiveTests(allTests.filter((t: any) => t.status === "active" || t.attemptStatus === "in_progress"));
      setNotifications(notifRes?.notifications || []);
      setUnreadCount(notifRes?.unreadCount || 0);
      setCategories(catRes?.categories || []);
      setHistory(histRes?.history || []);
      setBookmarks(bmRes?.bookmarks || []);
    } catch (e) {
      console.warn("Failed to load student dashboard data:", e);
    }
  }, [userId]);

  useEffect(() => {
    loadData();
    // Entrance animations
    Animated.sequence([
      Animated.timing(headerFade, { toValue: 1, duration: 400, useNativeDriver: true }),
      Animated.parallel([
        Animated.timing(statsFade, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.timing(statsSlide, { toValue: 0, duration: 400, useNativeDriver: true }),
      ]),
      Animated.timing(cardsFade, { toValue: 1, duration: 400, useNativeDriver: true }),
    ]).start();
  }, [loadData]);

  const handleToggleTestBookmark = async (test: AssignedTest) => {
    const isBookmarked = bookmarks.some((b) => b.testId === test.id || b.id === test.id);
    try {
      await learningApi.toggleBookmark({
        userId,
        type: "test",
        testId: test.id,
        title: test.name,
      });
      if (isBookmarked) {
        setBookmarks((prev) => prev.filter((b) => b.testId !== test.id && b.id !== test.id));
      } else {
        setBookmarks((prev) => [...prev, { id: test.id, testId: test.id, title: test.name, type: "test" }]);
      }
    } catch (e) {
      console.warn("Bookmark toggle error:", e);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleMarkAllNotificationsRead = async () => {
    try {
      await studentApi.markNotificationRead(userId, "all");
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (e) {
      console.warn("Failed to mark notifications read:", e);
    }
  };

  const displayName = user?.name || userId || "Candidate";
  const userInitial = displayName.charAt(0).toUpperCase();

  const filteredTests = selectedCategory === "all"
    ? activeTests
    : activeTests.filter((t) => (t.categoryName || '') === selectedCategory || (t.categoryId || '') === selectedCategory);

  const statItems = [
    { icon: "📝", value: insights.testsTaken, label: "Tests Taken", color: primaryColor },
    { icon: "🎯", value: `${insights.avgScore}%`, label: "Avg Score", color: "#10b981" },
    { icon: "🏆", value: `${insights.bestScore}%`, label: "Best Score", color: "#f59e0b" },
    { icon: "🔥", value: insights.streak, label: "Pass Streak", color: "#ef4444" },
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />
      <View style={styles.container}>
        {/* Top Header Bar */}
        <Animated.View style={[styles.topHeader, { opacity: headerFade }]}>
          <View style={styles.greetingBlock}>
            <Text style={styles.greetingLabel}>Good {getTimeOfDay()} 👋</Text>
            <Text style={styles.greetingName} numberOfLines={1}>
              {displayName}
            </Text>
          </View>
          <View style={styles.topHeaderActions}>
            {/* Notification Bell */}
            <TouchableOpacity
              style={styles.bellBtn}
              onPress={() => setNotifModalVisible(true)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={styles.bellIcon}>🔔</Text>
              {unreadCount > 0 && (
                <View style={styles.redBadge}>
                  <Text style={styles.redBadgeText}>
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            {/* Avatar */}
            <TouchableOpacity
              style={[styles.avatarBtn, { backgroundColor: primaryColor }]}
              onPress={() => onNavigateToTab("Profile")}
            >
              <Text style={styles.avatarText}>{userInitial}</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>

        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[primaryColor]}
              tintColor={primaryColor}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          {/* Stats Row */}
          <Animated.View
            style={[
              styles.statsRow,
              { opacity: statsFade, transform: [{ translateY: statsSlide }] },
            ]}
          >
            {statItems.map((item, idx) => (
              <View key={idx} style={styles.statCard}>
                <View style={[styles.statIconBg, { backgroundColor: item.color + "15" }]}>
                  <Text style={styles.statIcon}>{item.icon}</Text>
                </View>
                <Text style={[styles.statVal, { color: item.color }]}>{item.value}</Text>
                <Text style={styles.statLbl}>{item.label}</Text>
              </View>
            ))}
          </Animated.View>

          {/* Active In-Progress Resume Hero Banner */}
          {activeTests.some((t) => t.attemptStatus === "in_progress") && (
            <Animated.View style={[styles.resumeHeroBanner, { opacity: cardsFade }]}>
              <View style={styles.resumeHeroLeft}>
                <View style={styles.resumePulseDot} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.resumeHeroBadge}>⚡ ACTION REQUIRED • IN-PROGRESS EXAM</Text>
                  <Text style={styles.resumeHeroTitle}>
                    {activeTests.find((t) => t.attemptStatus === "in_progress")?.name}
                  </Text>
                  <Text style={styles.resumeHeroSubtitle}>
                    Paused at Q{((activeTests.find((t) => t.attemptStatus === "in_progress")?.currentQuestionIndex || 0) + 1)}. Your answers and timer are preserved.
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.resumeHeroBtn}
                activeOpacity={0.85}
                onPress={() => {
                  const ipTest = activeTests.find((t) => t.attemptStatus === "in_progress");
                  if (ipTest) onStartTest(ipTest.id);
                }}
              >
                <Text style={styles.resumeHeroBtnText}>▶ Resume Now</Text>
              </TouchableOpacity>
            </Animated.View>
          )}

          {/* Category Filter Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.categoryScroll}
            contentContainerStyle={styles.categoryContent}
          >
            <TouchableOpacity
              style={[styles.categoryPill, selectedCategory === "all" && [styles.categoryPillActive, { backgroundColor: primaryColor, borderColor: primaryColor }]]}
              onPress={() => setSelectedCategory("all")}
            >
              <Text style={[styles.categoryPillText, selectedCategory === "all" && styles.categoryPillTextActive]}>
                All ({activeTests.length})
              </Text>
            </TouchableOpacity>

            {categories.map((cat: any) => {
              const name = cat?.name || cat?.title || String(cat || 'Unknown');
              const catId = cat?.id || '';
              const count = activeTests.filter(
                (t) => (t.categoryName || '') === name || (t.categoryId || '') === catId
              ).length;
              const isSelected = selectedCategory === name;
              return (
                <TouchableOpacity
                  key={cat.id || name}
                  style={[styles.categoryPill, isSelected && [styles.categoryPillActive, { backgroundColor: primaryColor, borderColor: primaryColor }]]}
                  onPress={() => setSelectedCategory(name)}
                >
                  <Text style={[styles.categoryPillText, isSelected && styles.categoryPillTextActive]}>
                    {name} ({count})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Section Header */}
          <View style={styles.sectionHeader}>
            <View>
              <Text style={styles.sectionTitle}>Ready to Attempt</Text>
              <Text style={styles.sectionSubtitle}>Timed assessments assigned to you</Text>
            </View>
            <TouchableOpacity onPress={() => onNavigateToTab("Tests")} style={styles.viewAllBtn}>
              <Text style={[styles.viewAllText, { color: primaryColor }]}>
                View All →
              </Text>
            </TouchableOpacity>
          </View>

          {/* Test Cards */}
          <Animated.View style={{ opacity: cardsFade }}>
            {filteredTests.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>🎉</Text>
                <Text style={styles.emptyTitle}>All Caught Up!</Text>
                <Text style={styles.emptySubtitle}>
                  {selectedCategory !== "all"
                    ? `No active tests in "${selectedCategory}".`
                    : "You have completed all scheduled tests. Great work!"}
                </Text>
              </View>
            ) : (
              filteredTests.map((test, index) => {
                const isResume = test.attemptStatus === "in_progress";
                const isBookmarked = bookmarks.some((b) => b.testId === test.id || b.id === test.id);
                return (
                  <View key={test.id} style={[styles.testCard, isResume && styles.testCardResume]}>
                    {/* Card Top Row */}
                    <View style={styles.testCardHeader}>
                      <View style={[styles.readyBadge, isResume && styles.resumeBadge]}>
                        <Text style={[styles.readyBadgeText, isResume && styles.resumeBadgeText]}>
                          {isResume ? "● IN PROGRESS" : "● READY TO START"}
                        </Text>
                      </View>
                      <View style={styles.headerRightItem}>
                        <Text style={styles.testDurationText}>⏱ {test.duration}m</Text>
                        <TouchableOpacity
                          onPress={() => handleToggleTestBookmark(test)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          style={styles.bookmarkHitbox}
                        >
                          <Text style={[styles.cardBookmarkText, isBookmarked && styles.cardBookmarkSaved]}>
                            {isBookmarked ? "★" : "☆"}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>

                    <Text style={styles.testTitle}>{test.name}</Text>

                    <View style={styles.testMetaRow}>
                      <Text style={styles.testMetaChip}>📝 {test.questions} Q</Text>
                      <Text style={styles.testMetaChip}>🎯 {test.totalMarks || test.questions} Marks</Text>
                      {test.categoryName && (
                        <Text style={styles.testMetaChip}>📁 {test.categoryName}</Text>
                      )}
                    </View>

                    {/* Resume Progress Bar */}
                    {isResume && (
                      <View style={styles.resumeProgressWrapper}>
                        <View style={styles.resumeProgressMeta}>
                          <Text style={styles.resumeStoppedLabel}>
                            Stopped at Q{(test.currentQuestionIndex || 0) + 1}
                          </Text>
                          <Text style={styles.resumeCountLabel}>
                            {test.answeredCount || 0}/{test.totalQuestions || test.questions || 0} answered
                          </Text>
                        </View>
                        <View style={styles.resumeProgressTrack}>
                          <View
                            style={[
                              styles.resumeProgressFill,
                              {
                                width: `${Math.min(100, Math.round(((test.answeredCount || 0) / (test.totalQuestions || test.questions || 1)) * 100))}%`,
                              },
                            ]}
                          />
                        </View>
                      </View>
                    )}

                    {/* Start Button */}
                    <TouchableOpacity
                      style={[
                        styles.startExamBtn,
                        { backgroundColor: isResume ? "#d97706" : primaryColor },
                      ]}
                      activeOpacity={0.85}
                      onPress={() => onStartTest(test.id)}
                    >
                      <Text style={styles.startExamBtnText}>
                        {isResume ? "Resume Examination →" : "Start Examination →"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })
            )}
          </Animated.View>

          {/* Quick Links */}
          <Animated.View style={[styles.quickLinksSection, { opacity: cardsFade }]}>
            <Text style={styles.quickLinksTitle}>Quick Access</Text>
            <View style={styles.quickLinksGrid}>
              {[
                { icon: "📊", label: "Results", tab: "Reports" },
                { icon: "⭐", label: "Bookmarks", tab: "Bookmarks" },
                { icon: "🎬", label: "Classes", tab: "Classes" },
                { icon: "📢", label: "News", tab: "Announcements" },
              ].map((item) => (
                <TouchableOpacity
                  key={item.tab}
                  style={styles.quickLinkCard}
                  onPress={() => onNavigateToTab(item.tab)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.quickLinkIcon}>{item.icon}</Text>
                  <Text style={styles.quickLinkLabel}>{item.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </Animated.View>
        </ScrollView>

        {/* Notifications Modal Sheet */}
        <Modal
          visible={notifModalVisible}
          transparent
          animationType="slide"
          onRequestClose={() => setNotifModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <TouchableOpacity
              style={styles.modalBackdrop}
              activeOpacity={1}
              onPress={() => setNotifModalVisible(false)}
            />
            <View style={styles.notifSheet}>
              <View style={styles.notifDragHandle} />
              <View style={styles.notifSheetHeader}>
                <View>
                  <Text style={styles.notifSheetTitle}>Notifications</Text>
                  <Text style={styles.notifSheetSubtitle}>
                    {unreadCount > 0 ? `${unreadCount} unread update(s)` : "All caught up"}
                  </Text>
                </View>
                <View style={styles.notifHeaderActions}>
                  {unreadCount > 0 && (
                    <TouchableOpacity
                      style={styles.markReadBtn}
                      onPress={handleMarkAllNotificationsRead}
                    >
                      <Text style={[styles.markReadText, { color: primaryColor }]}>Mark all read</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={styles.closeNotifBtn}
                    onPress={() => setNotifModalVisible(false)}
                  >
                    <Text style={styles.closeNotifText}>✕</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <ScrollView style={styles.notifList} showsVerticalScrollIndicator={false}>
                {notifications.length === 0 ? (
                  <View style={styles.emptyNotifBox}>
                    <Text style={styles.emptyNotifIcon}>🔔</Text>
                    <Text style={styles.emptyNotifTitle}>No New Notifications</Text>
                    <Text style={styles.emptyNotifText}>
                      You'll be notified whenever tests, scorecards, or circulars are published.
                    </Text>
                  </View>
                ) : (
                  notifications.map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      style={[styles.notifItem, !item.read && styles.notifItemUnread]}
                      onPress={() => {
                        setNotifModalVisible(false);
                        if (item.target === "tests") onNavigateToTab("Tests");
                        else if (item.target === "report") onNavigateToTab("Reports");
                        else if (item.target === "documents") onNavigateToTab("Documents");
                        else if (item.target === "announcements") onNavigateToTab("Announcements");
                        else if (item.target === "bookmarks" || item.target === "classes")
                          onNavigateToTab(item.target.charAt(0).toUpperCase() + item.target.slice(1) as any);
                      }}
                    >
                      <View style={[styles.notifItemIcon, !item.read && { backgroundColor: primaryColor + "15" }]}>
                        <Text style={{ fontSize: 20 }}>
                          {item.type === "test" ? "📝" : item.type === "result" ? "📊" : item.type === "document" ? "📚" : "📢"}
                        </Text>
                      </View>
                      <View style={styles.notifItemContent}>
                        <Text style={styles.notifItemTitle}>{item.title}</Text>
                        <Text style={styles.notifItemMsg}>{item.message}</Text>
                        <Text style={styles.notifItemDate}>
                          {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ""}
                        </Text>
                      </View>
                      {!item.read && <View style={[styles.unreadDot, { backgroundColor: primaryColor }]} />}
                    </TouchableOpacity>
                  ))
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      </View>
    </SafeAreaView>
  );
};

function getTimeOfDay(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Morning";
  if (hour < 17) return "Afternoon";
  return "Evening";
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#ffffff" },
  container: { flex: 1, backgroundColor: "#f8fafc" },
  topHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 14,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  greetingBlock: { flex: 1 },
  greetingLabel: { fontSize: 12, fontWeight: "600", color: "#64748b" },
  greetingName: { fontSize: 18, fontWeight: "900", color: "#0f172a", marginTop: 2 },
  topHeaderActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  bellBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#f8fafc",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  bellIcon: { fontSize: 19 },
  redBadge: {
    position: "absolute",
    top: -2,
    right: -2,
    backgroundColor: "#dc2626",
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  redBadgeText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
  avatarBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  avatarText: { color: "#ffffff", fontSize: 17, fontWeight: "800" },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  statsRow: { flexDirection: "row", gap: 8, marginBottom: 20 },
  statCard: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 6,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  statIconBg: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  statIcon: { fontSize: 18 },
  statVal: { fontSize: 15, fontWeight: "900", marginBottom: 2 },
  statLbl: { fontSize: 10, fontWeight: "600", color: "#64748b", textAlign: "center" },
  resumeHeroBanner: {
    backgroundColor: "#fffbeb",
    borderWidth: 1.5,
    borderColor: "#f59e0b",
    borderRadius: 18,
    padding: 16,
    marginBottom: 20,
    shadowColor: "#f59e0b",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  resumeHeroLeft: { flexDirection: "row", alignItems: "flex-start", marginBottom: 12, gap: 10 },
  resumePulseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#d97706",
    marginTop: 4,
  },
  resumeHeroBadge: { fontSize: 10, fontWeight: "900", color: "#b45309", letterSpacing: 0.4, marginBottom: 2 },
  resumeHeroTitle: { fontSize: 15, fontWeight: "900", color: "#78350f", marginBottom: 4, lineHeight: 20 },
  resumeHeroSubtitle: { fontSize: 12, color: "#92400e", lineHeight: 16 },
  resumeHeroBtn: {
    backgroundColor: "#d97706",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  resumeHeroBtnText: { fontSize: 14, fontWeight: "900", color: "#ffffff" },
  categoryScroll: { marginBottom: 20 },
  categoryContent: { gap: 8, paddingRight: 8 },
  categoryPill: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 22,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  categoryPillActive: {},
  categoryPillText: { fontSize: 13, fontWeight: "700", color: "#475569" },
  categoryPillTextActive: { color: "#ffffff" },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  sectionTitle: { fontSize: 19, fontWeight: "900", color: "#0f172a", marginBottom: 2 },
  sectionSubtitle: { fontSize: 12, color: "#64748b" },
  viewAllBtn: { padding: 4 },
  viewAllText: { fontSize: 13, fontWeight: "800" },
  testCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  testCardResume: {
    borderColor: "#fbbf24",
    borderWidth: 1.5,
  },
  testCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  readyBadge: {
    backgroundColor: "#dcfce7",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  resumeBadge: { backgroundColor: "#fef3c7" },
  readyBadgeText: { fontSize: 11, fontWeight: "800", color: "#15803d", letterSpacing: 0.3 },
  resumeBadgeText: { color: "#b45309" },
  headerRightItem: { flexDirection: "row", alignItems: "center", gap: 10 },
  testDurationText: { fontSize: 12, fontWeight: "700", color: "#64748b" },
  bookmarkHitbox: { padding: 4 },
  cardBookmarkText: { fontSize: 22, color: "#cbd5e1" },
  cardBookmarkSaved: { color: "#f59e0b" },
  testTitle: { fontSize: 16, fontWeight: "800", color: "#0f172a", marginBottom: 10, lineHeight: 22 },
  testMetaRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 14 },
  testMetaChip: {
    fontSize: 12,
    fontWeight: "600",
    color: "#475569",
    backgroundColor: "#f8fafc",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  resumeProgressWrapper: { marginBottom: 14 },
  resumeProgressMeta: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  resumeStoppedLabel: { fontSize: 11, fontWeight: "700", color: "#1e40af" },
  resumeCountLabel: { fontSize: 11, fontWeight: "600", color: "#3b82f6" },
  resumeProgressTrack: {
    height: 6,
    backgroundColor: "#dbeafe",
    borderRadius: 3,
    overflow: "hidden",
  },
  resumeProgressFill: { height: "100%", backgroundColor: "#2563eb", borderRadius: 3 },
  startExamBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  startExamBtnText: { fontSize: 15, fontWeight: "800", color: "#ffffff" },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 36,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 14,
  },
  emptyIcon: { fontSize: 40, marginBottom: 10 },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: "#0f172a", marginBottom: 4 },
  emptySubtitle: { fontSize: 13, color: "#64748b", textAlign: "center" },
  quickLinksSection: { marginTop: 8 },
  quickLinksTitle: { fontSize: 16, fontWeight: "800", color: "#0f172a", marginBottom: 12 },
  quickLinksGrid: { flexDirection: "row", gap: 10 },
  quickLinkCard: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 6,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  quickLinkIcon: { fontSize: 24 },
  quickLinkLabel: { fontSize: 11, fontWeight: "700", color: "#475569" },
  // Modal styles
  modalOverlay: { flex: 1, justifyContent: "flex-end" },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.45)",
  },
  notifSheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: "82%",
    paddingTop: 12,
    paddingBottom: 32,
    paddingHorizontal: 20,
  },
  notifDragHandle: {
    width: 40,
    height: 4,
    backgroundColor: "#e2e8f0",
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 12,
  },
  notifSheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    paddingBottom: 14,
  },
  notifSheetTitle: { fontSize: 18, fontWeight: "800", color: "#0f172a" },
  notifSheetSubtitle: { fontSize: 12, color: "#64748b", marginTop: 2 },
  notifHeaderActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  markReadBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: "#eff6ff",
  },
  markReadText: { fontSize: 12, fontWeight: "700" },
  closeNotifBtn: {
    padding: 6,
    borderRadius: 16,
    backgroundColor: "#f1f5f9",
  },
  closeNotifText: { fontSize: 14, color: "#64748b", fontWeight: "800" },
  notifList: { flex: 1 },
  emptyNotifBox: { alignItems: "center", paddingVertical: 40 },
  emptyNotifIcon: { fontSize: 40, marginBottom: 12 },
  emptyNotifTitle: { fontSize: 16, fontWeight: "800", color: "#0f172a", marginBottom: 4 },
  emptyNotifText: { fontSize: 13, color: "#64748b", textAlign: "center", lineHeight: 18 },
  notifItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#f8fafc",
    gap: 12,
  },
  notifItemUnread: { backgroundColor: "#fafeff" },
  notifItemIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    alignItems: "center",
    justifyContent: "center",
  },
  notifItemContent: { flex: 1 },
  notifItemTitle: { fontSize: 14, fontWeight: "800", color: "#0f172a", marginBottom: 2 },
  notifItemMsg: { fontSize: 13, color: "#64748b", lineHeight: 18, marginBottom: 4 },
  notifItemDate: { fontSize: 11, color: "#94a3b8", fontWeight: "500" },
  unreadDot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
});

export default StudentDashboardScreen;
