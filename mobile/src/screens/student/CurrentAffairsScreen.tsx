import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Linking,
  ScrollView,
} from "react-native";
import { extendedApi, CurrentAffairsItem } from "../../api/extendedApi";
import { useTenant } from "../../context/TenantContext";
import AppEmptyState from "../../components/AppEmptyState";
import Badge from "../../components/Badge";

export const CurrentAffairsScreen: React.FC = () => {
  const { theme } = useTenant();
  const primaryColor = theme?.primaryColor || "#2563eb";

  const [activeTab, setActiveTab] = useState<"daily" | "capsules" | "pyq">("daily");
  const [items, setItems] = useState<CurrentAffairsItem[]>([]);
  const [capsules, setCapsules] = useState<Array<{ id: string; title: string; month: string; pdfUrl: string }>>([]);
  const [pyqQuestions, setPyqQuestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = async () => {
    try {
      if (activeTab === "daily") {
        const res = await extendedApi.getCurrentAffairs();
        setItems(res.items || []);
      } else if (activeTab === "capsules") {
        const res = await extendedApi.getMonthlyCapsules();
        setCapsules(res.capsules || []);
      } else {
        const res = await extendedApi.getPYQQuestions();
        setPyqQuestions(res.questions || []);
      }
    } catch {
      // Graceful error handling
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchData();
  }, [activeTab]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const handleOpenPdf = (url: string) => {
    if (url) {
      Linking.openURL(url).catch(() => {});
    }
  };

  return (
    <View style={styles.container}>
      {/* Tab Selector */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === "daily" && [styles.activeTab, { borderBottomColor: primaryColor }]]}
          onPress={() => setActiveTab("daily")}
        >
          <Text style={[styles.tabText, activeTab === "daily" && { color: primaryColor }]}>
            📰 Daily News
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabButton, activeTab === "capsules" && [styles.activeTab, { borderBottomColor: primaryColor }]]}
          onPress={() => setActiveTab("capsules")}
        >
          <Text style={[styles.tabText, activeTab === "capsules" && { color: primaryColor }]}>
            📦 Capsules
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabButton, activeTab === "pyq" && [styles.activeTab, { borderBottomColor: primaryColor }]]}
          onPress={() => setActiveTab("pyq")}
        >
          <Text style={[styles.tabText, activeTab === "pyq" && { color: primaryColor }]}>
            🎯 PYQ Practice
          </Text>
        </TouchableOpacity>
      </View>

      {loading && !refreshing ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={primaryColor} />
        </View>
      ) : activeTab === "daily" ? (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[primaryColor]} />}
          ListEmptyComponent={
            <AppEmptyState
              icon="📰"
              title="No Current Affairs Found"
              subtitle="Daily current affairs updates will appear here once published."
            />
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Badge label={item.category || "General"} variant="primary" />
                <Text style={styles.dateText}>{item.date || "Today"}</Text>
              </View>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.cardContent}>{item.content}</Text>
              {item.source && (
                <Text style={styles.sourceText}>Source: {item.source}</Text>
              )}
            </View>
          )}
        />
      ) : activeTab === "capsules" ? (
        <FlatList
          data={capsules}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[primaryColor]} />}
          ListEmptyComponent={
            <AppEmptyState
              icon="📑"
              title="No Monthly Capsules"
              subtitle="Monthly compilation digests are updated at the end of each month."
            />
          }
          renderItem={({ item }) => (
            <View style={styles.capsuleCard}>
              <View style={styles.capsuleIconArea}>
                <Text style={styles.capsuleIcon}>📥</Text>
              </View>
              <View style={styles.capsuleInfo}>
                <Text style={styles.capsuleTitle}>{item.title}</Text>
                <Text style={styles.capsuleMonth}>{item.month}</Text>
              </View>
              <TouchableOpacity
                style={[styles.downloadBtn, { backgroundColor: primaryColor }]}
                onPress={() => handleOpenPdf(item.pdfUrl)}
              >
                <Text style={styles.downloadBtnText}>View PDF</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      ) : (
        <FlatList
          data={pyqQuestions}
          keyExtractor={(item, index) => item.id || String(index)}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[primaryColor]} />}
          ListEmptyComponent={
            <AppEmptyState
              icon="🎯"
              title="No PYQs Available"
              subtitle="Previous year question bank items will appear here."
            />
          }
          renderItem={({ item, index }) => (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Badge label={`PYQ #${index + 1}`} variant="info" />
                {item.year && <Text style={styles.dateText}>{item.year}</Text>}
              </View>
              <Text style={styles.cardTitle}>{item.question}</Text>
              {Array.isArray(item.options) && (
                <View style={styles.optionsList}>
                  {item.options.map((opt: string, i: number) => (
                    <Text key={i} style={styles.optionText}>
                      {String.fromCharCode(65 + i)}. {opt}
                    </Text>
                  ))}
                </View>
              )}
              {item.correctAnswer && (
                <View style={styles.answerBox}>
                  <Text style={styles.answerLabel}>Correct Answer: {String(item.correctAnswer)}</Text>
                  {item.explanation && (
                    <Text style={styles.explanationText}>💡 {item.explanation}</Text>
                  )}
                </View>
              )}
            </View>
          )}
        />
      )}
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
  tabBar: {
    flexDirection: "row",
    backgroundColor: "#131b2e",
    borderBottomWidth: 1,
    borderBottomColor: "#1e293b",
  },
  tabButton: {
    flex: 1,
    paddingVertical: 14,
    alignItems: "center",
  },
  activeTab: {
    borderBottomWidth: 3,
  },
  tabText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#94a3b8",
  },
  listContent: {
    padding: 16,
    paddingBottom: 36,
  },
  card: {
    backgroundColor: "#131b2e",
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#1e293b",
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  dateText: {
    fontSize: 12,
    color: "#64748b",
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#f8fafc",
    marginBottom: 8,
    lineHeight: 22,
  },
  cardContent: {
    fontSize: 14,
    color: "#cbd5e1",
    lineHeight: 20,
    marginBottom: 8,
  },
  sourceText: {
    fontSize: 12,
    color: "#64748b",
    fontStyle: "italic",
  },
  capsuleCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#131b2e",
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#1e293b",
  },
  capsuleIconArea: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: "#1e293b",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
  },
  capsuleIcon: {
    fontSize: 22,
  },
  capsuleInfo: {
    flex: 1,
  },
  capsuleTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#f8fafc",
    marginBottom: 4,
  },
  capsuleMonth: {
    fontSize: 12,
    color: "#94a3b8",
  },
  downloadBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  downloadBtnText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "700",
  },
  optionsList: {
    marginVertical: 10,
    gap: 6,
  },
  optionText: {
    fontSize: 13,
    color: "#cbd5e1",
  },
  answerBox: {
    marginTop: 10,
    padding: 10,
    backgroundColor: "#0d1f2d",
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: "#10b981",
  },
  answerLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: "#10b981",
    marginBottom: 4,
  },
  explanationText: {
    fontSize: 12,
    color: "#94a3b8",
    lineHeight: 18,
  },
});

export default CurrentAffairsScreen;
