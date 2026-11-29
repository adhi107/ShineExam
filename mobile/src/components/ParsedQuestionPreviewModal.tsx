import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  TextInput,
  SafeAreaView,
} from "react-native";

export interface ParsedQuestion {
  id?: string;
  type: string;
  question: string;
  options: string[];
  correctAnswer: string | number;
  marks: number;
  negativeMarks?: number;
  section: string;
  context?: string;
  contextType?: string;
  explanation?: string;
  validationStatus?: "passed" | "failed" | "warning";
}

interface ParsedQuestionPreviewModalProps {
  visible: boolean;
  onClose: () => void;
  questions: ParsedQuestion[];
  sections: string[];
  filename?: string;
  stats?: any;
  onApplyQuestions: (questions: ParsedQuestion[], sections: string[]) => void;
}

export const ParsedQuestionPreviewModal: React.FC<ParsedQuestionPreviewModalProps> = ({
  visible,
  onClose,
  questions: initialQuestions,
  sections,
  filename,
  stats,
  onApplyQuestions,
}) => {
  const [questions, setQuestions] = useState<ParsedQuestion[]>(initialQuestions);
  const [activeTab, setActiveTab] = useState<"all" | "review">("all");
  const [expandedIndex, setExpandedIndex] = useState<number | null>(0);

  // Sync state if props change
  React.useEffect(() => {
    setQuestions(initialQuestions);
  }, [initialQuestions]);

  const handleUpdateQuestion = (index: number, updated: Partial<ParsedQuestion>) => {
    setQuestions((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], ...updated };
      return next;
    });
  };

  const handleDeleteQuestion = (index: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== index));
  };

  const handleApply = () => {
    onApplyQuestions(questions, sections);
    onClose();
  };

  const filteredQuestions =
    activeTab === "review"
      ? questions.filter((q) => q.validationStatus === "failed" || !q.correctAnswer)
      : questions;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <SafeAreaView style={styles.modalOverlay}>
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.kicker}>DOCUMENT PARSER</Text>
              <Text style={styles.title} numberOfLines={1}>
                {filename || "Extracted Questions Preview"}
              </Text>
              <Text style={styles.subtitle}>
                {questions.length} questions parsed across {sections.length || 1} section(s)
              </Text>
            </View>
            <TouchableOpacity style={styles.closeButton} onPress={onClose}>
              <Text style={styles.closeButtonText}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Stats Bar */}
          {stats && (
            <View style={styles.statsBar}>
              <View style={styles.statChip}>
                <Text style={styles.statVal}>{questions.length}</Text>
                <Text style={styles.statLbl}>Total</Text>
              </View>
              <View style={[styles.statChip, { borderColor: "#10b981" }]}>
                <Text style={[styles.statVal, { color: "#10b981" }]}>
                  {stats.validationPassed ?? questions.length}
                </Text>
                <Text style={styles.statLbl}>Validated</Text>
              </View>
              {(stats.tableQuestions > 0 || stats.dataInterpretation > 0) && (
                <View style={[styles.statChip, { borderColor: "#6366f1" }]}>
                  <Text style={[styles.statVal, { color: "#6366f1" }]}>
                    {stats.tableQuestions || stats.dataInterpretation}
                  </Text>
                  <Text style={styles.statLbl}>DI / Tables</Text>
                </View>
              )}
              {stats.passageBased > 0 && (
                <View style={[styles.statChip, { borderColor: "#f59e0b" }]}>
                  <Text style={[styles.statVal, { color: "#f59e0b" }]}>
                    {stats.passageBased}
                  </Text>
                  <Text style={styles.statLbl}>Passages</Text>
                </View>
              )}
            </View>
          )}

          {/* Filter Tabs */}
          <View style={styles.tabRow}>
            <TouchableOpacity
              style={[styles.tab, activeTab === "all" && styles.activeTab]}
              onPress={() => setActiveTab("all")}
            >
              <Text style={[styles.tabText, activeTab === "all" && styles.activeTabText]}>
                All Questions ({questions.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tab, activeTab === "review" && styles.activeTab]}
              onPress={() => setActiveTab("review")}
            >
              <Text style={[styles.tabText, activeTab === "review" && styles.activeTabText]}>
                Needs Review ({questions.filter((q) => q.validationStatus === "failed" || !q.correctAnswer).length})
              </Text>
            </TouchableOpacity>
          </View>

          {/* Question List */}
          <ScrollView style={styles.scrollList} contentContainerStyle={styles.scrollContent}>
            {filteredQuestions.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Text style={styles.emptyText}>No questions found in this view.</Text>
              </View>
            ) : (
              filteredQuestions.map((q, idx) => {
                const isExpanded = expandedIndex === idx;
                return (
                  <View key={idx} style={styles.questionCard}>
                    <TouchableOpacity
                      style={styles.cardHeader}
                      onPress={() => setExpandedIndex(isExpanded ? null : idx)}
                    >
                      <View style={styles.cardHeaderLeft}>
                        <View style={styles.qNumBadge}>
                          <Text style={styles.qNumText}>Q{idx + 1}</Text>
                        </View>
                        <View style={{ flex: 1, marginLeft: 10 }}>
                          <Text style={styles.qSummary} numberOfLines={2}>
                            {q.question || "Untitled Question"}
                          </Text>
                          <View style={styles.qMetaRow}>
                            <Text style={styles.qMetaText}>Section: {q.section || "General"}</Text>
                            <Text style={styles.qMetaDot}>•</Text>
                            <Text style={styles.qMetaText}>Marks: +{q.marks || 1}</Text>
                            {q.negativeMarks !== undefined && (
                              <>
                                <Text style={styles.qMetaDot}>•</Text>
                                <Text style={styles.qMetaText}>Neg: -{q.negativeMarks}</Text>
                              </>
                            )}
                          </View>
                        </View>
                      </View>
                      <Text style={styles.expandIcon}>{isExpanded ? "▲" : "▼"}</Text>
                    </TouchableOpacity>

                    {isExpanded && (
                      <View style={styles.cardBody}>
                        {/* Context block if passage/table */}
                        {Boolean(q.context) && (
                          <View style={styles.contextBox}>
                            <Text style={styles.contextLabel}>
                              {q.contextType === "table" ? "TABLE / DATA SET" : "READING PASSAGE"}
                            </Text>
                            <Text style={styles.contextBody}>{q.context}</Text>
                          </View>
                        )}

                        {/* Editable Question Text */}
                        <Text style={styles.fieldLabel}>Question Statement</Text>
                        <TextInput
                          style={styles.textInput}
                          multiline
                          value={q.question}
                          onChangeText={(val) => handleUpdateQuestion(idx, { question: val })}
                        />

                        {/* Options */}
                        <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Options & Correct Answer</Text>
                        {(q.options || []).map((opt, optIdx) => {
                          const optLabel = String.fromCharCode(65 + optIdx);
                          const isCorrect = String(q.correctAnswer).toLowerCase() === optLabel.toLowerCase() || String(q.correctAnswer) === String(optIdx);
                          return (
                            <View key={optIdx} style={styles.optionRow}>
                              <TouchableOpacity
                                style={[styles.correctIndicator, isCorrect && styles.correctIndicatorActive]}
                                onPress={() => handleUpdateQuestion(idx, { correctAnswer: optLabel })}
                              >
                                <Text
                                  style={[
                                    styles.correctIndicatorText,
                                    isCorrect && styles.correctIndicatorTextActive,
                                  ]}
                                >
                                  {optLabel}
                                </Text>
                              </TouchableOpacity>
                              <TextInput
                                style={[styles.optionInput, isCorrect && styles.optionInputCorrect]}
                                value={opt}
                                onChangeText={(newOpt) => {
                                  const nextOptions = [...q.options];
                                  nextOptions[optIdx] = newOpt;
                                  handleUpdateQuestion(idx, { options: nextOptions });
                                }}
                              />
                            </View>
                          );
                        })}

                        {/* Controls */}
                        <View style={styles.cardFooter}>
                          <TouchableOpacity
                            style={styles.deleteBtn}
                            onPress={() => handleDeleteQuestion(idx)}
                          >
                            <Text style={styles.deleteBtnText}>Delete</Text>
                          </TouchableOpacity>
                          <Text style={styles.correctAnswerSummary}>
                            Answer: <Text style={{ color: "#10b981", fontWeight: "800" }}>{String(q.correctAnswer || "Not set").toUpperCase()}</Text>
                          </Text>
                        </View>
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>

          {/* Footer Actions */}
          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.applyBtn, questions.length === 0 && styles.disabledBtn]}
              disabled={questions.length === 0}
              onPress={handleApply}
            >
              <Text style={styles.applyBtnText}>
                Insert {questions.length} Questions Into Test →
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(11, 15, 25, 0.9)",
  },
  container: {
    flex: 1,
    backgroundColor: "#0b0f19",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#1e293b",
    backgroundColor: "#0f172a",
  },
  headerLeft: {
    flex: 1,
    marginRight: 10,
  },
  kicker: {
    fontSize: 10,
    fontWeight: "800",
    color: "#38bdf8",
    letterSpacing: 1,
    marginBottom: 2,
  },
  title: {
    fontSize: 16,
    fontWeight: "800",
    color: "#f8fafc",
  },
  subtitle: {
    fontSize: 11,
    color: "#94a3b8",
    marginTop: 2,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#1e293b",
    alignItems: "center",
    justifyContent: "center",
  },
  closeButtonText: {
    fontSize: 14,
    color: "#94a3b8",
    fontWeight: "700",
  },
  statsBar: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "#0f172a",
    borderBottomWidth: 1,
    borderBottomColor: "#1e293b",
    gap: 8,
  },
  statChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#334155",
    backgroundColor: "#1e293b",
    gap: 6,
  },
  statVal: {
    fontSize: 13,
    fontWeight: "800",
    color: "#f8fafc",
  },
  statLbl: {
    fontSize: 11,
    color: "#94a3b8",
    fontWeight: "600",
  },
  tabRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
    backgroundColor: "#0f172a",
    borderBottomWidth: 1,
    borderBottomColor: "#1e293b",
  },
  tab: {
    paddingVertical: 10,
    marginRight: 16,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  activeTab: {
    borderBottomColor: "#2563eb",
  },
  tabText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748b",
  },
  activeTabText: {
    color: "#38bdf8",
  },
  scrollList: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 12,
  },
  emptyWrap: {
    padding: 32,
    alignItems: "center",
  },
  emptyText: {
    color: "#64748b",
    fontSize: 13,
  },
  questionCard: {
    backgroundColor: "#1e293b",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#334155",
    overflow: "hidden",
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
  },
  cardHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
  },
  qNumBadge: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "#2563eb",
    alignItems: "center",
    justifyContent: "center",
  },
  qNumText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#ffffff",
  },
  qSummary: {
    fontSize: 13,
    fontWeight: "700",
    color: "#f1f5f9",
    lineHeight: 18,
  },
  qMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
  },
  qMetaText: {
    fontSize: 10,
    color: "#94a3b8",
    fontWeight: "600",
  },
  qMetaDot: {
    fontSize: 10,
    color: "#475569",
    marginHorizontal: 4,
  },
  expandIcon: {
    fontSize: 12,
    color: "#94a3b8",
    marginLeft: 8,
  },
  cardBody: {
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: "#334155",
    backgroundColor: "#0f172a",
  },
  contextBox: {
    backgroundColor: "#182234",
    padding: 10,
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: "#38bdf8",
    marginBottom: 10,
  },
  contextLabel: {
    fontSize: 9,
    fontWeight: "800",
    color: "#38bdf8",
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  contextBody: {
    fontSize: 11,
    color: "#cbd5e1",
    lineHeight: 16,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#94a3b8",
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: "#1e293b",
    borderWidth: 1,
    borderColor: "#334155",
    borderRadius: 8,
    padding: 10,
    color: "#f8fafc",
    fontSize: 13,
    lineHeight: 18,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  correctIndicator: {
    width: 30,
    height: 36,
    borderRadius: 6,
    backgroundColor: "#1e293b",
    borderWidth: 1,
    borderColor: "#475569",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
  },
  correctIndicatorActive: {
    backgroundColor: "#10b981",
    borderColor: "#10b981",
  },
  correctIndicatorText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#94a3b8",
  },
  correctIndicatorTextActive: {
    color: "#ffffff",
  },
  optionInput: {
    flex: 1,
    backgroundColor: "#1e293b",
    borderWidth: 1,
    borderColor: "#334155",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: "#f8fafc",
    fontSize: 12,
  },
  optionInputCorrect: {
    borderColor: "rgba(16, 185, 129, 0.4)",
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#1e293b",
  },
  deleteBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: "rgba(239, 68, 68, 0.15)",
  },
  deleteBtnText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#ef4444",
  },
  correctAnswerSummary: {
    fontSize: 11,
    color: "#94a3b8",
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: "#1e293b",
    backgroundColor: "#0f172a",
    gap: 12,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: "#1e293b",
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#94a3b8",
  },
  applyBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: "#2563eb",
    alignItems: "center",
    justifyContent: "center",
  },
  applyBtnText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#ffffff",
  },
  disabledBtn: {
    opacity: 0.5,
  },
});
