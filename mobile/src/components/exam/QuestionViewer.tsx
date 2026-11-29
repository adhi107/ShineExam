import React from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  TextInput,
} from "react-native";
import { Question } from "../../types/exam";
import Badge from "../Badge";
import { useTenant } from "../../context/TenantContext";

interface QuestionViewerProps {
  question: Question;
  questionNumber: number;
  totalQuestions: number;
  selectedAnswer: string | string[];
  isMarked: boolean;
  fontSize?: "normal" | "large";
  onAnswerChange: (answer: string | string[]) => void;
  onToggleMarkForReview: () => void;
  onClearResponse: () => void;
}

const optionLabels = ["A", "B", "C", "D", "E", "F"];

export const QuestionViewer: React.FC<QuestionViewerProps> = ({
  question,
  questionNumber,
  totalQuestions,
  selectedAnswer,
  isMarked,
  fontSize = "normal",
  onAnswerChange,
  onToggleMarkForReview,
  onClearResponse,
}) => {
  const { theme } = useTenant();
  const primaryColor = theme?.colors?.primary || theme?.primaryColor || "#2563eb";
  const isLargeFont = fontSize === "large";

  const isMultiple =
    question.type === "msq" ||
    question.type === "multiple" ||
    Array.isArray(question.correctAnswer);

  const handleOptionPress = (optionValue: string, index: number) => {
    if (isMultiple) {
      const currentList = Array.isArray(selectedAnswer) ? [...selectedAnswer] : [];
      const key = String(index);
      const exists = currentList.includes(optionValue) || currentList.includes(key);

      let updated: string[];
      if (exists) {
        updated = currentList.filter((a) => a !== optionValue && a !== key);
      } else {
        updated = [...currentList, optionValue];
      }
      onAnswerChange(updated);
    } else {
      // Store literal option value to match backend scoring correctly
      onAnswerChange(optionValue);
    }
  };

  const isOptionSelected = (optionValue: string, index: number): boolean => {
    const key = String(index);
    const letter = optionLabels[index] || "";

    if (Array.isArray(selectedAnswer)) {
      return (
        selectedAnswer.includes(optionValue) ||
        selectedAnswer.includes(key) ||
        (Boolean(letter) && selectedAnswer.includes(letter))
      );
    }

    return (
      selectedAnswer === optionValue ||
      selectedAnswer === key ||
      (Boolean(letter) && selectedAnswer === letter)
    );
  };

  // Helper to render context and table markdown if present
  const renderContext = (contextText: string) => {
    if (!contextText) return null;
    const lines = contextText.split("\n");
    const isTable = lines.some((l) => l.includes("|"));

    if (isTable) {
      const tableRows = lines
        .filter((l) => l.trim().startsWith("|") || l.includes("|"))
        .map((l) =>
          l
            .split("|")
            .map((c) => c.trim())
            .filter((c, idx, arr) => !(idx === 0 && c === "") && !(idx === arr.length - 1 && c === ""))
        )
        .filter((r) => r.length > 0 && !r[0].match(/^-+$/));

      const otherLines = lines.filter((l) => !l.includes("|")).join("\n").trim();

      return (
        <View>
          {otherLines ? (
            <Text style={[styles.contextText, isLargeFont && { fontSize: 16, lineHeight: 24 }]}>
              {otherLines}
            </Text>
          ) : null}
          {tableRows.length > 0 && (
            <View style={styles.tableWrapper}>
              {tableRows.map((row, rIdx) => (
                <View
                  key={rIdx}
                  style={[
                    styles.tableRow,
                    rIdx === 0 ? styles.tableHeaderRow : rIdx % 2 === 1 ? styles.tableOddRow : null,
                  ]}
                >
                  {row.map((cell, cIdx) => (
                    <Text
                      key={cIdx}
                      style={[
                        styles.tableCell,
                        rIdx === 0 && styles.tableHeaderCell,
                      ]}
                    >
                      {cell}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          )}
        </View>
      );
    }

    return (
      <Text style={[styles.contextText, isLargeFont && { fontSize: 16, lineHeight: 24 }]}>
        {contextText}
      </Text>
    );
  };

  return (
    <View style={styles.container}>
      {/* Top Question Header & Status */}
      <View style={styles.headerRow}>
        <View style={styles.questionIndexBadge}>
          <Text style={styles.questionIndexText}>Q{questionNumber}</Text>
        </View>
        <Text style={styles.questionCounterText}>
          Question {questionNumber} of {totalQuestions}
        </Text>
        <View style={styles.headerRight}>
          <Badge
            label={
              question.type === "ordering"
                ? "Sequence"
                : question.type === "text"
                ? "Descriptive"
                : isMultiple
                ? "MSQ (Multi)"
                : "MCQ"
            }
            variant="primary"
            size="sm"
          />
          <View style={styles.marksBadge}>
            <Text style={styles.marksPositive}>+{question.marks || 1}</Text>
            <Text style={styles.marksDivider}>|</Text>
            <Text style={styles.marksNegative}>
              {question.negativeMarks ? `-${question.negativeMarks}` : "0"}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.scrollArea}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Context / Shared Passage / Table if present */}
        {question.context ? (
          <View style={styles.contextBox}>
            <View style={styles.contextHeader}>
              <Text style={styles.contextHeaderText}>
                📖 {question.contextType ? question.contextType.toUpperCase() : "DIRECTIONS / PASSAGE"}
              </Text>
            </View>
            {renderContext(question.context)}
          </View>
        ) : null}

        {/* Visual Asset / Image Reference if present */}
        {question.imageReference ? (
          <View style={styles.imageContainer}>
            <Image
              source={{ uri: question.imageReference }}
              style={styles.questionImage}
              resizeMode="contain"
            />
          </View>
        ) : null}

        {/* Question Text */}
        <View style={styles.questionTextBox}>
          <Text
            style={[
              styles.questionText,
              isLargeFont && { fontSize: 18, lineHeight: 26 },
            ]}
          >
            {question.question}
          </Text>
        </View>

        {isMultiple && question.options && question.options.length > 0 && question.type !== "ordering" && (
          <Text style={styles.multiHintText}>ⓘ Select one or more correct options</Text>
        )}

        {/* Standard Options List (MCQ / MSQ) */}
        {question.options && question.options.length > 0 && question.type !== "ordering" && (
          <View style={styles.optionsContainer}>
            {question.options.map((option, idx) => {
              const selected = isOptionSelected(option, idx);
              return (
                <TouchableOpacity
                  key={idx}
                  activeOpacity={0.8}
                  style={[
                    styles.optionCard,
                    selected && {
                      borderColor: primaryColor,
                      backgroundColor: "#eff6ff",
                      borderWidth: 2,
                    },
                  ]}
                  onPress={() => handleOptionPress(option, idx)}
                >
                  <View
                    style={[
                      styles.optionLetterBadge,
                      selected && {
                        backgroundColor: primaryColor,
                        borderColor: primaryColor,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.optionLetterText,
                        selected && { color: "#ffffff", fontWeight: "800" },
                      ]}
                    >
                      {optionLabels[idx] || String(idx + 1)}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.optionText,
                      selected && { color: "#1e3a8a", fontWeight: "700" },
                      isLargeFont && { fontSize: 16, lineHeight: 22 },
                    ]}
                  >
                    {option}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Descriptive Text Answer Input */}
        {question.type === "text" && (!question.options || question.options.length === 0) && (
          <View style={styles.textAnswerBox}>
            <Text style={styles.textAnswerLabel}>Descriptive Response:</Text>
            <TextInput
              style={styles.textAnswerInput}
              placeholder="Type your answer here..."
              placeholderTextColor="#94a3b8"
              multiline
              numberOfLines={6}
              textAlignVertical="top"
              value={typeof selectedAnswer === "string" ? selectedAnswer : ""}
              onChangeText={(txt) => onAnswerChange(txt)}
            />
          </View>
        )}

        {/* Ordering Question Type */}
        {question.type === "ordering" && (
          <View style={styles.orderingContainer}>
            <Text style={styles.orderingHintText}>
              ↕ Use the arrows to arrange the items in the correct order:
            </Text>
            {(Array.isArray(selectedAnswer) && selectedAnswer.length > 0
              ? (selectedAnswer as string[])
              : question.options || []
            ).map((item, idx, arr) => (
              <View key={idx} style={styles.orderingCard}>
                <View style={styles.orderingIndexBadge}>
                  <Text style={styles.orderingIndexText}>{idx + 1}</Text>
                </View>
                <Text style={styles.orderingText}>{item}</Text>
                <View style={styles.orderingArrows}>
                  <TouchableOpacity
                    disabled={idx === 0}
                    style={[styles.arrowBtn, idx === 0 && styles.arrowBtnDisabled]}
                    onPress={() => {
                      const copy = [...arr];
                      const temp = copy[idx];
                      copy[idx] = copy[idx - 1];
                      copy[idx - 1] = temp;
                      onAnswerChange(copy);
                    }}
                  >
                    <Text style={styles.arrowText}>▲</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={idx === arr.length - 1}
                    style={[styles.arrowBtn, idx === arr.length - 1 && styles.arrowBtnDisabled]}
                    onPress={() => {
                      const copy = [...arr];
                      const temp = copy[idx];
                      copy[idx] = copy[idx + 1];
                      copy[idx + 1] = temp;
                      onAnswerChange(copy);
                    }}
                  >
                    <Text style={styles.arrowText}>▼</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Sub-action Bar (Clear / Mark for Review) */}
      <View style={styles.subActionBar}>
        <TouchableOpacity
          activeOpacity={0.7}
          style={[styles.subActionBtn, isMarked && styles.subActionBtnActive]}
          onPress={onToggleMarkForReview}
        >
          <Text
            style={[
              styles.subActionText,
              isMarked && { color: "#9333ea", fontWeight: "800" },
            ]}
          >
            {isMarked ? "✓ Marked for Review" : "🚩 Mark for Review"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.7}
          style={styles.subActionBtn}
          onPress={onClearResponse}
        >
          <Text style={styles.clearText}>Clear Response</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    backgroundColor: "#fafafa",
  },
  questionIndexBadge: {
    backgroundColor: "#0f172a",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 8,
  },
  questionIndexText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "800",
  },
  questionCounterText: {
    fontSize: 13,
    color: "#64748b",
    fontWeight: "600",
    flex: 1,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  marksBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    gap: 3,
  },
  marksPositive: {
    fontSize: 11,
    fontWeight: "800",
    color: "#16a34a",
  },
  marksDivider: {
    fontSize: 10,
    color: "#cbd5e1",
  },
  marksNegative: {
    fontSize: 11,
    fontWeight: "700",
    color: "#dc2626",
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 24,
  },
  contextBox: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    padding: 14,
    marginBottom: 16,
  },
  contextHeader: {
    marginBottom: 8,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  contextHeaderText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#0284c7",
    letterSpacing: 0.8,
  },
  contextText: {
    fontSize: 14,
    lineHeight: 20,
    color: "#334155",
  },
  tableWrapper: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 6,
    overflow: "hidden",
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  tableHeaderRow: {
    backgroundColor: "#e2e8f0",
  },
  tableOddRow: {
    backgroundColor: "#f8fafc",
  },
  tableCell: {
    flex: 1,
    fontSize: 12,
    color: "#334155",
  },
  tableHeaderCell: {
    fontWeight: "800",
    color: "#0f172a",
  },
  imageContainer: {
    alignItems: "center",
    marginBottom: 16,
  },
  questionImage: {
    width: "100%",
    height: 180,
    borderRadius: 8,
  },
  questionTextBox: {
    marginBottom: 16,
  },
  questionText: {
    fontSize: 16,
    lineHeight: 23,
    color: "#0f172a",
    fontWeight: "600",
  },
  multiHintText: {
    fontSize: 12,
    color: "#2563eb",
    fontWeight: "700",
    marginBottom: 10,
  },
  optionsContainer: {
    gap: 10,
  },
  optionCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  optionLetterBadge: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  optionLetterText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#475569",
  },
  optionText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: "#334155",
  },
  textAnswerBox: {
    marginTop: 8,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 12,
  },
  textAnswerLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: "#334155",
    marginBottom: 8,
  },
  textAnswerInput: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    color: "#0f172a",
    minHeight: 120,
  },
  orderingContainer: {
    gap: 8,
    marginTop: 6,
  },
  orderingHintText: {
    fontSize: 12,
    color: "#64748b",
    marginBottom: 8,
  },
  orderingCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    padding: 10,
  },
  orderingIndexBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  orderingIndexText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#2563eb",
  },
  orderingText: {
    flex: 1,
    fontSize: 13,
    color: "#1e293b",
  },
  orderingArrows: {
    flexDirection: "row",
    gap: 6,
  },
  arrowBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  arrowBtnDisabled: {
    opacity: 0.3,
  },
  arrowText: {
    fontSize: 12,
    color: "#334155",
    fontWeight: "800",
  },
  subActionBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    backgroundColor: "#ffffff",
  },
  subActionBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: "#f8fafc",
  },
  subActionBtnActive: {
    backgroundColor: "#faf5ff",
    borderWidth: 1,
    borderColor: "#d8b4fe",
  },
  subActionText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748b",
  },
  clearText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#94a3b8",
  },
});

export default QuestionViewer;
