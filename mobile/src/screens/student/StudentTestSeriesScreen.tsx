import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Image,
} from "react-native";
import { extendedApi, TestSeriesPackage } from "../../api/extendedApi";
import { useTenant } from "../../context/TenantContext";
import AppEmptyState from "../../components/AppEmptyState";
import Badge from "../../components/Badge";

interface Props {
  onStartExam: (examId: string) => void;
}

export const StudentTestSeriesScreen: React.FC<Props> = ({ onStartExam }) => {
  const { theme } = useTenant();
  const primaryColor = theme?.primaryColor || "#2563eb";

  const [packages, setPackages] = useState<TestSeriesPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedPackage, setSelectedPackage] = useState<TestSeriesPackage | null>(null);

  const fetchPackages = async () => {
    try {
      const res = await extendedApi.getStudentTestSeries();
      setPackages(res.packages || []);
    } catch {
      // Fallback empty list gracefully handled
      setPackages([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchPackages();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchPackages();
  };

  const renderPackageItem = ({ item }: { item: TestSeriesPackage }) => (
    <TouchableOpacity
      style={styles.packageCard}
      activeOpacity={0.85}
      onPress={() => setSelectedPackage(item)}
    >
      <View style={styles.cardHeader}>
        <View style={styles.titleContainer}>
          <Text style={styles.packageTitle} numberOfLines={2}>
            {item.title}
          </Text>
          {item.category && (
            <View style={styles.badge}><Badge label={item.category} variant="info" /></View>
          )}
        </View>
        <Text style={styles.chevron}>›</Text>
      </View>

      <Text style={styles.packageDescription} numberOfLines={3}>
        {item.description || "Comprehensive test series package designed for competitive exams."}
      </Text>

      <View style={styles.cardFooter}>
        <View style={styles.metaRow}>
          <Text style={styles.metaIcon}>📝</Text>
          <Text style={styles.metaText}>{item.examCount || item.exams?.length || 0} Tests</Text>
        </View>
        <TouchableOpacity
          style={[styles.viewTestsButton, { backgroundColor: primaryColor }]}
          onPress={() => setSelectedPackage(item)}
        >
          <Text style={styles.viewTestsText}>Explore Tests</Text>
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );

  if (loading && !refreshing) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={primaryColor} />
      </View>
    );
  }

  // If a package is opened to view its tests
  if (selectedPackage) {
    return (
      <View style={styles.container}>
        <View style={styles.detailHeader}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => setSelectedPackage(null)}
          >
            <Text style={styles.backButtonText}>‹ Back to Packages</Text>
          </TouchableOpacity>
          <Text style={styles.detailTitle}>{selectedPackage.title}</Text>
          <Text style={styles.detailSubtitle}>
            {selectedPackage.exams?.length || 0} Tests Included
          </Text>
        </View>

        <FlatList
          data={selectedPackage.exams || []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.testsListContent}
          ListEmptyComponent={
            <AppEmptyState
              icon="📝"
              title="No Tests Available Yet"
              subtitle="Exams in this test series are being finalized and will be unlocked soon."
            />
          }
          renderItem={({ item }) => (
            <View style={styles.examCard}>
              <View style={styles.examInfo}>
                <Text style={styles.examName}>{item.testName}</Text>
                <View style={styles.examMetaRow}>
                  <Text style={styles.examMetaBadge}>⏱️ {item.duration} mins</Text>
                  <Text style={styles.examMetaBadge}>❓ {item.totalQuestions} questions</Text>
                  <Text style={styles.examMetaBadge}>🏆 {item.totalMarks} marks</Text>
                </View>
              </View>

              <TouchableOpacity
                style={[
                  styles.launchExamBtn,
                  { backgroundColor: item.attempted ? "#10b981" : primaryColor },
                ]}
                onPress={() => onStartExam(item.id)}
              >
                <Text style={styles.launchExamBtnText}>
                  {item.attempted ? "Re-Take / View" : "Start Test"}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={packages}
        keyExtractor={(item) => item.id}
        renderItem={renderPackageItem}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[primaryColor]} />
        }
        ListHeaderComponent={
          <View style={styles.headerArea}>
            <Text style={styles.headerTitle}>🎯 Test Series Packages</Text>
            <Text style={styles.headerSubtitle}>
              Curated sectional and full-length mock exams to boost preparation.
            </Text>
          </View>
        }
        ListEmptyComponent={
          <AppEmptyState
            icon="📚"
            title="No Test Series Found"
            subtitle="You are currently not enrolled in any test series packages. Contact your institute admin."
          />
        }
      />
    </View>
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
  listContent: {
    padding: 16,
    paddingBottom: 36,
  },
  headerArea: {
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
  packageCard: {
    backgroundColor: "#131b2e",
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#1e293b",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 3,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 10,
  },
  titleContainer: {
    flex: 1,
    paddingRight: 8,
  },
  packageTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#f8fafc",
    marginBottom: 6,
  },
  badge: {
    alignSelf: "flex-start",
  },
  chevron: {
    fontSize: 24,
    color: "#64748b",
    fontWeight: "300",
  },
  packageDescription: {
    fontSize: 13,
    color: "#94a3b8",
    lineHeight: 18,
    marginBottom: 16,
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "#1e293b",
    paddingTop: 12,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  metaIcon: {
    fontSize: 14,
    marginRight: 6,
  },
  metaText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#cbd5e1",
  },
  viewTestsButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  viewTestsText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 13,
  },
  detailHeader: {
    padding: 16,
    backgroundColor: "#131b2e",
    borderBottomWidth: 1,
    borderBottomColor: "#1e293b",
  },
  backButton: {
    marginBottom: 8,
  },
  backButtonText: {
    fontSize: 14,
    color: "#38bdf8",
    fontWeight: "600",
  },
  detailTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#ffffff",
    marginBottom: 4,
  },
  detailSubtitle: {
    fontSize: 13,
    color: "#94a3b8",
  },
  testsListContent: {
    padding: 16,
  },
  examCard: {
    backgroundColor: "#131b2e",
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#1e293b",
  },
  examInfo: {
    marginBottom: 12,
  },
  examName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#ffffff",
    marginBottom: 8,
  },
  examMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  examMetaBadge: {
    fontSize: 12,
    color: "#cbd5e1",
    backgroundColor: "#1e293b",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  launchExamBtn: {
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  launchExamBtnText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
  },
});

export default StudentTestSeriesScreen;
