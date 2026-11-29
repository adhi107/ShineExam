import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
} from "react-native";
import { useAuth } from "../../context/AuthContext";
import { examApi } from "../../api/examApi";
import { studentApi } from "../../api/studentApi";
import { learningApi } from "../../api/learningApi";
import { AssignedTest } from "../../types/exam";
import Card from "../../components/Card";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import Input from "../../components/Input";
import { useTenant } from "../../context/TenantContext";

type TestTab = "active" | "upcoming" | "missed" | "completed";

interface MyTestsScreenProps {
  onStartTest: (testId: string) => void;
  onViewResult: (attemptId: string) => void;
}

export const MyTestsScreen: React.FC<MyTestsScreenProps> = ({
  onStartTest,
  onViewResult,
}) => {
  const { userId } = useAuth();
  const { theme } = useTenant();

  const [tests, setTests] = useState<AssignedTest[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [bookmarks, setBookmarks] = useState<any[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [activeTab, setActiveTab] = useState<TestTab>("active");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadTests = useCallback(async () => {
    try {
      const [testRes, catRes, bmRes] = await Promise.all([
        examApi.getAssignedTests(userId).catch(() => ({ tests: [] })),
        studentApi.getCategories(userId).catch(() => ({ categories: [] })),
        learningApi.getBookmarks(userId).catch(() => ({ bookmarks: [] })),
      ]);
      setTests(testRes.tests || []);
      setCategories(catRes.categories || []);
      setBookmarks(bmRes?.bookmarks || []);
    } catch (e) {
      console.warn("Failed to load assigned tests:", e);
    } finally {
      setLoading(false);
    }
  }, [userId]);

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

  useEffect(() => {
    loadTests();
  }, [loadTests]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadTests();
    setRefreshing(false);
  };

  const filteredTests = useMemo(() => {
    return tests.filter((t) => {
      // 1. Tab filter
      const matchesTab =
        (activeTab === "active" && (t.status === "active" || t.attemptStatus === "in_progress") && !t.attempted && t.status !== "completed") ||
        (activeTab === "upcoming" && (t.status === "upcoming" || t.status === "draft")) ||
        (activeTab === "missed" && t.status === "expired" && !t.attempted) ||
        (activeTab === "completed" && (t.attempted || t.status === "completed" || t.attemptStatus === "submitted"));

      // 2. Category filter
      const matchesCategory =
        selectedCategory === "all" ||
        t.categoryName === selectedCategory ||
        t.categoryId === selectedCategory;

      // 3. Search filter
      const matchesSearch =
        !search ||
        t.name.toLowerCase().includes(search.toLowerCase()) ||
        (t.categoryName && t.categoryName.toLowerCase().includes(search.toLowerCase()));

      return matchesTab && matchesCategory && matchesSearch;
    });
  }, [tests, activeTab, selectedCategory, search]);

  const getTabCount = (tab: TestTab): number => {
    return tests.filter((t) => {
      const matchesCategory =
        selectedCategory === "all" ||
        t.categoryName === selectedCategory ||
        t.categoryId === selectedCategory;

      if (!matchesCategory) return false;

      if (tab === "active") return (t.status === "active" || t.attemptStatus === "in_progress") && !t.attempted && t.status !== "completed";
      if (tab === "upcoming") return t.status === "upcoming" || t.status === "draft";
      if (tab === "missed") return t.status === "expired" && !t.attempted;
      return t.attempted || t.status === "completed" || t.attemptStatus === "submitted";
    }).length;
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>My Examinations</Text>
        <Text style={styles.headerSubtitle}>
          Practice tests and scheduled timed assessments assigned to your profile.
        </Text>
      </View>

      {/* Search Input */}
      <View style={styles.searchContainer}>
        <Input
          placeholder="Search tests by title, subject, or category..."
          value={search}
          onChangeText={setSearch}
          containerStyle={{ marginBottom: 0 }}
        />
      </View>

      {/* Category Pills Bar */}
      {categories.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.categoryRow}
          contentContainerStyle={styles.categoryContent}
        >
          <TouchableOpacity
            style={[
              styles.categoryPill,
              selectedCategory === "all" && styles.categoryPillActive,
            ]}
            onPress={() => setSelectedCategory("all")}
          >
            <Text
              style={[
                styles.categoryText,
                selectedCategory === "all" && styles.categoryTextActive,
              ]}
            >
              All Categories
            </Text>
          </TouchableOpacity>

          {categories.map((cat: any) => {
            const name = cat.name || cat.title || String(cat);
            return (
              <TouchableOpacity
                key={cat.id || name}
                style={[
                  styles.categoryPill,
                  selectedCategory === name && styles.categoryPillActive,
                ]}
                onPress={() => setSelectedCategory(name)}
              >
                <Text
                  style={[
                    styles.categoryText,
                    selectedCategory === name && styles.categoryTextActive,
                  ]}
                >
                  {name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {/* Tabs */}
      <View style={styles.tabsRow}>
        {(["active", "upcoming", "completed", "missed"] as TestTab[]).map((tab) => {
          const isActive = activeTab === tab;
          const count = getTabCount(tab);
          const tabLabels = {
            active: "Active",
            upcoming: "Upcoming",
            completed: "Completed",
            missed: "Expired",
          };

          const primaryColor = theme?.colors?.primary || theme?.primaryColor || "#2563eb";
          return (
            <TouchableOpacity
              key={tab}
              style={[
                styles.tabButton,
                isActive && { borderBottomColor: primaryColor, borderBottomWidth: 2.5 },
              ]}
              onPress={() => setActiveTab(tab)}
            >
              <Text
                style={[
                  styles.tabButtonText,
                  isActive && { color: primaryColor, fontWeight: "800" },
                ]}
              >
                {tabLabels[tab]} ({count})
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Test List */}
      <ScrollView
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Active In-Progress Resume Hero Banner */}
        {activeTab === "active" && tests.some((t) => t.attemptStatus === "in_progress") && (
          <View style={styles.resumeHeroBanner}>
            <View style={styles.resumeHeroLeft}>
              <View style={styles.resumePulseDot} />
              <View style={{ flex: 1 }}>
                <Text style={styles.resumeHeroBadge}>ACTION REQUIRED • IN-PROGRESS EXAM</Text>
                <Text style={styles.resumeHeroTitle}>
                  {tests.find((t) => t.attemptStatus === "in_progress")?.name}
                </Text>
                <Text style={styles.resumeHeroSubtitle}>
                  You paused this test at Question #
                  {((tests.find((t) => t.attemptStatus === "in_progress")?.currentQuestionIndex || 0) + 1)}
                  . All your answers and countdown are safely preserved.
                </Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.resumeHeroBtn}
              activeOpacity={0.85}
              onPress={() => {
                const ipTest = tests.find((t) => t.attemptStatus === "in_progress");
                if (ipTest) onStartTest(ipTest.id);
              }}
            >
              <Text style={styles.resumeHeroBtnText}>▶ Resume Exam Now</Text>
            </TouchableOpacity>
          </View>
        )}

        {filteredTests.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyIcon}>📋</Text>
            <Text style={styles.emptyTitle}>No Examinations Found</Text>
            <Text style={styles.emptySubtitle}>
              {search
                ? "No examinations match your search query."
                : `You currently have no ${activeTab} assessments in this category.`}
            </Text>
          </Card>
        ) : (
          filteredTests.map((test) => {
            const isResume = test.attemptStatus === "in_progress";
            const isCompleted = test.attempted || test.attemptStatus === "submitted";
            const isBookmarked = bookmarks.some((b) => b.testId === test.id || b.id === test.id);

            return (
              <Card key={test.id} style={styles.testCard}>
                <View style={styles.cardHeader}>
                  <Badge
                    label={
                      isCompleted
                        ? "COMPLETED"
                        : isResume
                        ? "IN PROGRESS"
                        : test.status.toUpperCase()
                    }
                    variant={isCompleted ? "info" : isResume ? "warning" : "success"}
                    size="sm"
                  />
                  <View style={styles.cardHeaderRight}>
                    <Text style={styles.durationText}>⏱️ {test.duration} Mins</Text>
                    <TouchableOpacity
                      style={styles.bookmarkBtn}
                      onPress={() => handleToggleTestBookmark(test)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={[styles.bookmarkText, isBookmarked && styles.bookmarkSaved]}>
                        {isBookmarked ? "★" : "☆"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <Text style={styles.testName}>{test.name}</Text>

                {/* Validity Dates - matching web's test-validity-box */}
                <View style={styles.validityRow}>
                  <View style={styles.validityItem}>
                    <Text style={styles.validityLabel}>Start</Text>
                    <Text style={styles.validityValue}>
                      {test.availableFrom ? new Date(test.availableFrom).toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric" }) : "No date"}
                    </Text>
                  </View>
                  <View style={styles.validityItem}>
                    <Text style={styles.validityLabel}>End</Text>
                    <Text style={styles.validityValue}>
                      {test.validUntil ? new Date(test.validUntil).toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric" }) : "No expiry"}
                    </Text>
                  </View>
                  <View style={styles.validityItem}>
                    <Text style={styles.validityLabel}>Questions</Text>
                    <Text style={styles.validityValue}>{test.questions || 0}</Text>
                  </View>
                  <View style={styles.validityItem}>
                    <Text style={styles.validityLabel}>Duration</Text>
                    <Text style={styles.validityValue}>{test.duration || 60} min</Text>
                  </View>
                </View>

                <View style={styles.metaRow}>
                  <Text style={styles.metaText}>
                    🎯 {test.totalMarks || test.questions || 0} Marks • 🏆 Pass: {test.passingPercentage || 40}%
                  </Text>
                  {test.categoryName ? (
                    <Text style={styles.cardCategoryText}>📂 {test.categoryName}</Text>
                  ) : null}
                </View>

                {/* Resume Progress Bar - matching web's test-resume-progress */}
                {isResume ? (
                  <View style={styles.resumeProgressBox}>
                    <View style={styles.resumeInfoRow}>
                      <Text style={styles.resumeStoppedText}>Stopped at Q{(test.currentQuestionIndex || 0) + 1}</Text>
                      <Text style={styles.resumeCountText}>{test.answeredCount || 0} / {test.totalQuestions || test.questions || 0} Answered</Text>
                    </View>
                    <View style={styles.resumeBarTrack}>
                      <View style={[styles.resumeBarFill, { width: `${Math.min(100, Math.round(((test.answeredCount || 0) / (test.totalQuestions || test.questions || 1)) * 100))}%` }]} />
                    </View>
                  </View>
                ) : null}

                {isCompleted ? (
                  <Button
                    title="View Scorecard & Solutions →"
                    variant="outline"
                    size="md"
                    onPress={() => {
                      if (test.attemptId) onViewResult(test.attemptId);
                    }}
                  />
                ) : activeTab === "upcoming" ? (
                  <Button
                    title={test.availableFrom ? `Opens ${new Date(test.availableFrom).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}` : "Assessment Available Soon"}
                    variant="secondary"
                    size="md"
                    disabled
                  />
                ) : activeTab === "missed" ? (
                  <Button
                    title="Assessment Expired"
                    variant="danger"
                    size="md"
                    disabled
                  />
                ) : (
                  <Button
                    title={isResume ? `Resume test (Q${(test.currentQuestionIndex || 0) + 1}) →` : "Start Assessment →"}
                    variant={isResume ? "warning" : "primary"}
                    size="md"
                    onPress={() => onStartTest(test.id)}
                  />
                )}
              </Card>
            );
          })
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 48,
    paddingBottom: 16,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 13,
    color: "#64748b",
    lineHeight: 18,
  },
  searchContainer: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: "#ffffff",
  },
  categoryRow: {
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  categoryContent: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    gap: 8,
  },
  categoryPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  categoryPillActive: {
    backgroundColor: "#2563eb",
    borderColor: "#2563eb",
  },
  categoryText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#475569",
  },
  categoryTextActive: {
    color: "#ffffff",
  },
  tabsRow: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  tabButton: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
  },
  tabButtonText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#64748b",
  },
  listContent: {
    padding: 20,
  },
  testCard: {
    marginBottom: 14,
    padding: 18,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  durationText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748b",
  },
  testName: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 8,
  },
  metaRow: {
    marginBottom: 14,
    gap: 4,
  },
  metaText: {
    fontSize: 13,
    color: "#475569",
    fontWeight: "500",
  },
  cardCategoryText: {
    fontSize: 12,
    color: "#64748b",
    fontWeight: "600",
  },
  inProgressInfo: {
    backgroundColor: "#fef3c7",
    padding: 8,
    borderRadius: 8,
    marginBottom: 12,
  },
  inProgressText: {
    fontSize: 12,
    color: "#92400e",
    fontWeight: "700",
  },
  emptyCard: {
    alignItems: "center",
    paddingVertical: 36,
  },
  emptyIcon: {
    fontSize: 36,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 13,
    color: "#64748b",
    textAlign: "center",
  },
  validityRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    backgroundColor: "#f8fafc",
    padding: 8,
    borderRadius: 8,
    marginBottom: 10,
  },
  validityItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  validityLabel: {
    fontSize: 11,
    color: "#64748b",
    fontWeight: "600",
  },
  validityValue: {
    fontSize: 11,
    color: "#0f172a",
    fontWeight: "700",
  },
  resumeProgressBox: {
    backgroundColor: "#eff6ff",
    padding: 8,
    borderRadius: 8,
    marginBottom: 10,
  },
  resumeInfoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  resumeStoppedText: {
    fontSize: 11,
    color: "#1e40af",
    fontWeight: "700",
  },
  resumeCountText: {
    fontSize: 11,
    color: "#3b82f6",
    fontWeight: "600",
  },
  resumeBarTrack: {
    height: 6,
    backgroundColor: "#dbeafe",
    borderRadius: 3,
    overflow: "hidden",
  },
  resumeBarFill: {
    height: "100%",
    backgroundColor: "#2563eb",
    borderRadius: 3,
  },
  // ── In-Progress Hero Banner & Bookmark Styles ──
  resumeHeroBanner: {
    backgroundColor: "#fffbeb",
    borderWidth: 1.5,
    borderColor: "#f59e0b",
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    shadowColor: "#f59e0b",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  resumeHeroLeft: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  resumePulseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#d97706",
    marginTop: 4,
    marginRight: 10,
  },
  resumeHeroBadge: {
    fontSize: 10,
    fontWeight: "900",
    color: "#b45309",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  resumeHeroTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#78350f",
    marginBottom: 4,
  },
  resumeHeroSubtitle: {
    fontSize: 12,
    color: "#92400e",
    lineHeight: 16,
  },
  resumeHeroBtn: {
    backgroundColor: "#d97706",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  resumeHeroBtnText: {
    fontSize: 14,
    fontWeight: "900",
    color: "#ffffff",
  },
  cardHeaderRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  bookmarkBtn: {
    padding: 4,
  },
  bookmarkText: {
    fontSize: 20,
    color: "#94a3b8",
  },
  bookmarkSaved: {
    color: "#f59e0b",
  },
});

export default MyTestsScreen;

