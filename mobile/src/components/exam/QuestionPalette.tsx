import React from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Modal,
  SafeAreaView,
} from "react-native";
import { Question } from "../../types/exam";

interface QuestionPaletteProps {
  visible: boolean;
  onClose: () => void;
  questions: Question[];
  currentIndex: number;
  answers: Array<{ questionId: string; answer: string | string[]; marked: boolean }>;
  visitedIndices: Set<number>;
  currentSection?: string;
  activeSection?: string;
  sections?: string[];
  onSelectSection: (section: string) => void;
  onSelectQuestion: (index: number) => void;
  onSubmitPress?: () => void;
  onSubmitExam?: () => void;
}

export const QuestionPalette: React.FC<QuestionPaletteProps> = ({
  visible,
  onClose,
  questions,
  currentIndex,
  answers,
  visitedIndices,
  currentSection,
  activeSection,
  sections: propSections,
  onSelectSection,
  onSelectQuestion,
  onSubmitPress,
  onSubmitExam,
}) => {
  if (!visible) return null;

  const currentSec = activeSection || currentSection || "General";
  const handleSubmit = onSubmitExam || onSubmitPress || (() => {});

  // Extract unique sections
  const sections = propSections || Array.from(new Set(questions.map((q) => q.section || "General")));

  // Calculate status counts
  let answeredCount = 0;
  let markedCount = 0;
  let notAnsweredCount = 0;
  let notVisitedCount = 0;

  questions.forEach((q, idx) => {
    const ans = answers.find((a) => a.questionId === q.id);
    const hasAnswer = ans && (Array.isArray(ans.answer) ? ans.answer.length > 0 : Boolean(ans.answer));
    const isMarked = ans?.marked ?? false;
    const isVisited = visitedIndices.has(idx);

    if (hasAnswer) {
      answeredCount++;
    } else if (isMarked) {
      markedCount++;
    } else if (isVisited) {
      notAnsweredCount++;
    } else {
      notVisitedCount++;
    }
  });

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeBtnText}>← Back to Question</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Question Palette</Text>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
          {/* Summary Status Badges */}
          <View style={styles.summaryGrid}>
            <View style={[styles.summaryCard, { backgroundColor: "#dcfce7" }]}>
              <Text style={[styles.summaryNum, { color: "#16a34a" }]}>{answeredCount}</Text>
              <Text style={styles.summaryLabel}>Answered</Text>
            </View>

            <View style={[styles.summaryCard, { backgroundColor: "#fee2e2" }]}>
              <Text style={[styles.summaryNum, { color: "#dc2626" }]}>{notAnsweredCount}</Text>
              <Text style={styles.summaryLabel}>Not Answered</Text>
            </View>

            <View style={[styles.summaryCard, { backgroundColor: "#f3e8ff" }]}>
              <Text style={[styles.summaryNum, { color: "#9333ea" }]}>{markedCount}</Text>
              <Text style={styles.summaryLabel}>Marked</Text>
            </View>

            <View style={[styles.summaryCard, { backgroundColor: "#f1f5f9" }]}>
              <Text style={[styles.summaryNum, { color: "#64748b" }]}>{notVisitedCount}</Text>
              <Text style={styles.summaryLabel}>Not Visited</Text>
            </View>
          </View>

          {/* Section Switcher Tabs */}
          {sections.length > 1 && (
            <View style={styles.sectionTabsWrap}>
              <Text style={styles.sectionHeading}>SECTIONS</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sectionTabsScroll}>
                {sections.map((sec) => (
                  <TouchableOpacity
                    key={sec}
                    style={[styles.sectionTab, currentSection === sec && styles.sectionTabActive]}
                    onPress={() => onSelectSection(sec)}
                  >
                    <Text
                      style={[
                        styles.sectionTabText,
                        currentSec === sec && styles.sectionTabTextActive,
                      ]}
                    >
                      {sec}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Question Numbers Grid */}
          <Text style={styles.sectionHeading}>SELECT QUESTION</Text>
          <View style={styles.paletteGrid}>
            {questions.map((q, idx) => {
              if (sections.length > 1 && q.section !== currentSec) {
                return null;
              }

              const ans = answers.find((a) => a.questionId === q.id);
              const hasAnswer = ans && (Array.isArray(ans.answer) ? ans.answer.length > 0 : Boolean(ans.answer));
              const isMarked = ans?.marked ?? false;
              const isVisited = visitedIndices.has(idx);
              const isCurrent = idx === currentIndex;

              let bgColor = "#f1f5f9";
              let textColor = "#475569";
              let borderColor = "#cbd5e1";

              if (hasAnswer) {
                bgColor = "#dcfce7";
                textColor = "#16a34a";
                borderColor = "#86efac";
              } else if (isMarked) {
                bgColor = "#f3e8ff";
                textColor = "#9333ea";
                borderColor = "#d8b4fe";
              } else if (isVisited) {
                bgColor = "#fee2e2";
                textColor = "#dc2626";
                borderColor = "#fca5a5";
              }

              return (
                <TouchableOpacity
                  key={q.id}
                  style={[
                    styles.gridBtn,
                    { backgroundColor: bgColor, borderColor },
                    isCurrent && styles.gridBtnCurrent,
                  ]}
                  onPress={() => {
                    onSelectQuestion(idx);
                    onClose();
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.gridBtnText, { color: textColor }]}>{idx + 1}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>

        {/* Submit Assessment Button in Footer */}
        <View style={styles.footer}>
          <TouchableOpacity style={styles.submitExamBtn} onPress={handleSubmit} activeOpacity={0.85}>
            <Text style={styles.submitExamBtnText}>Submit Assessment</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  header: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  closeBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
  },
  closeBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#334155",
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0f172a",
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 24,
  },
  summaryGrid: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 20,
  },
  summaryCard: {
    flex: 1,
    borderRadius: 10,
    padding: 10,
    alignItems: "center",
  },
  summaryNum: {
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 2,
  },
  summaryLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "#475569",
  },
  sectionTabsWrap: {
    marginBottom: 16,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: "800",
    color: "#94a3b8",
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  sectionTabsScroll: {
    flexDirection: "row",
  },
  sectionTab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
    marginRight: 8,
  },
  sectionTabActive: {
    backgroundColor: "#2563eb",
  },
  sectionTabText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#475569",
  },
  sectionTabTextActive: {
    color: "#ffffff",
  },
  paletteGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 24,
  },
  gridBtn: {
    width: 44,
    height: 44,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  gridBtnCurrent: {
    borderWidth: 2.5,
    borderColor: "#0f172a",
  },
  gridBtnText: {
    fontSize: 14,
    fontWeight: "800",
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
  },
  submitExamBtn: {
    backgroundColor: "#16a34a",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  submitExamBtnText: {
    fontSize: 15,
    fontWeight: "800",
    color: "#ffffff",
  },
});

export default QuestionPalette;
