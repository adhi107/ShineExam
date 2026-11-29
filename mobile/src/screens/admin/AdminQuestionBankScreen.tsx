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
import { extendedApi, QuestionBankItem } from "../../api/extendedApi";
import { useTenant } from "../../context/TenantContext";
import Badge from "../../components/Badge";
import AppEmptyState from "../../components/AppEmptyState";

interface Props {
  onBack: () => void;
}

export const AdminQuestionBankScreen: React.FC<Props> = ({ onBack }) => {
  const { theme } = useTenant();
  const primaryColor = theme?.primaryColor || "#2563eb";

  const [questions, setQuestions] = useState<QuestionBankItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterDifficulty, setFilterDifficulty] = useState<string>("all");

  // Create Question Modal
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formQuestion, setFormQuestion] = useState("");
  const [formCategory, setFormCategory] = useState("General");
  const [formDifficulty, setFormDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [formType, setFormType] = useState<"mcq" | "msq" | "numeric">("mcq");
  const [formOptions, setFormOptions] = useState<string[]>(["", "", "", ""]);
  const [formCorrectAnswer, setFormCorrectAnswer] = useState("0");
  const [formMarks, setFormMarks] = useState("1");
  const [formExplanation, setFormExplanation] = useState("");

  const fetchQuestions = async () => {
    try {
      const res = await extendedApi.getQuestionBank({
        difficulty: filterDifficulty === "all" ? undefined : filterDifficulty,
        search: searchQuery || undefined,
      });
      setQuestions(res.questions || []);
    } catch {
      // Fallback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchQuestions();
  }, [filterDifficulty]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchQuestions();
  };

  const handleCreateQuestion = async () => {
    if (!formQuestion.trim()) {
      Alert.alert("Validation Error", "Question statement is required.");
      return;
    }
    const cleanOptions = formOptions.filter((opt) => opt.trim().length > 0);
    if (cleanOptions.length < 2 && formType !== "numeric") {
      Alert.alert("Validation Error", "At least two valid options are required.");
      return;
    }

    setSaving(true);
    try {
      await extendedApi.addQuestionToBank({
        question: formQuestion,
        category: formCategory,
        difficulty: formDifficulty,
        type: formType,
        options: cleanOptions,
        correctAnswer: formCorrectAnswer,
        marks: parseFloat(formMarks) || 1,
        explanation: formExplanation,
      });
      Alert.alert("Success", "Question successfully added to repository.");
      setCreateModalVisible(false);
      // Reset form
      setFormQuestion("");
      setFormOptions(["", "", "", ""]);
      setFormExplanation("");
      fetchQuestions();
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not save question.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteQuestion = (id: string) => {
    Alert.alert("Delete Question", "Are you sure you want to delete this question?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await extendedApi.deleteQuestionFromBank(id);
            fetchQuestions();
          } catch (e: any) {
            Alert.alert("Error", e?.message || "Failed to delete question.");
          }
        },
      },
    ]);
  };

  const filteredQuestions = questions.filter((q) =>
    searchQuery
      ? q.question?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        q.category?.toLowerCase().includes(searchQuery.toLowerCase())
      : true
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Text style={styles.backBtnText}>‹ Back</Text>
        </TouchableOpacity>
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.headerTitle}>📚 Central Question Bank</Text>
            <Text style={styles.headerSubtitle}>
              Curate, categorize, and organize questions across taxonomy topics.
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.addBtn, { backgroundColor: primaryColor }]}
            onPress={() => setCreateModalVisible(true)}
          >
            <Text style={styles.addBtnText}>+ Add</Text>
          </TouchableOpacity>
        </View>

        {/* Search Bar */}
        <TextInput
          style={styles.searchInput}
          placeholder="Search question text or category..."
          placeholderTextColor="#94a3b8"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />

        {/* Difficulty Filter Chips */}
        <View style={styles.chipRow}>
          {["all", "easy", "medium", "hard"].map((diff) => (
            <TouchableOpacity
              key={diff}
              style={[styles.chip, filterDifficulty === diff && [styles.activeChip, { borderColor: primaryColor }]]}
              onPress={() => setFilterDifficulty(diff)}
            >
              <Text
                style={[
                  styles.chipText,
                  filterDifficulty === diff && { color: primaryColor, fontWeight: "700" },
                ]}
              >
                {diff.toUpperCase()}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {loading && !refreshing ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={primaryColor} />
        </View>
      ) : (
        <FlatList
          data={filteredQuestions}
          keyExtractor={(item, idx) => item.id || String(idx)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[primaryColor]} />
          }
          ListEmptyComponent={
            <AppEmptyState
              icon="❓"
              title="No Questions in Bank"
              subtitle="Click '+ Add' to create and save questions into your centralized question repository."
            />
          }
          renderItem={({ item, index }) => (
            <View style={styles.qCard}>
              <View style={styles.qCardHeader}>
                <View style={styles.badgeRow}>
                  <Badge label={item.category || "General"} variant="primary" />
                  <Badge
                    label={(item.difficulty || "medium").toUpperCase()}
                    variant={
                      item.difficulty === "hard"
                        ? "danger"
                        : item.difficulty === "easy"
                        ? "success"
                        : "warning"
                    }
                  />
                  <Badge label={`${item.marks || 1} M`} variant="info" />
                </View>
                <TouchableOpacity onPress={() => handleDeleteQuestion(item.id)}>
                  <Text style={styles.deleteIcon}>🗑️</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.qText}>
                {index + 1}. {item.question}
              </Text>

              {item.options && (
                <View style={styles.optionsArea}>
                  {item.options.map((opt, oIdx) => (
                    <Text key={oIdx} style={styles.optItem}>
                      {String.fromCharCode(65 + oIdx)}. {opt}
                    </Text>
                  ))}
                </View>
              )}

              {item.explanation && (
                <Text style={styles.explanationText}>💡 {item.explanation}</Text>
              )}
            </View>
          )}
        />
      )}

      {/* Create Question Modal */}
      <Modal
        visible={createModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setCreateModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <ScrollView contentContainerStyle={styles.modalContent}>
            <Text style={styles.modalTitle}>Add Question to Repository</Text>

            <Text style={styles.inputLabel}>Question Text *</Text>
            <TextInput
              style={[styles.modalInput, styles.multilineInput]}
              placeholder="Enter question statement..."
              multiline
              numberOfLines={3}
              value={formQuestion}
              onChangeText={setFormQuestion}
            />

            <View style={styles.rowInputs}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.inputLabel}>Category</Text>
                <TextInput
                  style={styles.modalInput}
                  value={formCategory}
                  onChangeText={setFormCategory}
                />
              </View>
              <View style={{ flex: 1, marginLeft: 8 }}>
                <Text style={styles.inputLabel}>Marks</Text>
                <TextInput
                  style={styles.modalInput}
                  keyboardType="numeric"
                  value={formMarks}
                  onChangeText={setFormMarks}
                />
              </View>
            </View>

            <Text style={styles.inputLabel}>Options (4 choices)</Text>
            {formOptions.map((opt, i) => (
              <TextInput
                key={i}
                style={[styles.modalInput, { marginBottom: 8 }]}
                placeholder={`Option ${String.fromCharCode(65 + i)}`}
                value={opt}
                onChangeText={(text) => {
                  const copy = [...formOptions];
                  copy[i] = text;
                  setFormOptions(copy);
                }}
              />
            ))}

            <Text style={styles.inputLabel}>Correct Answer (Index or Text)</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="e.g. 0 for Option A or exact text"
              value={formCorrectAnswer}
              onChangeText={setFormCorrectAnswer}
            />

            <Text style={styles.inputLabel}>Explanation / Solution</Text>
            <TextInput
              style={[styles.modalInput, styles.multilineInput]}
              placeholder="Optional explanation..."
              multiline
              numberOfLines={2}
              value={formExplanation}
              onChangeText={setFormExplanation}
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setCreateModalVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: primaryColor }]}
                onPress={handleCreateQuestion}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>Save Question</Text>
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
    marginBottom: 10,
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
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  addBtnText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 13,
  },
  searchInput: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: "#0f172a",
    marginBottom: 10,
  },
  chipRow: {
    flexDirection: "row",
    gap: 8,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#ffffff",
  },
  activeChip: {
    backgroundColor: "#eff6ff",
    borderWidth: 1.5,
  },
  chipText: {
    fontSize: 11,
    color: "#64748b",
    fontWeight: "600",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  listContent: {
    padding: 16,
  },
  qCard: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  qCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  badgeRow: {
    flexDirection: "row",
    gap: 6,
  },
  deleteIcon: {
    fontSize: 16,
  },
  qText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0f172a",
    marginBottom: 8,
    lineHeight: 20,
  },
  optionsArea: {
    marginVertical: 6,
    gap: 4,
  },
  optItem: {
    fontSize: 13,
    color: "#475569",
  },
  explanationText: {
    fontSize: 12,
    color: "#64748b",
    marginTop: 6,
    fontStyle: "italic",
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
    height: 70,
    textAlignVertical: "top",
  },
  rowInputs: {
    flexDirection: "row",
  },
  modalButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 12,
    marginTop: 20,
    marginBottom: 10,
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

export default AdminQuestionBankScreen;
