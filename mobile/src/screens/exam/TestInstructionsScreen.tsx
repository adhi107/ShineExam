import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  Alert,
} from "react-native";
import { ExamForTaking } from "../../types/exam";
import { useTenant } from "../../context/TenantContext";

interface TestInstructionsScreenProps {
  test: ExamForTaking;
  userId: string;
  onStartExam: () => void;
  onBack: () => void;
}

export const TestInstructionsScreen: React.FC<TestInstructionsScreenProps> = ({
  test,
  userId,
  onStartExam,
  onBack,
}) => {
  const { theme } = useTenant();
  const [agreed, setAgreed] = useState(false);

  const handleStart = () => {
    if (!agreed) {
      Alert.alert(
        "Candidate Declaration Required",
        "Please check the declaration box confirming you have read and agree to follow all examination rules."
      );
      return;
    }
    onStartExam();
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Text style={styles.backBtnText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          Instructions & Rules
        </Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.rulesCard}>
          <Text style={styles.sectionTitle}>GENERAL INSTRUCTIONS</Text>

          <View style={styles.ruleItem}>
            <Text style={styles.ruleNum}>1.</Text>
            <Text style={styles.ruleText}>
              The clock will be set at the server. The countdown timer at the top indicates time remaining. When the timer reaches zero, the assessment will automatically submit.
            </Text>
          </View>

          <View style={styles.ruleItem}>
            <Text style={styles.ruleNum}>2.</Text>
            <Text style={styles.ruleText}>
              The Question Palette on the right displays the status of each question using color codes:
            </Text>
          </View>

          {/* Color Code Legend */}
          <View style={styles.legendGrid}>
            <View style={styles.legendItem}>
              <View style={[styles.paletteBadge, { backgroundColor: "#f1f5f9", borderColor: "#cbd5e1" }]}>
                <Text style={[styles.paletteNum, { color: "#475569" }]}>1</Text>
              </View>
              <Text style={styles.legendLabel}>Not Visited</Text>
            </View>

            <View style={styles.legendItem}>
              <View style={[styles.paletteBadge, { backgroundColor: "#fee2e2", borderColor: "#f87171" }]}>
                <Text style={[styles.paletteNum, { color: "#dc2626" }]}>2</Text>
              </View>
              <Text style={styles.legendLabel}>Not Answered</Text>
            </View>

            <View style={styles.legendItem}>
              <View style={[styles.paletteBadge, { backgroundColor: "#dcfce7", borderColor: "#4ade80" }]}>
                <Text style={[styles.paletteNum, { color: "#16a34a" }]}>3</Text>
              </View>
              <Text style={styles.legendLabel}>Answered</Text>
            </View>

            <View style={styles.legendItem}>
              <View style={[styles.paletteBadge, { backgroundColor: "#f3e8ff", borderColor: "#c084fc" }]}>
                <Text style={[styles.paletteNum, { color: "#9333ea" }]}>4</Text>
              </View>
              <Text style={styles.legendLabel}>Marked for Review</Text>
            </View>
          </View>

          <View style={styles.ruleItem}>
            <Text style={styles.ruleNum}>3.</Text>
            <Text style={styles.ruleText}>
              To select an answer, tap on your chosen option. To deselect, tap <Text style={{ fontWeight: "700" }}>Clear Response</Text>.
            </Text>
          </View>

          <View style={styles.ruleItem}>
            <Text style={styles.ruleNum}>4.</Text>
            <Text style={styles.ruleText}>
              To save your answer, you MUST tap <Text style={{ fontWeight: "700" }}>Save & Next</Text>.
            </Text>
          </View>

          <View style={styles.ruleItem}>
            <Text style={styles.ruleNum}>5.</Text>
            <Text style={styles.ruleText}>
              Taking screenshots or switching applications is strictly prohibited and monitored.
            </Text>
          </View>
        </View>

        {/* Declaration Card */}
        <TouchableOpacity
          style={[styles.declarationCard, agreed && styles.declarationCardAgreed]}
          onPress={() => setAgreed(!agreed)}
          activeOpacity={0.8}
        >
          <View style={[styles.checkbox, agreed && styles.checkboxActive]}>
            {agreed && <Text style={styles.checkmark}>✓</Text>}
          </View>
          <Text style={styles.declarationText}>
            I have read and understood all instructions. I declare that I am {userId} and agree to abide by all assessment rules.
          </Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Start Button Footer */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={[
            styles.startBtn,
            { backgroundColor: agreed ? theme.primaryColor || "#2563eb" : "#cbd5e1" },
          ]}
          onPress={handleStart}
          activeOpacity={0.85}
        >
          <Text style={styles.startBtnText}>I am ready to begin →</Text>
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
  rulesCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 20,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: "#94a3b8",
    letterSpacing: 0.8,
    marginBottom: 16,
  },
  ruleItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 12,
    gap: 8,
  },
  ruleNum: {
    fontSize: 13,
    fontWeight: "800",
    color: "#2563eb",
    width: 18,
  },
  ruleText: {
    fontSize: 13,
    color: "#334155",
    lineHeight: 19,
    flex: 1,
  },
  legendGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    backgroundColor: "#f8fafc",
    padding: 12,
    borderRadius: 10,
    marginVertical: 10,
    gap: 12,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    width: "45%",
  },
  paletteBadge: {
    width: 26,
    height: 26,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  paletteNum: {
    fontSize: 12,
    fontWeight: "800",
  },
  legendLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#475569",
  },
  declarationCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#e2e8f0",
    padding: 16,
    gap: 12,
  },
  declarationCardAgreed: {
    borderColor: "#2563eb",
    backgroundColor: "#eff6ff",
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: "#94a3b8",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff",
  },
  checkboxActive: {
    backgroundColor: "#2563eb",
    borderColor: "#2563eb",
  },
  checkmark: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },
  declarationText: {
    fontSize: 12,
    color: "#334155",
    lineHeight: 18,
    fontWeight: "600",
    flex: 1,
  },
  footer: {
    padding: 16,
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
  },
  startBtn: {
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  startBtnText: {
    fontSize: 15,
    fontWeight: "800",
    color: "#ffffff",
  },
});

export default TestInstructionsScreen;
