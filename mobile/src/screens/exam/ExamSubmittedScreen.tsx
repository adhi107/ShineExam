import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  Animated,
  Easing,
  StatusBar,
  Dimensions,
} from "react-native";
import { ResultDetail } from "../../types/exam";
import { useTenant } from "../../context/TenantContext";

const { width } = Dimensions.get("window");

interface ExamSubmittedScreenProps {
  result: ResultDetail;
  testName: string;
  onViewReport: () => void;
  onReturnDashboard: () => void;
}

export const ExamSubmittedScreen: React.FC<ExamSubmittedScreenProps> = ({
  result,
  testName,
  onViewReport,
  onReturnDashboard,
}) => {
  const { theme } = useTenant();
  const isPassed = result.passed;
  const primaryColor = theme?.primaryColor || "#2563eb";

  // Animation refs
  const iconScale = useRef(new Animated.Value(0)).current;
  const iconOpacity = useRef(new Animated.Value(0)).current;
  const contentFade = useRef(new Animated.Value(0)).current;
  const scoreFade = useRef(new Animated.Value(0)).current;
  const btnsFade = useRef(new Animated.Value(0)).current;
  const scoreCount = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      // Icon pops in
      Animated.parallel([
        Animated.spring(iconScale, {
          toValue: 1,
          tension: 60,
          friction: 7,
          useNativeDriver: true,
        }),
        Animated.timing(iconOpacity, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
      ]),
      // Content slides in
      Animated.timing(contentFade, {
        toValue: 1,
        duration: 400,
        delay: 100,
        useNativeDriver: true,
      }),
      // Score appears
      Animated.timing(scoreFade, {
        toValue: 1,
        duration: 400,
        delay: 50,
        useNativeDriver: true,
      }),
      // Buttons appear
      Animated.timing(btnsFade, {
        toValue: 1,
        duration: 300,
        delay: 100,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  const percentage = Math.round(result.percentage);
  const passColor = isPassed ? "#16a34a" : "#dc2626";
  const passBg = isPassed ? "#f0fdf4" : "#fef2f2";
  const passBorder = isPassed ? "#bbf7d0" : "#fecaca";

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#090e1a" />

      {/* Dark top header */}
      <View style={styles.topBar}>
        <Text style={styles.topBarLabel}>Examination Completed</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Trophy / Result Icon */}
        <Animated.View
          style={[
            styles.iconWrap,
            { opacity: iconOpacity, transform: [{ scale: iconScale }] },
          ]}
        >
          <View style={[styles.iconCircleOuter, { backgroundColor: passBg, borderColor: passBorder }]}>
            <View style={styles.iconCircleInner}>
              <Text style={styles.icon}>{isPassed ? "🏆" : "💪"}</Text>
            </View>
          </View>
        </Animated.View>

        {/* Title & Test Name */}
        <Animated.View style={[styles.titleBlock, { opacity: contentFade }]}>
          <Text style={styles.resultLabel}>
            {isPassed ? "Congratulations!" : "Well Attempted!"}
          </Text>
          <Text style={styles.title}>Assessment Submitted</Text>
          <Text style={styles.testNameText} numberOfLines={2}>
            {testName}
          </Text>
        </Animated.View>

        {/* Score Card */}
        <Animated.View style={[styles.scoreCard, { opacity: scoreFade }]}>
          <Text style={styles.scoreEyebrow}>YOUR SCORE</Text>
          <Text style={styles.scoreMain}>
            {result.scoredMarks}
            <Text style={styles.scoreDivider}> / </Text>
            <Text style={styles.scoreTotal}>{result.totalMarks}</Text>
          </Text>

          {/* Progress Bar */}
          <View style={styles.scoreBarTrack}>
            <Animated.View
              style={[
                styles.scoreBarFill,
                {
                  width: `${Math.min(100, percentage)}%`,
                  backgroundColor: passColor,
                },
              ]}
            />
          </View>

          <View style={styles.metricsRow}>
            <View style={styles.metricChip}>
              <Text style={styles.metricLabel}>PERCENTAGE</Text>
              <Text style={[styles.metricValue, { color: passColor }]}>{percentage}%</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricChip}>
              <Text style={styles.metricLabel}>RESULT</Text>
              <Text style={[styles.metricValue, { color: passColor }]}>
                {isPassed ? "✓ PASSED" : "✗ FAILED"}
              </Text>
            </View>
            {result.questionReview && (
              <>
                <View style={styles.metricDivider} />
                <View style={styles.metricChip}>
                  <Text style={styles.metricLabel}>CORRECT</Text>
                  <Text style={[styles.metricValue, { color: "#16a34a" }]}>
                    {result.questionReview.filter(q => q.isCorrect).length}
                  </Text>
                </View>
              </>
            )}
          </View>
        </Animated.View>

        {/* Pass/Fail Banner */}
        <Animated.View
          style={[
            styles.resultBanner,
            { backgroundColor: passBg, borderColor: passBorder, opacity: scoreFade },
          ]}
        >
          <Text style={[styles.resultBannerText, { color: passColor }]}>
            {isPassed
              ? "🎉 Excellent! You cleared this assessment. Check your detailed scorecard below."
              : "📚 Keep practicing! Review the solutions to improve your next attempt."}
          </Text>
        </Animated.View>

        {/* Action Buttons */}
        <Animated.View style={[styles.actionsBlock, { opacity: btnsFade }]}>
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: primaryColor }]}
            onPress={onViewReport}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryBtnText}>📊 View Detailed Report & Solutions</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={onReturnDashboard}
            activeOpacity={0.8}
          >
            <Text style={styles.secondaryBtnText}>← Return to Dashboard</Text>
          </TouchableOpacity>
        </Animated.View>

        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fafc" },
  topBar: {
    backgroundColor: "#090e1a",
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: "center",
  },
  topBarLabel: { fontSize: 14, fontWeight: "800", color: "#94a3b8", letterSpacing: 0.5 },
  scroll: { flex: 1 },
  content: {
    padding: 20,
    alignItems: "center",
  },
  iconWrap: { marginTop: 24, marginBottom: 24, alignItems: "center" },
  iconCircleOuter: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  iconCircleInner: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "rgba(255,255,255,0.8)",
    alignItems: "center",
    justifyContent: "center",
  },
  icon: { fontSize: 40 },
  titleBlock: { alignItems: "center", marginBottom: 24, width: "100%" },
  resultLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: "#64748b",
    marginBottom: 4,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  title: { fontSize: 26, fontWeight: "900", color: "#0f172a", marginBottom: 8 },
  testNameText: {
    fontSize: 14,
    color: "#64748b",
    textAlign: "center",
    lineHeight: 20,
    fontWeight: "500",
    paddingHorizontal: 16,
  },
  scoreCard: {
    width: "100%",
    backgroundColor: "#ffffff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 20,
    alignItems: "center",
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 5,
  },
  scoreEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "#94a3b8",
    letterSpacing: 1,
    marginBottom: 8,
  },
  scoreMain: {
    fontSize: 48,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 16,
    lineHeight: 56,
  },
  scoreDivider: { fontSize: 32, color: "#94a3b8", fontWeight: "400" },
  scoreTotal: { fontSize: 28, color: "#64748b", fontWeight: "700" },
  scoreBarTrack: {
    width: "100%",
    height: 8,
    backgroundColor: "#f1f5f9",
    borderRadius: 4,
    overflow: "hidden",
    marginBottom: 16,
  },
  scoreBarFill: { height: "100%", borderRadius: 4 },
  metricsRow: {
    flexDirection: "row",
    alignItems: "center",
    width: "100%",
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingTop: 14,
  },
  metricChip: { flex: 1, alignItems: "center", gap: 4 },
  metricDivider: { width: 1, height: 28, backgroundColor: "#e2e8f0" },
  metricLabel: { fontSize: 10, fontWeight: "800", color: "#94a3b8", letterSpacing: 0.5 },
  metricValue: { fontSize: 15, fontWeight: "900" },
  resultBanner: {
    width: "100%",
    padding: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    marginBottom: 24,
  },
  resultBannerText: { fontSize: 13, fontWeight: "600", lineHeight: 18, textAlign: "center" },
  actionsBlock: { width: "100%", gap: 12 },
  primaryBtn: {
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: "center",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  primaryBtnText: { color: "#ffffff", fontSize: 15, fontWeight: "800" },
  secondaryBtn: {
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
  },
  secondaryBtnText: { color: "#475569", fontSize: 14, fontWeight: "700" },
});

export default ExamSubmittedScreen;
