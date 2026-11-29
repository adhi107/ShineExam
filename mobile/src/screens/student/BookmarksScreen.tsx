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
  Alert,
} from "react-native";
import { useAuth } from "../../context/AuthContext";
import { useTenant } from "../../context/TenantContext";
import { learningApi } from "../../api/learningApi";
import AppEmptyState from "../../components/AppEmptyState";

interface BookmarksScreenProps {
  onOpenTest?: (testId: string) => void;
}

export const BookmarksScreen: React.FC<BookmarksScreenProps> = ({ onOpenTest }) => {
  const { userId } = useAuth();
  const { theme } = useTenant();
  const [bookmarks, setBookmarks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchBookmarks = useCallback(async () => {
    try {
      setLoading(true);
      const res = await learningApi.getBookmarks(userId);
      setBookmarks(res.bookmarks || []);
    } catch (e: any) {
      // Failed to load
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchBookmarks();
  }, [fetchBookmarks]);

  const handleRemoveBookmark = async (bookmarkId: string) => {
    try {
      await learningApi.removeBookmark(bookmarkId, userId);
      setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId && b._id !== bookmarkId));
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not remove bookmark.");
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>⭐ Saved Bookmarks</Text>
        <Text style={styles.headerSubtitle}>
          Review tricky questions and solutions you marked for revision
        </Text>
      </View>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={theme.primaryColor || "#2563eb"} />
        </View>
      ) : bookmarks.length === 0 ? (
        <AppEmptyState
          icon="⭐"
          title="No Bookmarked Questions"
          subtitle="While taking exams or reviewing reports, tap the bookmark icon to save questions here."
        />
      ) : (
        <FlatList
          data={bookmarks}
          keyExtractor={(item) => item.id || item._id || String(Math.random())}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchBookmarks();
              }}
            />
          }
          contentContainerStyle={styles.listContent}
          renderItem={({ item, index }) => {
            const isExpanded = expandedId === (item.id || item._id);
            return (
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.qNumBadge}>
                    <Text style={styles.qNumText}>Q{index + 1}</Text>
                  </View>
                  <Text style={styles.examTag} numberOfLines={1}>
                    {item.testName || "Assessment"}
                  </Text>
                  <TouchableOpacity
                    onPress={() => handleRemoveBookmark(item.id || item._id)}
                    style={styles.deleteBtn}
                  >
                    <Text style={styles.deleteBtnText}>🗑️</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.questionText}>
                  {item.questionText || item.question || "Question content"}
                </Text>

                {item.options && Array.isArray(item.options) && (
                  <View style={styles.optionsWrap}>
                    {item.options.map((opt: string, optIdx: number) => {
                      const isCorrect =
                        String(item.correctAnswer) === String(opt) ||
                        (Array.isArray(item.correctAnswer) &&
                          item.correctAnswer.includes(String(optIdx)));
                      return (
                        <View
                          key={optIdx}
                          style={[
                            styles.optionRow,
                            isExpanded && isCorrect && styles.optionCorrect,
                          ]}
                        >
                          <Text style={styles.optionLetter}>
                            {String.fromCharCode(65 + optIdx)}.
                          </Text>
                          <Text
                            style={[
                              styles.optionText,
                              isExpanded && isCorrect && styles.optionTextCorrect,
                            ]}
                          >
                            {opt}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                )}

                {isExpanded && item.explanation && (
                  <View style={styles.explanationBox}>
                    <Text style={styles.explanationTitle}>💡 Explanation / Solution:</Text>
                    <Text style={styles.explanationText}>{item.explanation}</Text>
                  </View>
                )}

                <TouchableOpacity
                  style={styles.expandToggle}
                  onPress={() =>
                    setExpandedId(isExpanded ? null : item.id || item._id)
                  }
                >
                  <Text
                    style={[
                      styles.expandToggleText,
                      { color: theme.primaryColor || "#2563eb" },
                    ]}
                  >
                    {isExpanded ? "Hide Solution ▲" : "View Correct Answer & Solution ▼"}
                  </Text>
                </TouchableOpacity>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
  },
  headerSubtitle: {
    fontSize: 12,
    color: "#64748b",
    marginTop: 2,
  },
  loadingBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  listContent: {
    padding: 16,
    gap: 12,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
    gap: 8,
  },
  qNumBadge: {
    backgroundColor: "#eff6ff",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  qNumText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#2563eb",
  },
  examTag: {
    flex: 1,
    fontSize: 12,
    color: "#64748b",
    fontWeight: "600",
  },
  deleteBtn: {
    padding: 4,
  },
  deleteBtnText: {
    fontSize: 14,
  },
  questionText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1e293b",
    lineHeight: 20,
    marginBottom: 12,
  },
  optionsWrap: {
    gap: 6,
    marginBottom: 10,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#f8fafc",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 8,
  },
  optionCorrect: {
    backgroundColor: "#ecfdf5",
    borderColor: "#10b981",
  },
  optionLetter: {
    fontSize: 12,
    fontWeight: "800",
    color: "#64748b",
  },
  optionText: {
    fontSize: 13,
    color: "#334155",
    flex: 1,
  },
  optionTextCorrect: {
    color: "#065f46",
    fontWeight: "700",
  },
  explanationBox: {
    backgroundColor: "#eff6ff",
    borderLeftWidth: 3,
    borderLeftColor: "#2563eb",
    padding: 12,
    borderRadius: 8,
    marginTop: 8,
    marginBottom: 8,
  },
  explanationTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: "#1e40af",
    marginBottom: 4,
  },
  explanationText: {
    fontSize: 13,
    color: "#1e3a8a",
    lineHeight: 18,
  },
  expandToggle: {
    paddingVertical: 8,
    alignItems: "center",
    marginTop: 4,
  },
  expandToggleText: {
    fontSize: 12,
    fontWeight: "800",
  },
});

export default BookmarksScreen;
