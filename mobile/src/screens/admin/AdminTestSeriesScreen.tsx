import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  Modal,
  Alert,
  RefreshControl,
  ScrollView,
} from "react-native";
import { extendedApi, TestSeriesPackage } from "../../api/extendedApi";
import { adminApi } from "../../api/adminApi";
import { useTenant } from "../../context/TenantContext";
import Badge from "../../components/Badge";
import AppEmptyState from "../../components/AppEmptyState";

interface Props {
  onBack: () => void;
}

export const AdminTestSeriesScreen: React.FC<Props> = ({ onBack }) => {
  const { theme } = useTenant();
  const primaryColor = theme?.primaryColor || "#2563eb";

  const [packages, setPackages] = useState<TestSeriesPackage[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Create Package Modal
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formTitle, setFormTitle] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formCategory, setFormCategory] = useState("General");
  const [formValidityDays, setFormValidityDays] = useState("365");
  const [selectedExamIds, setSelectedExamIds] = useState<string[]>([]);

  const fetchData = async () => {
    try {
      const [pkgRes, examRes] = await Promise.all([
        extendedApi.getAdminTestSeries(),
        adminApi.getExams(),
      ]);
      setPackages(pkgRes.packages || []);
      setExams(examRes.exams || []);
    } catch {
      // Graceful fallback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const handleCreatePackage = async () => {
    if (!formTitle.trim()) {
      Alert.alert("Validation", "Package title is required.");
      return;
    }

    setSaving(true);
    try {
      await extendedApi.createTestSeriesPackage({
        title: formTitle,
        description: formDescription,
        category: formCategory,
        validityDays: parseInt(formValidityDays, 10) || 365,
        examCount: selectedExamIds.length,
        exams: exams.filter((e) => selectedExamIds.includes(e.id)),
      });
      Alert.alert("Success", "Test Series package created successfully.");
      setCreateModalVisible(false);
      // Reset
      setFormTitle("");
      setFormDescription("");
      setSelectedExamIds([]);
      fetchData();
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to create package.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePackage = (id: string) => {
    Alert.alert("Delete Package", "Are you sure you want to delete this test series package?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await extendedApi.deleteTestSeriesPackage(id);
            fetchData();
          } catch (e: any) {
            Alert.alert("Error", e?.message || "Failed to delete package.");
          }
        },
      },
    ]);
  };

  const toggleExam = (id: string) => {
    setSelectedExamIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Text style={styles.backBtnText}>‹ Back</Text>
        </TouchableOpacity>
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.headerTitle}>🎯 Test Series Packages</Text>
            <Text style={styles.headerSubtitle}>
              Bundle multiple mock assessments into structured test series packages.
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.addBtn, { backgroundColor: primaryColor }]}
            onPress={() => setCreateModalVisible(true)}
          >
            <Text style={styles.addBtnText}>+ New Package</Text>
          </TouchableOpacity>
        </View>
      </View>

      {loading && !refreshing ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={primaryColor} />
        </View>
      ) : (
        <FlatList
          data={packages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[primaryColor]} />
          }
          ListEmptyComponent={
            <AppEmptyState
              icon="📦"
              title="No Test Series Created"
              subtitle="Create test series bundles to organize full-length tests for competitive exams."
            />
          }
          renderItem={({ item }) => (
            <View style={styles.pkgCard}>
              <View style={styles.pkgHeader}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.pkgTitle}>{item.title}</Text>
                  {item.category && (
                    <View style={styles.badge}><Badge label={item.category} variant="primary" /></View>
                  )}
                </View>
                <TouchableOpacity onPress={() => handleDeletePackage(item.id)}>
                  <Text style={styles.deleteIcon}>🗑️</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.pkgDesc} numberOfLines={2}>
                {item.description || "Comprehensive test series package."}
              </Text>

              <View style={styles.pkgFooter}>
                <Text style={styles.metaBadge}>
                  📝 {item.examCount || item.exams?.length || 0} Exams Included
                </Text>
                <Text style={styles.metaBadge}>
                  ⏳ {item.validityDays || 365} Days Validity
                </Text>
              </View>
            </View>
          )}
        />
      )}

      {/* Create Package Modal */}
      <Modal
        visible={createModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setCreateModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={styles.modalContent}>
            <Text style={styles.modalTitle}>Create Test Series Package</Text>

            <Text style={styles.inputLabel}>Package Title *</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="e.g. UPSC Prelims Mock Test Series 2026"
              value={formTitle}
              onChangeText={setFormTitle}
            />

            <Text style={styles.inputLabel}>Description</Text>
            <TextInput
              style={[styles.modalInput, styles.multilineInput]}
              placeholder="Brief overview of tests and syllabus covered..."
              multiline
              numberOfLines={3}
              value={formDescription}
              onChangeText={setFormDescription}
            />

            <View style={styles.rowInputs}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.inputLabel}>Category / Target</Text>
                <TextInput
                  style={styles.modalInput}
                  value={formCategory}
                  onChangeText={setFormCategory}
                />
              </View>
              <View style={{ flex: 1, marginLeft: 8 }}>
                <Text style={styles.inputLabel}>Validity (Days)</Text>
                <TextInput
                  style={styles.modalInput}
                  keyboardType="numeric"
                  value={formValidityDays}
                  onChangeText={setFormValidityDays}
                />
              </View>
            </View>

            <Text style={[styles.inputLabel, { marginTop: 14 }]}>
              Select Included Assessments ({selectedExamIds.length} selected):
            </Text>
            <View style={styles.examsSelectorBox}>
              {exams.map((exam) => {
                const checked = selectedExamIds.includes(exam.id);
                return (
                  <TouchableOpacity
                    key={exam.id}
                    style={[styles.examChoiceRow, checked && styles.examChoiceSelected]}
                    onPress={() => toggleExam(exam.id)}
                  >
                    <View style={styles.checkbox}>
                      {checked && <Text style={styles.checkText}>✓</Text>}
                    </View>
                    <Text style={styles.examChoiceName}>{exam.testName}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setCreateModalVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: primaryColor }]}
                onPress={handleCreatePackage}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>Create Package</Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  header: {
    padding: 16,
    backgroundColor: "#f8fafc",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  backBtn: {
    marginBottom: 8,
  },
  backBtnText: {
    fontSize: 14,
    color: "#2563eb",
    fontWeight: "600",
  },
  titleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0f172a",
  },
  headerSubtitle: {
    fontSize: 12,
    color: "#64748b",
    marginTop: 2,
  },
  addBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  addBtnText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 12,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  listContent: {
    padding: 16,
  },
  pkgCard: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  pkgHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 6,
  },
  pkgTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#0f172a",
    marginBottom: 4,
  },
  badge: {
    alignSelf: "flex-start",
  },
  deleteIcon: {
    fontSize: 16,
  },
  pkgDesc: {
    fontSize: 13,
    color: "#64748b",
    lineHeight: 18,
    marginBottom: 12,
  },
  pkgFooter: {
    flexDirection: "row",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingTop: 10,
  },
  metaBadge: {
    fontSize: 12,
    color: "#475569",
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    fontWeight: "600",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    padding: 20,
  },
  modalContent: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 14,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#334155",
    marginBottom: 4,
    marginTop: 8,
  },
  modalInput: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: "#0f172a",
  },
  multilineInput: {
    height: 60,
    textAlignVertical: "top",
  },
  rowInputs: {
    flexDirection: "row",
  },
  examsSelectorBox: {
    maxHeight: 180,
    marginVertical: 8,
  },
  examChoiceRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 6,
    marginBottom: 4,
  },
  examChoiceSelected: {
    backgroundColor: "#eff6ff",
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: "#94a3b8",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 10,
  },
  checkText: {
    color: "#2563eb",
    fontWeight: "800",
    fontSize: 12,
  },
  examChoiceName: {
    fontSize: 13,
    color: "#0f172a",
    fontWeight: "500",
  },
  modalButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 12,
    marginTop: 20,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
  },
  cancelBtnText: {
    color: "#475569",
    fontWeight: "600",
  },
  saveBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
  },
  saveBtnText: {
    color: "#ffffff",
    fontWeight: "700",
  },
});

export default AdminTestSeriesScreen;
