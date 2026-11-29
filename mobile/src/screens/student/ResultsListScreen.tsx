import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  SafeAreaView,
  ActivityIndicator,
  StatusBar,
} from "react-native";
import { useAuth } from "../../context/AuthContext";
import { useTenant } from "../../context/TenantContext";
import { examApi } from "../../api/examApi";
import { TestHistoryItem } from "../../types/exam";
import AppEmptyState from "../../components/AppEmptyState";

interface ResultsListScreenProps {
  onSelectResult: (attemptId: string) => void;
}

export const ResultsListScreen: React.FC<ResultsListScreenProps> = ({ onSelectResult }) => {
  const { userId } = useAuth();
  const { theme } = useTenant();
  const [history, setHistory] = useState<TestHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<"all" | "passed" | "failed">("all");

  const primaryColor = theme?.primaryColor || "#2563eb";

  const fetchHistory = useCallback(async () => {
    try {
      setLoading(true);
      const res = await examApi.getTestHistory(userId);
      setHistory(res.history || []);
    } catch {
      // Retain existing
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const filteredHistory = history.filter((item) => {
    if (filter === "passed") return item.passed;
    if (filter === "failed") return !item.passed;
    return true;
  });

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    } catch {
      return dateStr;
    }
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}m ${s}s`;
  };

  // Summary stats
  const passedCount = history.filter((h) => h.passed).length;
  const avgPct = history.length
    ? Math.round(history.reduce((acc, h) => acc + h.percentage, 0) / history.length)
    : 0;
  const bestPct = history.length
    ? Math.max(...history.map((h) => Math.round(h.percentage)))
    : 0;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Assessment Reports</Text>
        <Text style={styles.headerSubtitle}>
          Detailed score analysis, question reviews & sectional performance
        </Text>
      </View>

      {!loading && history.length > 0 && (
        <>
          {/* Summary Stats */}
          <View style={styles.summaryRow}>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryValue}>{history.length}</Text>
              <Text style={styles.summaryLabel}>Total Attempts</Text>
            </View>
            <View style={[styles.summaryCard, { borderLeftWidth: 1, borderRightWidth: 1, borderColor: "#e2e8f0" }]}>
              <Text style={[styles.summaryValue, { color: "#16a34a" }]}>{passedCount}</Text>
              <Text style={styles.summaryLabel}>Passed</Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={[styles.summaryValue, { color: primaryColor }]}>{avgPct}%</Text>
              <Text style={styles.summaryLabel}>Avg Score</Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={[styles.summaryValue, { color: "#f59e0b" }]}>{bestPct}%</Text>
              <Text style={styles.summaryLabel}>Best Score</Text>
            </View>
          </View>

          {/* Filter Tabs */}
          <View style={styles.filterRow}>
            {(["all", "passed", "failed"] as const).map((f) => (
              <TouchableOpacity
                key={f}
                style={[
                  styles.filterTab,
                  filter === f && [styles.filterTabActive, { borderColor: primaryColor }],
                ]}
                onPress={() => setFilter(f)}
              >
                <Text
                  style={[
                    styles.filterTabText,
                    filter === f && [styles.filterTabTextActive, { color: primaryColor }],
                  ]}
                >
                  {f === "all" ? `All (${history.length})` : f === "passed" ? `✓ Passed (${passedCount})` : `✗ Failed (${history.length - passedCount})`}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      )}

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={primaryColor} />
          <Text style={styles.loadingText}>Loading reports...</Text>
        </View>
      ) : filteredHistory.length === 0 ? (
        <AppEmptyState
          icon="📊"
          title={filter !== "all" ? `No ${filter} attempts` : "No Assessment Reports Yet"}
          subtitle={
            filter !== "all"
              ? `You have no ${filter} assessments.`
              : "Complete an assigned exam to unlock detailed score cards and question solutions."
          }
        />
      ) : (
        <FlatList
          data={filteredHistory}
          keyExtractor={(item) => item.attemptId || String(Math.random())}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); fetchHistory(); }}
              colors={[primaryColor]}
              tintColor={primaryColor}
            />
          }
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => {
            const isPassed = item.passed;
            const pct = Math.round(item.percentage);
            const passColor = isPassed ? "#16a34a" : "#dc2626";
            const passBg = isPassed ? "#f0fdf4" : "#fef2f2";

            return (
              <TouchableOpacity
                style={styles.resultCard}
                onPress={() => onSelectResult(item.attemptId)}
                activeOpacity={0.85}
              >
                {/* Top Row */}
                <View style={styles.cardTopRow}>
                  <View style={[styles.statusBadge, { backgroundColor: passBg }]}>
                    <Text style={[styles.statusBadgeText, { color: passColor }]}>
                      {isPassed ? "✓ PASSED" : "✗ FAILED"}
                    </Text>
                  </View>
                  <Text style={styles.dateText}>{formatDate(item.submittedAt)}</Text>
                </View>

                {/* Test Name */}
                <Text style={styles.testName} numberOfLines={2}>
                  {item.testName}
                </Text>

                {/* Score Display */}
                <View style={styles.scoreRow}>
                  <View style={styles.scoreBlock}>
                    <Text style={[styles.scorePercent, { color: passColor }]}>{pct}%</Text>
                    <Text style={styles.scoreMarks}>
                      {item.scoredMarks} / {item.totalMarks} marks
                    </Text>
                  </View>

                  {/* Progress Bar */}
                  <View style={styles.scoreBarWrap}>
                    <View style={styles.scoreBarTrack}>
                      <View
                        style={[
                          styles.scoreBarFill,
                          { width: `${Math.min(100, pct)}%`, backgroundColor: passColor },
                        ]}
                      />
                    </View>
                    {item.timeSpentSec > 0 && (
                      <Text style={styles.timeText}>⏱ {formatTime(item.timeSpentSec)}</Text>
                    )}
                  </View>
                </View>

                {/* View Report Link */}
                <View style={styles.viewReportRow}>
                  <Text style={[styles.viewReportText, { color: primaryColor }]}>
                    View Detailed Report & Solutions →
                  </Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  headerTitle: { fontSize: 22, fontWeight: "900", color: "#0f172a", marginBottom: 2 },
  headerSubtitle: { fontSize: 13, color: "#64748b", lineHeight: 18 },
  summaryRow: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  summaryCard: {
    flex: 1,
    paddingVertical: 14,
    alignItems: "center",
  },
  summaryValue: { fontSize: 18, fontWeight: "900", color: "#0f172a", marginBottom: 2 },
  summaryLabel: { fontSize: 10, fontWeight: "600", color: "#64748b" },
  filterRow: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  filterTab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: "#f8fafc",
    borderWidth: 1.5,
    borderColor: "#e2e8f0",
  },
  filterTabActive: { backgroundColor: "#eff6ff" },
  filterTabText: { fontSize: 12, fontWeight: "700", color: "#64748b" },
  filterTabTextActive: { fontWeight: "800" },
  loadingBox: { flex: 1, justifyContent: "center", alignItems: "center", gap: 14 },
  loadingText: { fontSize: 14, color: "#64748b", fontWeight: "500" },
  listContent: { padding: 16, gap: 12, paddingBottom: 32 },
  resultCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 18,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  statusBadgeText: { fontSize: 12, fontWeight: "800" },
  dateText: { fontSize: 12, color: "#94a3b8", fontWeight: "500" },
  testName: { fontSize: 16, fontWeight: "800", color: "#0f172a", marginBottom: 12, lineHeight: 22 },
  scoreRow: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 14 },
  scoreBlock: { alignItems: "center" },
  scorePercent: { fontSize: 26, fontWeight: "900", lineHeight: 30 },
  scoreMarks: { fontSize: 11, color: "#64748b", fontWeight: "600", marginTop: 2 },
  scoreBarWrap: { flex: 1, gap: 6 },
  scoreBarTrack: {
    height: 8,
    backgroundColor: "#f1f5f9",
    borderRadius: 4,
    overflow: "hidden",
  },
  scoreBarFill: { height: "100%", borderRadius: 4 },
  timeText: { fontSize: 11, color: "#94a3b8", fontWeight: "600" },
  viewReportRow: {
    borderTopWidth: 1,
    borderTopColor: "#f8fafc",
    paddingTop: 12,
    alignItems: "flex-end",
  },
  viewReportText: { fontSize: 13, fontWeight: "700" },
});

export default ResultsListScreen;
