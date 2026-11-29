import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  SafeAreaView,
  ActivityIndicator,
  TouchableOpacity,
  StatusBar,
} from "react-native";
import { useTenant } from "../../context/TenantContext";
import { learningApi, AnnouncementItem } from "../../api/learningApi";
import AppEmptyState from "../../components/AppEmptyState";

export const AnnouncementsScreen: React.FC = () => {
  const { theme } = useTenant();
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const primaryColor = theme?.primaryColor || "#2563eb";

  const fetchAnnouncements = useCallback(async () => {
    try {
      setLoading(true);
      const res = await learningApi.getAnnouncements();
      setAnnouncements(res.announcements || []);
    } catch {
      // Retain existing
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAnnouncements();
  }, [fetchAnnouncements]);

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getTypeConfig = (item: AnnouncementItem) => {
    const isUrgent = item.priority === "urgent" || item.priority === "high";
    const type = (item as any).type || "announcement";

    if (isUrgent) return { icon: "🚨", color: "#dc2626", bg: "#fef2f2", border: "#fecaca", label: "URGENT" };
    if (type === "test") return { icon: "📝", color: "#7c3aed", bg: "#f5f3ff", border: "#ddd6fe", label: "TEST" };
    if (type === "result") return { icon: "📊", color: "#0284c7", bg: "#eff6ff", border: "#bfdbfe", label: "RESULT" };
    return { icon: "📢", color: primaryColor, bg: "#eff6ff", border: "#bfdbfe", label: "NOTICE" };
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "Recent";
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

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Announcements</Text>
        <Text style={styles.headerSubtitle}>
          Institutional updates, test alerts & administrative notices
        </Text>
      </View>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={primaryColor} />
          <Text style={styles.loadingText}>Loading announcements...</Text>
        </View>
      ) : announcements.length === 0 ? (
        <AppEmptyState
          icon="📢"
          title="No Active Announcements"
          subtitle="There are currently no new notifications or broadcasts published by your institution."
        />
      ) : (
        <FlatList
          data={announcements}
          keyExtractor={(item) => item.id || String(Math.random())}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchAnnouncements();
              }}
              colors={[primaryColor]}
              tintColor={primaryColor}
            />
          }
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => {
            const config = getTypeConfig(item);
            const itemId = item.id || String(Math.random());
            const isExpanded = expanded.has(itemId);
            const content = (item as any).content || (item as any).message || item.title || "";
            const hasLongContent = content.length > 120;

            return (
              <TouchableOpacity
                style={[
                  styles.card,
                  { borderLeftColor: config.color, borderLeftWidth: 4 },
                ]}
                onPress={() => toggleExpand(itemId)}
                activeOpacity={0.85}
              >
                {/* Card Top */}
                <View style={styles.cardHeader}>
                  <View style={[styles.typeBadge, { backgroundColor: config.bg, borderColor: config.border }]}>
                    <Text style={styles.typeBadgeIcon}>{config.icon}</Text>
                    <Text style={[styles.typeBadgeText, { color: config.color }]}>
                      {config.label}
                    </Text>
                  </View>
                  <Text style={styles.dateText}>{formatDate((item as any).createdAt || (item as any).date)}</Text>
                </View>

                {/* Title */}
                <Text style={styles.titleText}>{item.title}</Text>

                {/* Content */}
                {content ? (
                  <Text
                    style={styles.contentText}
                    numberOfLines={isExpanded ? undefined : 3}
                  >
                    {content}
                  </Text>
                ) : null}

                {/* Read More */}
                {hasLongContent && (
                  <TouchableOpacity
                    onPress={() => toggleExpand(itemId)}
                    style={styles.readMoreBtn}
                  >
                    <Text style={[styles.readMoreText, { color: config.color }]}>
                      {isExpanded ? "Show Less ▲" : "Read More ▼"}
                    </Text>
                  </TouchableOpacity>
                )}

                {/* Category tag if available */}
                {(item as any).category && (
                  <View style={styles.categoryTag}>
                    <Text style={styles.categoryTagText}>📂 {(item as any).category}</Text>
                  </View>
                )}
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
  loadingBox: { flex: 1, justifyContent: "center", alignItems: "center", gap: 14 },
  loadingText: { fontSize: 14, color: "#64748b", fontWeight: "500" },
  listContent: { padding: 16, gap: 12, paddingBottom: 32 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  typeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
  },
  typeBadgeIcon: { fontSize: 12 },
  typeBadgeText: { fontSize: 10, fontWeight: "800", letterSpacing: 0.5 },
  dateText: { fontSize: 11, color: "#94a3b8", fontWeight: "500" },
  titleText: {
    fontSize: 15,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 8,
    lineHeight: 20,
  },
  contentText: { fontSize: 13, color: "#475569", lineHeight: 20 },
  readMoreBtn: { marginTop: 8 },
  readMoreText: { fontSize: 12, fontWeight: "700" },
  categoryTag: {
    marginTop: 10,
    alignSelf: "flex-start",
    backgroundColor: "#f8fafc",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  categoryTagText: { fontSize: 11, fontWeight: "600", color: "#64748b" },
});

export default AnnouncementsScreen;
