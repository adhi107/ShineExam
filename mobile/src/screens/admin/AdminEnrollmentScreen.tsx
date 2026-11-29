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
} from "react-native";
import { extendedApi } from "../../api/extendedApi";
import { adminApi } from "../../api/adminApi";
import { useTenant } from "../../context/TenantContext";
import Badge from "../../components/Badge";
import AppEmptyState from "../../components/AppEmptyState";

interface Props {
  onBack: () => void;
}

export const AdminEnrollmentScreen: React.FC<Props> = ({ onBack }) => {
  const { theme } = useTenant();
  const primaryColor = theme?.primaryColor || "#2563eb";

  const [batches, setBatches] = useState<any[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [assignModalVisible, setAssignModalVisible] = useState(false);
  const [selectedBatch, setSelectedBatch] = useState<any | null>(null);
  const [selectedExamIds, setSelectedExamIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const fetchData = async () => {
    try {
      const [batchRes, examRes] = await Promise.all([
        extendedApi.getEnrollmentBatches(),
        adminApi.getExams(),
      ]);
      setBatches(batchRes.batches || []);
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

  const handleOpenAssignModal = (batch: any) => {
    setSelectedBatch(batch);
    setSelectedExamIds(batch.assignedExams || []);
    setAssignModalVisible(true);
  };

  const toggleExamSelection = (examId: string) => {
    setSelectedExamIds((prev) =>
      prev.includes(examId) ? prev.filter((id) => id !== examId) : [...prev, examId]
    );
  };

  const handleSaveAssignments = async () => {
    if (!selectedBatch) return;
    setSaving(true);
    try {
      await extendedApi.assignExamToBatch({
        batchId: selectedBatch.id || selectedBatch.name,
        examIds: selectedExamIds,
      });
      Alert.alert("Success", `Exams successfully assigned to batch "${selectedBatch.name}".`);
      setAssignModalVisible(false);
      fetchData();
    } catch (e: any) {
      Alert.alert("Assignment Failed", e?.message || "Could not assign exams.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Text style={styles.backBtnText}>‹ Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>🎓 Student Enrollment Manager</Text>
        <Text style={styles.headerSubtitle}>
          Manage student batch cohorts and assign examination curriculums.
        </Text>
      </View>

      {loading && !refreshing ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={primaryColor} />
        </View>
      ) : (
        <FlatList
          data={batches}
          keyExtractor={(item, index) => item.id || String(index)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[primaryColor]} />
          }
          ListEmptyComponent={
            <AppEmptyState
              icon="👥"
              title="No Batches Found"
              subtitle="Student batches or course streams will appear here once configured."
            />
          }
          renderItem={({ item }) => (
            <View style={styles.batchCard}>
              <View style={styles.batchHeader}>
                <View>
                  <Text style={styles.batchName}>{item.name}</Text>
                  <Text style={styles.batchSubtext}>
                    {item.studentCount || item.students?.length || 0} enrolled candidates
                  </Text>
                </View>
                <Badge
                  label={`${(item.assignedExams || []).length} Exams`}
                  variant="primary"
                />
              </View>

              <TouchableOpacity
                style={[styles.assignButton, { backgroundColor: primaryColor }]}
                onPress={() => handleOpenAssignModal(item)}
              >
                <Text style={styles.assignButtonText}>⚙️ Assign / Map Exams</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      )}

      {/* Exam Assignment Modal */}
      <Modal
        visible={assignModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setAssignModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              Assign Exams: {selectedBatch?.name}
            </Text>
            <Text style={styles.modalSubtitle}>
              Select the assessments available to students in this batch:
            </Text>

            <FlatList
              data={exams}
              keyExtractor={(item) => item.id}
              style={styles.modalExamList}
              renderItem={({ item }) => {
                const selected = selectedExamIds.includes(item.id);
                return (
                  <TouchableOpacity
                    style={[styles.examSelectItem, selected && styles.examSelected]}
                    onPress={() => toggleExamSelection(item.id)}
                  >
                    <View style={styles.checkbox}>
                      {selected && <Text style={styles.checkmark}>✓</Text>}
                    </View>
                    <View style={styles.examItemDetails}>
                      <Text style={styles.examSelectTitle}>{item.testName}</Text>
                      <Text style={styles.examSelectMeta}>
                        ⏱️ {item.duration}m | ❓ {item.questions?.length || 0} questions
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelModalBtn}
                onPress={() => setAssignModalVisible(false)}
              >
                <Text style={styles.cancelModalBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveModalBtn, { backgroundColor: primaryColor }]}
                onPress={handleSaveAssignments}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveModalBtnText}>Save Assignments</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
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
  headerTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 13,
    color: "#64748b",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  listContent: {
    padding: 16,
  },
  batchCard: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  batchHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  batchName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#0f172a",
    marginBottom: 4,
  },
  batchSubtext: {
    fontSize: 13,
    color: "#64748b",
  },
  assignButton: {
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  assignButtonText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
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
    maxHeight: "85%",
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 13,
    color: "#64748b",
    marginBottom: 14,
  },
  modalExamList: {
    maxHeight: 340,
    marginVertical: 10,
  },
  examSelectItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 8,
  },
  examSelected: {
    borderColor: "#2563eb",
    backgroundColor: "#eff6ff",
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: "#94a3b8",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  checkmark: {
    color: "#2563eb",
    fontWeight: "800",
    fontSize: 14,
  },
  examItemDetails: {
    flex: 1,
  },
  examSelectTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0f172a",
  },
  examSelectMeta: {
    fontSize: 12,
    color: "#64748b",
    marginTop: 2,
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 12,
    marginTop: 16,
  },
  cancelModalBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
  },
  cancelModalBtnText: {
    color: "#475569",
    fontWeight: "600",
  },
  saveModalBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
  },
  saveModalBtnText: {
    color: "#ffffff",
    fontWeight: "700",
  },
});

export default AdminEnrollmentScreen;
