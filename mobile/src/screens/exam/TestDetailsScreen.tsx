import React from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
} from "react-native";
import { ExamForTaking } from "../../types/exam";
import { useTenant } from "../../context/TenantContext";

interface TestDetailsScreenProps {
  test: ExamForTaking;
  onProceedToInstructions: () => void;
  onCancel: () => void;
}

export const TestDetailsScreen: React.FC<TestDetailsScreenProps> = ({
  test,
  onProceedToInstructions,
  onCancel,
}) => {
  const { theme } = useTenant();

  const totalQuestions = test.questions?.length || 0;
  const durationMins = test.duration || 60;
  const totalMarks = test.questions?.reduce((acc, q) => acc + (q.marks || 1), 0) || totalQuestions;
  const passingPct = test.passingPercentage || 40;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={onCancel}>
          <Text style={styles.backBtnText}>✕ Close</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          Assessment Overview
        </Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.heroCard}>
          <View style={styles.iconCircle}>
            <Text style={styles.heroIcon}>📝</Text>
          </View>
          <Text style={styles.testName}>{test.testName}</Text>
          <Text style={styles.subtext}>Official Standard Assessment</Text>
        </View>

        <View style={styles.gridCard}>
          <Text style={styles.cardHeading}>ASSESSMENT PARAMETERS</Text>

          <View style={styles.metaRow}>
            <View style={styles.metaCol}>
              <Text style={styles.metaLabel}>DURATION</Text>
              <Text style={styles.metaValue}>{durationMins} Minutes</Text>
            </View>
            <View style={styles.metaCol}>
              <Text style={styles.metaLabel}>TOTAL QUESTIONS</Text>
              <Text style={styles.metaValue}>{totalQuestions} Questions</Text>
            </View>
          </View>

          <View style={styles.metaRow}>
            <View style={styles.metaCol}>
              <Text style={styles.metaLabel}>MAXIMUM MARKS</Text>
              <Text style={styles.metaValue}>{totalMarks} Marks</Text>
            </View>
            <View style={styles.metaCol}>
              <Text style={styles.metaLabel}>PASSING CRITERIA</Text>
              <Text style={styles.metaValue}>{passingPct}%</Text>
            </View>
          </View>

          {test.timerMode && (
            <View style={styles.metaRow}>
              <View style={styles.metaCol}>
                <Text style={styles.metaLabel}>TIMER MODE</Text>
                <Text style={styles.metaValue}>
                  {test.timerMode === "sectional" ? "Sectional Timed" : "Overall Timer"}
                </Text>
              </View>
            </View>
          )}
        </View>

        {/* Section Structure if available */}
        {test.sectionConfig && test.sectionConfig.length > 0 && (
          <View style={styles.gridCard}>
            <Text style={styles.cardHeading}>SECTIONS BREAKDOWN</Text>
            {test.sectionConfig.map((sec, idx) => (
              <View key={idx} style={styles.sectionRow}>
                <Text style={styles.sectionName}>{sec.name}</Text>
                <Text style={styles.sectionMeta}>
                  {sec.questionCount} Qs • {sec.marks} Marks • {sec.duration} Mins
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* Important Guidelines Notice */}
        <View style={styles.noticeCard}>
          <Text style={styles.noticeHeading}>🛡️ Examination Integrity Rules</Text>
          <Text style={styles.noticeItem}>• Hardware screenshot & screen capture blocker is active.</Text>
          <Text style={styles.noticeItem}>• Do not exit the exam application or switch background apps.</Text>
          <Text style={styles.noticeItem}>• Your progress is continuously synchronized with the server.</Text>
        </View>
      </ScrollView>

      {/* Bottom Action Footer */}
      <View style={styles.footer}>
        <TouchableOpacity style={styles.cancelActionBtn} onPress={onCancel}>
          <Text style={styles.cancelActionText}>Cancel</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.proceedActionBtn,
            { backgroundColor: theme.primaryColor || "#2563eb" },
          ]}
          onPress={onProceedToInstructions}
          activeOpacity={0.8}
        >
          <Text style={styles.proceedActionText}>Next: Read Instructions →</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  header: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  backBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
  },
  backBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#475569",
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
    gap: 14,
    paddingBottom: 24,
  },
  heroCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 24,
    alignItems: "center",
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  heroIcon: {
    fontSize: 26,
  },
  testName: {
    fontSize: 18,
    fontWeight: "900",
    color: "#0f172a",
    textAlign: "center",
    marginBottom: 4,
  },
  subtext: {
    fontSize: 13,
    color: "#64748b",
    fontWeight: "600",
  },
  gridCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 18,
  },
  cardHeading: {
    fontSize: 11,
    fontWeight: "800",
    color: "#94a3b8",
    letterSpacing: 0.8,
    marginBottom: 14,
  },
  metaRow: {
    flexDirection: "row",
    marginBottom: 12,
  },
  metaCol: {
    flex: 1,
  },
  metaLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: "#64748b",
    marginBottom: 2,
  },
  metaValue: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
  },
  sectionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  sectionName: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1e293b",
  },
  sectionMeta: {
    fontSize: 12,
    color: "#64748b",
  },
  noticeCard: {
    backgroundColor: "#eff6ff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#bfdbfe",
    padding: 16,
  },
  noticeHeading: {
    fontSize: 13,
    fontWeight: "800",
    color: "#1e40af",
    marginBottom: 8,
  },
  noticeItem: {
    fontSize: 12,
    color: "#1e3a8a",
    lineHeight: 18,
    marginBottom: 4,
  },
  footer: {
    flexDirection: "row",
    padding: 16,
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    gap: 12,
  },
  cancelActionBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 10,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  cancelActionText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#475569",
  },
  proceedActionBtn: {
    flex: 2,
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  proceedActionText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#ffffff",
  },
});

export default TestDetailsScreen;
