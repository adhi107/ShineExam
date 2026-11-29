import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Dimensions,
} from "react-native";
import { extendedApi } from "../../api/extendedApi";
import { useAuth } from "../../context/AuthContext";
import { useTenant } from "../../context/TenantContext";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

export const PerformanceAnalyticsScreen: React.FC = () => {
  const { userId } = useAuth();
  const { theme } = useTenant();
  const primaryColor = theme?.primaryColor || "#2563eb";

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [performanceData, setPerformanceData] = useState<{
    history: any[];
    subjectPerformance: Record<string, { total: number; scored: number; accuracy: number }>;
    recentActivity: Array<{ date: string; count: number; score: number }>;
  }>({
    history: [],
    subjectPerformance: {},
    recentActivity: [],
  });

  const fetchData = async () => {
    try {
      const res = await extendedApi.getCandidatePerformance(userId);
      setPerformanceData(res);
    } catch {
      // Graceful fallback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [userId]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const totalExams = performanceData.history.length;
  const passedExams = performanceData.history.filter((h) => h.passed).length;
  const overallAvg =
    totalExams > 0
      ? Math.round(
          performanceData.history.reduce((acc, h) => acc + (h.percentage || 0), 0) / totalExams
        )
      : 0;

  if (loading && !refreshing) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={primaryColor} />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[primaryColor]} />
      }
    >
      <View style={styles.header}>
        <Text style={styles.headerTitle}>📊 Performance & Analytics</Text>
        <Text style={styles.headerSubtitle}>
          Track your exam progress, subject mastery, and learning consistency.
        </Text>
      </View>

      {/* KPI Cards */}
      <View style={styles.kpiGrid}>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiValue}>{totalExams}</Text>
          <Text style={styles.kpiLabel}>Total Tests Taken</Text>
        </View>

        <View style={styles.kpiCard}>
          <Text style={[styles.kpiValue, { color: "#10b981" }]}>{passedExams}</Text>
          <Text style={styles.kpiLabel}>Tests Passed</Text>
        </View>

        <View style={styles.kpiCard}>
          <Text style={[styles.kpiValue, { color: "#38bdf8" }]}>{overallAvg}%</Text>
          <Text style={styles.kpiLabel}>Average Score</Text>
        </View>

        <View style={styles.kpiCard}>
          <Text style={[styles.kpiValue, { color: "#a855f7" }]}>
            {totalExams > 0 ? `${Math.round((passedExams / totalExams) * 100)}%` : "0%"}
          </Text>
          <Text style={styles.kpiLabel}>Pass Rate</Text>
        </View>
      </View>

      {/* Subject-Wise Performance Breakdown */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>🎯 Section & Subject Mastery</Text>
        {Object.keys(performanceData.subjectPerformance).length === 0 ? (
          <Text style={styles.emptyText}>
            Detailed subject breakdown will appear after you complete more sectional assessments.
          </Text>
        ) : (
          Object.entries(performanceData.subjectPerformance).map(([subject, stats]) => (
            <View key={subject} style={styles.subjectRow}>
              <View style={styles.subjectHeader}>
                <Text style={styles.subjectName}>{subject}</Text>
                <Text style={styles.subjectAccuracy}>{stats.accuracy || 0}% Accuracy</Text>
              </View>
              <View style={styles.progressBarBg}>
                <View
                  style={[
                    styles.progressBarFill,
                    {
                      width: `${Math.min(100, stats.accuracy || 0)}%`,
                      backgroundColor: (stats.accuracy || 0) >= 60 ? "#10b981" : "#f59e0b",
                    },
                  ]}
                />
              </View>
            </View>
          ))
        )}
      </View>

      {/* Recent Assessment Attempts */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>🕒 Recent Exam Attempts</Text>
        {performanceData.history.length === 0 ? (
          <Text style={styles.emptyText}>No exam attempts recorded yet.</Text>
        ) : (
          performanceData.history.slice(0, 5).map((attempt, idx) => (
            <View key={idx} style={styles.attemptItem}>
              <View style={styles.attemptInfo}>
                <Text style={styles.attemptName}>{attempt.testName || "Online Assessment"}</Text>
                <Text style={styles.attemptDate}>
                  {attempt.submittedAt ? new Date(attempt.submittedAt).toLocaleDateString() : "Recent"}
                </Text>
              </View>
              <View
                style={[
                  styles.scoreBadge,
                  { backgroundColor: attempt.passed ? "rgba(16, 185, 129, 0.2)" : "rgba(239, 68, 68, 0.2)" },
                ]}
              >
                <Text
                  style={[
                    styles.scoreText,
                    { color: attempt.passed ? "#10b981" : "#ef4444" },
                  ]}
                >
                  {attempt.scoredMarks}/{attempt.totalMarks} ({Math.round(attempt.percentage || 0)}%)
                </Text>
              </View>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#090e1a",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#090e1a",
  },
  contentContainer: {
    padding: 16,
    paddingBottom: 40,
  },
  header: {
    marginBottom: 20,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: "#ffffff",
    marginBottom: 6,
  },
  headerSubtitle: {
    fontSize: 14,
    color: "#94a3b8",
    lineHeight: 20,
  },
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 20,
  },
  kpiCard: {
    width: (SCREEN_WIDTH - 44) / 2,
    backgroundColor: "#131b2e",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: "#1e293b",
    alignItems: "center",
  },
  kpiValue: {
    fontSize: 26,
    fontWeight: "800",
    color: "#ffffff",
    marginBottom: 4,
  },
  kpiLabel: {
    fontSize: 12,
    color: "#94a3b8",
    fontWeight: "600",
  },
  sectionCard: {
    backgroundColor: "#131b2e",
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: "#1e293b",
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#ffffff",
    marginBottom: 14,
  },
  emptyText: {
    fontSize: 13,
    color: "#64748b",
    fontStyle: "italic",
    lineHeight: 18,
  },
  subjectRow: {
    marginBottom: 14,
  },
  subjectHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  subjectName: {
    fontSize: 14,
    color: "#f8fafc",
    fontWeight: "600",
  },
  subjectAccuracy: {
    fontSize: 13,
    color: "#94a3b8",
    fontWeight: "600",
  },
  progressBarBg: {
    height: 8,
    backgroundColor: "#1e293b",
    borderRadius: 4,
    overflow: "hidden",
  },
  progressBarFill: {
    height: "100%",
    borderRadius: 4,
  },
  attemptItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#1e293b",
  },
  attemptInfo: {
    flex: 1,
    paddingRight: 10,
  },
  attemptName: {
    fontSize: 14,
    fontWeight: "700",
    color: "#f8fafc",
    marginBottom: 4,
  },
  attemptDate: {
    fontSize: 12,
    color: "#64748b",
  },
  scoreBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  scoreText: {
    fontSize: 13,
    fontWeight: "700",
  },
});

export default PerformanceAnalyticsScreen;
