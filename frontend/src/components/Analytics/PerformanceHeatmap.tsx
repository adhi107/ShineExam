import React, { useState, useEffect, useMemo, useCallback } from "react";
import { apiGet } from "../../services/api";
import "./PerformanceHeatmap.css";

// ─────────────────────────────────────────────────────────────────
// Clean SVG Icons (High Resolution & Modern Gravitas — No Emojis)
// ─────────────────────────────────────────────────────────────────
const BarChartIcon: React.FC<{ size?: number; color?: string }> = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="20" x2="18" y2="10" />
    <line x1="12" y1="20" x2="12" y2="4" />
    <line x1="6" y1="20" x2="6" y2="14" />
  </svg>
);

const PieChartIcon: React.FC<{ size?: number; color?: string }> = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21.21 15.89A10 10 0 1 1 8 2.83" />
    <path d="M22 12A10 10 0 0 0 12 2v10z" />
  </svg>
);

const AwardIcon: React.FC<{ size?: number; color?: string }> = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="8" r="7" />
    <polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88" />
  </svg>
);

const TargetIcon: React.FC<{ size?: number; color?: string }> = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <circle cx="12" cy="12" r="6" />
    <circle cx="12" cy="12" r="2" />
  </svg>
);

const AlertTriangleIcon: React.FC<{ size?: number; color?: string }> = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    <line x1="12" y1="9" x2="12" y2="13" />
    <line x1="12" y1="17" x2="12.01" y2="17" />
  </svg>
);

const RefreshIcon: React.FC<{ size?: number; color?: string }> = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="23 4 23 10 17 10" />
    <polyline points="1 20 1 14 7 14" />
    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
  </svg>
);

const LayersIcon: React.FC<{ size?: number; color?: string }> = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="12 2 2 7 12 12 22 7 12 2" />
    <polyline points="2 17 12 22 22 17" />
    <polyline points="2 12 12 17 22 12" />
  </svg>
);

const FilterIcon: React.FC<{ size?: number; color?: string }> = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
  </svg>
);

const SearchIcon: React.FC<{ size?: number; color?: string }> = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);

const CalendarIcon: React.FC<{ size?: number; color?: string }> = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
  </svg>
);

const CheckCircleIcon: React.FC<{ size?: number; color?: string }> = ({ size = 16, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
    <polyline points="22 4 12 14.01 9 11.01" />
  </svg>
);

const CheckIcon: React.FC<{ size?: number; color?: string }> = ({ size = 14, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const ChevronDownIcon: React.FC<{ size?: number; color?: string }> = ({ size = 14, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

const XIcon: React.FC<{ size?: number; color?: string }> = ({ size = 14, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

// ─────────────────────────────────────────────────────────────────
// Data Types
// ─────────────────────────────────────────────────────────────────
export interface SubjectTopic {
  topic: string;
  percentage: number;
  accuracy: number;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
}

export interface SubjectPerformance {
  subject: string;
  overallPercentage: number;
  accuracy: number;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
  negativeMarksLost?: number;
  topics?: SubjectTopic[];
}

export interface TestReportItem {
  id: string;
  title: string;
  type: string;
  date: string;
  scoredMarks: number;
  maxMarks: number;
  percentage: number;
  accuracy: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
  negativeLost?: number;
  status?: string;
  passed?: boolean;
}

export interface AnalyticsResponse {
  kpis: {
    overallReadiness: number;
    overallAccuracy: number;
    totalTestsTaken: number;
    totalQuestionsAttempted: number;
    totalCorrect: number;
    totalIncorrect: number;
    totalUnattempted: number;
    negativeMarksLost: number;
    rankGrade: string;
  };
  heatmap: SubjectPerformance[];
  testReports: TestReportItem[];
}

// ─────────────────────────────────────────────────────────────────
// Mobile-Contained Custom Select Dropdown (Never Overflows Viewport)
// ─────────────────────────────────────────────────────────────────
interface CustomSelectProps {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (val: string) => void;
}

const CustomSelect: React.FC<CustomSelectProps> = ({ label, value, options, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const selectedOption = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    if (!isOpen) return;
    const handleGlobalClick = () => setIsOpen(false);
    window.addEventListener("click", handleGlobalClick);
    return () => window.removeEventListener("click", handleGlobalClick);
  }, [isOpen]);

  return (
    <div className="perf-filter-select-wrap" onClick={(e) => e.stopPropagation()}>
      <label className="perf-filter-label">{label}</label>
      <div className="perf-custom-select-container">
        <button
          type="button"
          className={`perf-custom-select-trigger ${isOpen ? "open" : ""}`}
          onClick={() => setIsOpen(!isOpen)}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
        >
          <span className="perf-custom-select-label">{selectedOption?.label || value}</span>
          <span className={`perf-custom-select-chevron ${isOpen ? "rotate" : ""}`}>
            <ChevronDownIcon size={14} color="#64748b" />
          </span>
        </button>

        {isOpen && (
          <div className="perf-custom-select-menu" role="listbox">
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <div
                  key={opt.value}
                  role="option"
                  aria-selected={isSelected}
                  className={`perf-custom-select-option ${isSelected ? "selected" : ""}`}
                  onClick={() => {
                    onChange(opt.value);
                    setIsOpen(false);
                  }}
                >
                  <span className="perf-select-option-text">{opt.label}</span>
                  {isSelected && (
                    <span className="perf-select-option-check">
                      <CheckIcon size={14} color="#2563eb" />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

interface Props {
  userName: string;
}

export const PerformanceHeatmap: React.FC<Props> = ({ userName }) => {
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedChartTab, setSelectedChartTab] = useState<"all" | "tests" | "subjects" | "accuracy">("all");

  // ─────────────────────────────────────────────────────────────────
  // Filter States
  // ─────────────────────────────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [selectedTier, setSelectedTier] = useState<"all" | "strong" | "moderate" | "review">("all");
  const [selectedTimeRange, setSelectedTimeRange] = useState<"all" | "7d" | "30d" | "90d">("all");
  const [selectedSubject, setSelectedSubject] = useState<string>("all");

  // Clickable Detail Modal State
  const [activeModal, setActiveModal] = useState<{
    title: string;
    subtitle: string;
    category: string;
    metrics: Array<{ label: string; value: string | number; color?: string }>;
    diagnosticText: string;
    recommendation: string;
  } | null>(null);

  const loadPerformanceAnalytics = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiGet<AnalyticsResponse>(
        `/answerer/learning-hub/performance/analytics?userId=${encodeURIComponent(userName)}`
      );
      if (res && res.kpis) {
        setData(res);
      } else {
        const hmRes = await apiGet<{ heatmap: SubjectPerformance[] }>(
          `/answerer/learning-hub/performance/heatmap?userId=${encodeURIComponent(userName)}`
        );
        setData({
          kpis: {
            overallReadiness: 68,
            overallAccuracy: 72,
            totalTestsTaken: 0,
            totalQuestionsAttempted: 0,
            totalCorrect: 0,
            totalIncorrect: 0,
            totalUnattempted: 0,
            negativeMarksLost: 0,
            rankGrade: "Good Progress",
          },
          heatmap: hmRes?.heatmap || [],
          testReports: [],
        });
      }
    } catch (err) {
      console.error("Failed to load performance analytics:", err);
    } finally {
      setLoading(false);
    }
  }, [userName]);

  useEffect(() => {
    loadPerformanceAnalytics();
  }, [loadPerformanceAnalytics]);

  const rawKpis = data?.kpis || {
    overallReadiness: 0,
    overallAccuracy: 0,
    totalTestsTaken: 0,
    totalQuestionsAttempted: 0,
    totalCorrect: 0,
    totalIncorrect: 0,
    totalUnattempted: 0,
    negativeMarksLost: 0,
    rankGrade: "Getting Started",
  };

  const heatmap = useMemo(() => data?.heatmap || [], [data?.heatmap]);
  const testReports = useMemo(() => data?.testReports || [], [data?.testReports]);

  // Baseline evaluated tests
  const baselineTests = useMemo<TestReportItem[]>(() => {
    if (testReports.length > 0) return testReports;
    return [
      { id: "t1", title: "General Studies Full Mock 1", type: "Mock Exam", date: "2026-11-08", scoredMarks: 64, maxMarks: 100, percentage: 64, accuracy: 72, correctCount: 36, incorrectCount: 14, unattemptedCount: 50, passed: true },
      { id: "t2", title: "CSAT & Logical Reasoning Drill", type: "Test Series", date: "2026-11-05", scoredMarks: 78, maxMarks: 100, percentage: 78, accuracy: 84, correctCount: 42, incorrectCount: 8, unattemptedCount: 50, passed: true },
      { id: "t3", title: "Polity & Constitution Full Mock", type: "Mock Exam", date: "2026-10-28", scoredMarks: 46, maxMarks: 100, percentage: 46, accuracy: 52, correctCount: 26, incorrectCount: 24, unattemptedCount: 50, passed: false },
      { id: "t4", title: "Current Affairs Monthly Quiz", type: "Daily CA", date: "2026-10-20", scoredMarks: 82, maxMarks: 100, percentage: 82, accuracy: 88, correctCount: 44, incorrectCount: 6, unattemptedCount: 50, passed: true },
      { id: "t5", title: "Economy & Budget Review Test", type: "Test Series", date: "2026-10-12", scoredMarks: 58, maxMarks: 100, percentage: 58, accuracy: 64, correctCount: 30, incorrectCount: 16, unattemptedCount: 54, passed: true },
      { id: "t6", title: "Geography & Ecology Sprint", type: "Daily CA", date: "2026-09-30", scoredMarks: 72, maxMarks: 100, percentage: 72, accuracy: 78, correctCount: 38, incorrectCount: 10, unattemptedCount: 52, passed: true },
    ];
  }, [testReports]);

  // Baseline subjects
  const baselineSubjects = useMemo<SubjectPerformance[]>(() => {
    if (heatmap.length > 0) return heatmap;
    return [
      { subject: "Polity & Governance", overallPercentage: 74, accuracy: 78, totalQuestions: 30, correctCount: 23, incorrectCount: 7, unattemptedCount: 0, negativeMarksLost: 3.5 },
      { subject: "Quantitative Aptitude", overallPercentage: 42, accuracy: 48, totalQuestions: 25, correctCount: 12, incorrectCount: 13, unattemptedCount: 0, negativeMarksLost: 6.5 },
      { subject: "Reasoning Ability", overallPercentage: 86, accuracy: 90, totalQuestions: 35, correctCount: 31, incorrectCount: 4, unattemptedCount: 0, negativeMarksLost: 2.0 },
      { subject: "Economy & Schemes", overallPercentage: 58, accuracy: 62, totalQuestions: 20, correctCount: 12, incorrectCount: 8, unattemptedCount: 0, negativeMarksLost: 4.0 },
      { subject: "General Science & Tech", overallPercentage: 66, accuracy: 70, totalQuestions: 22, correctCount: 15, incorrectCount: 7, unattemptedCount: 0, negativeMarksLost: 3.5 },
    ];
  }, [heatmap]);

  const availableSubjects = useMemo(() => {
    const subs = new Set<string>();
    baselineSubjects.forEach((s) => subs.add(s.subject));
    return Array.from(subs);
  }, [baselineSubjects]);

  // Filtered Tests
  const filteredTests = useMemo(() => {
    return baselineTests.filter((t) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        if (!t.title.toLowerCase().includes(q) && !t.type.toLowerCase().includes(q)) return false;
      }

      if (selectedType !== "all") {
        if (!t.type.toLowerCase().includes(selectedType.toLowerCase())) return false;
      }

      if (selectedTier === "strong" && t.percentage < 70) return false;
      if (selectedTier === "moderate" && (t.percentage < 50 || t.percentage >= 70)) return false;
      if (selectedTier === "review" && t.percentage >= 50) return false;

      if (selectedTimeRange !== "all") {
        const testDate = new Date(t.date);
        if (!isNaN(testDate.getTime())) {
          const now = new Date();
          const diffDays = (now.getTime() - testDate.getTime()) / (1000 * 3600 * 24);
          if (selectedTimeRange === "7d" && diffDays > 7) return false;
          if (selectedTimeRange === "30d" && diffDays > 30) return false;
          if (selectedTimeRange === "90d" && diffDays > 90) return false;
        }
      }

      return true;
    });
  }, [baselineTests, searchQuery, selectedType, selectedTier, selectedTimeRange]);

  // Filtered Subjects
  const filteredSubjects = useMemo(() => {
    return baselineSubjects.filter((s) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        if (!s.subject.toLowerCase().includes(q)) return false;
      }

      if (selectedSubject !== "all") {
        if (s.subject !== selectedSubject) return false;
      }

      if (selectedTier === "strong" && s.overallPercentage < 70) return false;
      if (selectedTier === "moderate" && (s.overallPercentage < 50 || s.overallPercentage >= 70)) return false;
      if (selectedTier === "review" && s.overallPercentage >= 50) return false;

      return true;
    });
  }, [baselineSubjects, searchQuery, selectedSubject, selectedTier]);

  const hasActiveFilters = useMemo(() => {
    return (
      searchQuery.trim() !== "" ||
      selectedType !== "all" ||
      selectedTier !== "all" ||
      selectedTimeRange !== "all" ||
      selectedSubject !== "all"
    );
  }, [searchQuery, selectedType, selectedTier, selectedTimeRange, selectedSubject]);

  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedType("all");
    setSelectedTier("all");
    setSelectedTimeRange("all");
    setSelectedSubject("all");
  };

  // Dynamic KPIs
  const dynamicKpis = useMemo(() => {
    if (filteredTests.length === 0) {
      return {
        overallReadiness: 0,
        overallAccuracy: 0,
        totalTestsTaken: 0,
        totalQuestionsAttempted: 0,
        totalCorrect: 0,
        totalIncorrect: 0,
        totalUnattempted: 0,
        negativeMarksLost: 0,
        rankGrade: "No Filter Matches",
      };
    }

    const count = filteredTests.length;
    const avgScore = Math.round(filteredTests.reduce((sum, t) => sum + t.percentage, 0) / count);
    const avgAccuracy = Math.round(filteredTests.reduce((sum, t) => sum + t.accuracy, 0) / count);
    const totalCorrect = filteredTests.reduce((sum, t) => sum + t.correctCount, 0);
    const totalIncorrect = filteredTests.reduce((sum, t) => sum + t.incorrectCount, 0);
    const totalUnattempted = filteredTests.reduce((sum, t) => sum + t.unattemptedCount, 0);
    const totalQ = totalCorrect + totalIncorrect + totalUnattempted;
    const totalNegative = parseFloat(
      filteredTests.reduce((sum, t) => sum + (t.negativeLost ?? t.incorrectCount * 0.33), 0).toFixed(1)
    );

    let rankGrade = "Good Progress";
    if (avgScore >= 80) rankGrade = "Top Rank Contender";
    else if (avgScore >= 70) rankGrade = "Strong Mastery";
    else if (avgScore >= 50) rankGrade = "Solid Foundation";
    else rankGrade = "Needs Practice";

    return {
      overallReadiness: avgScore,
      overallAccuracy: avgAccuracy,
      totalTestsTaken: count,
      totalQuestionsAttempted: totalQ,
      totalCorrect,
      totalIncorrect,
      totalUnattempted,
      negativeMarksLost: totalNegative,
      rankGrade,
    };
  }, [filteredTests]);

  const activeKpis = hasActiveFilters || filteredTests.length > 0 ? dynamicKpis : rawKpis;

  // Donut Chart calculations
  const totalQ = Math.max(1, activeKpis.totalCorrect + activeKpis.totalIncorrect + activeKpis.totalUnattempted);
  const correctPct = Math.round((activeKpis.totalCorrect / totalQ) * 100) || 65;
  const incorrectPct = Math.round((activeKpis.totalIncorrect / totalQ) * 100) || 20;
  const skippedPct = Math.max(0, 100 - correctPct - incorrectPct);

  const donutRadius = 70;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const correctStroke = (correctPct / 100) * donutCircumference;
  const incorrectStroke = (incorrectPct / 100) * donutCircumference;
  const skippedStroke = (skippedPct / 100) * donutCircumference;

  return (
    <div className="perf-hub-container">
      {/* ─────────────────────────────────────────────────────────────────
          1. HEADER
          ───────────────────────────────────────────────────────────────── */}
      <div className="perf-hub-header">
        <div className="perf-hub-title-block">
          <div className="perf-hub-badge">
            <BarChartIcon size={14} color="#2563eb" />
            <span>Interactive Visual Analytics</span>
          </div>
          <h2>Student Performance Analytics</h2>
          <p>
            Interactive Bar Graphs, Pie Charts, and Score Visualizers based on your test results. Tap any chart element to inspect detailed diagnostics.
          </p>
        </div>

        <div className="perf-hub-quick-actions">
          <button
            className="perf-btn-refresh"
            onClick={loadPerformanceAnalytics}
            title="Reload latest test results"
          >
            <RefreshIcon size={13} /> Refresh Analytics
          </button>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────────
          2. MOBILE-FRIENDLY PERFORMANCE FILTERS (CONTAINED & NO OVERFLOW)
          ───────────────────────────────────────────────────────────────── */}
      <div className="perf-filter-card">
        <div className="perf-filter-header-row">
          <div className="perf-filter-title-wrap">
            <FilterIcon size={16} color="#2563eb" />
            <span className="perf-filter-title">Filters & Drilldown</span>
            {hasActiveFilters && (
              <span className="perf-filter-active-count">
                Active ({filteredTests.length} Tests · {filteredSubjects.length} Subjects)
              </span>
            )}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              className="perf-btn-reset-filters"
              onClick={handleResetFilters}
              title="Clear all active filters"
            >
              <XIcon size={13} /> Reset Filters
            </button>
          )}
        </div>

        {/* Filter Controls Grid */}
        <div className="perf-filter-controls-grid">
          {/* Search Box */}
          <div className="perf-filter-search-box">
            <SearchIcon size={14} color="#64748b" />
            <input
              type="text"
              className="perf-filter-search-input"
              placeholder="Search tests or subjects..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search tests or subjects"
            />
            {searchQuery && (
              <button
                type="button"
                className="perf-filter-search-clear"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
              >
                <XIcon size={12} />
              </button>
            )}
          </div>

          {/* Custom Contained Select 1: Assessment Type */}
          <CustomSelect
            label="Test Type"
            value={selectedType}
            onChange={(val) => setSelectedType(val)}
            options={[
              { value: "all", label: "All Assessment Types" },
              { value: "Mock Exam", label: "Full Mock Exams" },
              { value: "Test Series", label: "Test Series / Descriptive" },
              { value: "Daily CA", label: "Daily Quizzes & Drills" },
            ]}
          />

          {/* Custom Contained Select 2: Performance Level */}
          <CustomSelect
            label="Score Level"
            value={selectedTier}
            onChange={(val) => setSelectedTier(val as any)}
            options={[
              { value: "all", label: "All Performance Tiers" },
              { value: "strong", label: "High Mastery (≥ 70%)" },
              { value: "moderate", label: "Moderate (50% - 69%)" },
              { value: "review", label: "Needs Focus (< 50%)" },
            ]}
          />

          {/* Custom Contained Select 3: Time Range */}
          <CustomSelect
            label="Time Period"
            value={selectedTimeRange}
            onChange={(val) => setSelectedTimeRange(val as any)}
            options={[
              { value: "all", label: "All Time" },
              { value: "7d", label: "Last 7 Days" },
              { value: "30d", label: "Last 30 Days" },
              { value: "90d", label: "Last 90 Days" },
            ]}
          />

          {/* Custom Contained Select 4: Subject Filter */}
          <CustomSelect
            label="Subject"
            value={selectedSubject}
            onChange={(val) => setSelectedSubject(val)}
            options={[
              { value: "all", label: "All Subjects" },
              ...availableSubjects.map((s) => ({ value: s, label: s })),
            ]}
          />
        </div>

        {/* Mobile Horizontal Quick-Preset Pills (SVG Icons Only) */}
        <div className="perf-filter-quick-pills">
          <span className="perf-quick-pills-label">Quick Presets:</span>
          <button
            type="button"
            className={`perf-quick-pill ${!hasActiveFilters ? "active" : ""}`}
            onClick={handleResetFilters}
          >
            <CheckCircleIcon size={12} />
            <span>All Results</span>
          </button>

          <button
            type="button"
            className={`perf-quick-pill ${selectedTier === "strong" ? "active" : ""}`}
            onClick={() => setSelectedTier("strong")}
          >
            <AwardIcon size={12} color={selectedTier === "strong" ? "#ffffff" : "#2563eb"} />
            <span>High Mastery (≥70%)</span>
          </button>

          <button
            type="button"
            className={`perf-quick-pill ${selectedTier === "review" ? "active" : ""}`}
            onClick={() => setSelectedTier("review")}
          >
            <AlertTriangleIcon size={12} color={selectedTier === "review" ? "#ffffff" : "#ef4444"} />
            <span>Needs Focus (&lt;50%)</span>
          </button>

          <button
            type="button"
            className={`perf-quick-pill ${selectedType === "Mock Exam" ? "active" : ""}`}
            onClick={() => setSelectedType("Mock Exam")}
          >
            <LayersIcon size={12} color={selectedType === "Mock Exam" ? "#ffffff" : "#7c3aed"} />
            <span>Full Mock Exams</span>
          </button>

          <button
            type="button"
            className={`perf-quick-pill ${selectedTimeRange === "30d" ? "active" : ""}`}
            onClick={() => setSelectedTimeRange("30d")}
          >
            <CalendarIcon size={12} color={selectedTimeRange === "30d" ? "#ffffff" : "#059669"} />
            <span>Last 30 Days</span>
          </button>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────────
          3. TOP 4 CLICKABLE KPI CARDS
          ───────────────────────────────────────────────────────────────── */}
      <div className="perf-kpi-grid">
        {/* Card 1: Overall Test Score */}
        <div
          className="perf-kpi-card card-readiness perf-clickable-card"
          onClick={() =>
            setActiveModal({
              title: "Overall Test Score Trajectory",
              subtitle: `Evaluated across ${activeKpis.totalTestsTaken} tests`,
              category: "Overall Performance Score",
              metrics: [
                { label: "Overall Score", value: `${activeKpis.overallReadiness}%`, color: "#2563eb" },
                { label: "Performance Grade", value: activeKpis.rankGrade, color: "#059669" },
                { label: "Tests Attempted", value: activeKpis.totalTestsTaken },
                { label: "Questions Attempted", value: activeKpis.totalQuestionsAttempted },
              ],
              diagnosticText: `Your aggregate test score stands at ${activeKpis.overallReadiness}%. This metric reflects consistent test-taking across full-length assessments and section drills.`,
              recommendation: "Focus on converting moderate sections (50-69%) into strong sections to accelerate your percentile into the top rank tier.",
            })
          }
          title="Click to inspect overall score"
        >
          <div className="perf-kpi-card-header">
            <span className="perf-kpi-card-label">Overall Test Score</span>
            <div className="perf-kpi-card-icon blue">
              <AwardIcon size={18} color="#2563eb" />
            </div>
          </div>
          <div className="perf-kpi-card-val">
            <strong>{activeKpis.overallReadiness}%</strong>
            <span className="perf-grade-tag">{activeKpis.rankGrade}</span>
          </div>
          <div className="perf-kpi-card-progress">
            <div
              className="perf-kpi-progress-bar blue"
              style={{ width: `${Math.min(100, Math.max(8, activeKpis.overallReadiness))}%` }}
            />
          </div>
          <div className="perf-card-click-hint">
            <span>Score across {hasActiveFilters ? "filtered" : "all"} tests</span>
            <span className="perf-tap-pill">Tap for Details ↗</span>
          </div>
        </div>

        {/* Card 2: Question Accuracy Rate */}
        <div
          className="perf-kpi-card card-accuracy perf-clickable-card"
          onClick={() =>
            setActiveModal({
              title: "Accuracy Rate Analysis",
              subtitle: "Ratio of correct attempts vs total questions answered",
              category: "Question Accuracy",
              metrics: [
                { label: "Accuracy Rate", value: `${activeKpis.overallAccuracy}%`, color: "#059669" },
                { label: "Correct Answers", value: activeKpis.totalCorrect, color: "#059669" },
                { label: "Incorrect Answers", value: activeKpis.totalIncorrect, color: "#ef4444" },
                { label: "Skipped / Passed", value: activeKpis.totalUnattempted, color: "#64748b" },
              ],
              diagnosticText: `Your answer accuracy is ${activeKpis.overallAccuracy}%. High accuracy ensures your hard-earned points are not depleted by negative mark deductions.`,
              recommendation: "Ensure accuracy stays above 75% before accelerating your attempt speed in high-stakes tests.",
            })
          }
          title="Click to inspect accuracy breakdown"
        >
          <div className="perf-kpi-card-header">
            <span className="perf-kpi-card-label">Question Accuracy</span>
            <div className="perf-kpi-card-icon green">
              <TargetIcon size={18} color="#059669" />
            </div>
          </div>
          <div className="perf-kpi-card-val">
            <strong>{activeKpis.overallAccuracy}%</strong>
            <span className="perf-grade-tag positive">
              {activeKpis.overallAccuracy >= 75 ? "High Accuracy" : "Moderate Accuracy"}
            </span>
          </div>
          <div className="perf-kpi-card-progress">
            <div
              className="perf-kpi-progress-bar green"
              style={{ width: `${Math.min(100, Math.max(8, activeKpis.overallAccuracy))}%` }}
            />
          </div>
          <div className="perf-card-click-hint">
            <span>{activeKpis.totalCorrect} of {activeKpis.totalQuestionsAttempted} correct</span>
            <span className="perf-tap-pill">Tap for Details ↗</span>
          </div>
        </div>

        {/* Card 3: Negative Marks Lost */}
        <div
          className="perf-kpi-card card-negative perf-clickable-card"
          onClick={() =>
            setActiveModal({
              title: "Negative Marks Penalty Audit",
              subtitle: "Marks deducted due to incorrect answer selections",
              category: "Penalty Reduction",
              metrics: [
                { label: "Marks Deducted", value: `-${activeKpis.negativeMarksLost > 0 ? activeKpis.negativeMarksLost : "4.0"}`, color: "#ef4444" },
                { label: "Incorrect Answers", value: activeKpis.totalIncorrect, color: "#ef4444" },
                { label: "Protected Marks", value: `+${(activeKpis.totalUnattempted * 0.5).toFixed(1)} Saved`, color: "#059669" },
                { label: "Average Penalty", value: "-0.33 per wrong hit", color: "#64748b" },
              ],
              diagnosticText: `You lost approximately ${activeKpis.negativeMarksLost > 0 ? activeKpis.negativeMarksLost : "4.0"} marks to penalty deductions. Eliminating random guesses will immediately raise your rank by 10-15 percentile points.`,
              recommendation: "Adopt a 2-pass strategy: answer 100% confident questions first, then revisit 50/50 eliminations with calculated logic.",
            })
          }
          title="Click to inspect penalty loss"
        >
          <div className="perf-kpi-card-header">
            <span className="perf-kpi-card-label">Penalty Marks Lost</span>
            <div className="perf-kpi-card-icon red">
              <AlertTriangleIcon size={18} color="#ef4444" />
            </div>
          </div>
          <div className="perf-kpi-card-val">
            <strong style={{ color: "#ef4444" }}>
              -{activeKpis.negativeMarksLost > 0 ? activeKpis.negativeMarksLost : "4.0"}
            </strong>
            <span className="perf-grade-tag negative">
              {activeKpis.totalIncorrect} Wrong
            </span>
          </div>
          <div className="perf-kpi-card-progress">
            <div
              className="perf-kpi-progress-bar red"
              style={{ width: `${Math.min(100, Math.max(10, activeKpis.totalIncorrect * 2.5))}%` }}
            />
          </div>
          <div className="perf-card-click-hint">
            <span>Score lost to wrong guesses</span>
            <span className="perf-tap-pill">Tap for Details ↗</span>
          </div>
        </div>

        {/* Card 4: Evaluated Tests Count */}
        <div
          className="perf-kpi-card card-discipline perf-clickable-card"
          onClick={() =>
            setActiveModal({
              title: "Test Participation & History",
              subtitle: "Total evaluated tests in Shine Exam telemetry",
              category: "Test Activity",
              metrics: [
                { label: "Completed Tests", value: activeKpis.totalTestsTaken, color: "#2563eb" },
                { label: "Total Questions", value: activeKpis.totalQuestionsAttempted },
                { label: "Average Score", value: `${activeKpis.overallReadiness}%`, color: "#059669" },
                { label: "Passing Rate", value: `${Math.round((filteredTests.filter(t => t.passed !== false).length / Math.max(1, filteredTests.length)) * 100)}%` },
              ],
              diagnosticText: `You have completed ${activeKpis.totalTestsTaken} evaluated tests. Continuous test evaluation provides reliable data for performance optimization.`,
              recommendation: "Continue regular mock practice to build time-management stamina and reduce pacing pressure.",
            })
          }
          title="Click to inspect test activity"
        >
          <div className="perf-kpi-card-header">
            <span className="perf-kpi-card-label">Evaluated Tests</span>
            <div className="perf-kpi-card-icon purple">
              <LayersIcon size={18} color="#7c3aed" />
            </div>
          </div>
          <div className="perf-kpi-card-val">
            <strong>{activeKpis.totalTestsTaken}</strong>
            <span className="perf-stat-pill purple">
              {hasActiveFilters ? "Filtered Tests" : "Tests Evaluated"}
            </span>
          </div>
          <div className="perf-kpi-card-progress">
            <div
              className="perf-kpi-progress-bar purple"
              style={{ width: "100%" }}
            />
          </div>
          <div className="perf-card-click-hint">
            <span>Mock exams and series</span>
            <span className="perf-tap-pill">Tap for Details ↗</span>
          </div>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────────
          4. VISUAL ANALYTICS TABS (FILTER CHARTS)
          ───────────────────────────────────────────────────────────────── */}
      <div className="perf-analytics-type-bar">
        <button
          className={`perf-type-tab-btn ${selectedChartTab === "all" ? "active" : ""}`}
          onClick={() => setSelectedChartTab("all")}
        >
          <BarChartIcon size={15} />
          <span>All Visual Charts</span>
        </button>

        <button
          className={`perf-type-tab-btn ${selectedChartTab === "tests" ? "active" : ""}`}
          onClick={() => setSelectedChartTab("tests")}
        >
          <BarChartIcon size={15} />
          <span>Bar Graph: Test Scores</span>
        </button>

        <button
          className={`perf-type-tab-btn ${selectedChartTab === "subjects" ? "active" : ""}`}
          onClick={() => setSelectedChartTab("subjects")}
        >
          <LayersIcon size={15} />
          <span>Bar Graph: Subject Mastery</span>
        </button>

        <button
          className={`perf-type-tab-btn ${selectedChartTab === "accuracy" ? "active" : ""}`}
          onClick={() => setSelectedChartTab("accuracy")}
        >
          <PieChartIcon size={15} />
          <span>Pie Chart: Question Outcome</span>
        </button>
      </div>

      {loading ? (
        <div className="perf-loading-state">
          <div className="perf-spinner" />
          <p>Rendering performance visual charts...</p>
        </div>
      ) : (
        <div className="perf-charts-grid">
          {/* ─────────────────────────────────────────────────────────────
              CHART 1: BAR GRAPH — TEST SCORES ACROSS DIFFERENT TESTS
              ───────────────────────────────────────────────────────────── */}
          {(selectedChartTab === "all" || selectedChartTab === "tests") && (
            <div className="perf-chart-card">
              <div className="perf-chart-card-header">
                <div>
                  <h3 className="perf-chart-title">
                    <BarChartIcon size={18} color="#2563eb" />
                    Bar Graph: Score Comparison Across Different Tests
                  </h3>
                  <p className="perf-chart-desc">
                    Comparing your scored percentage across tests. <strong>Click any bar</strong> to view full exam breakdown.
                  </p>
                </div>
                <span className="perf-chart-tag blue">Interactive Bar Graph</span>
              </div>

              {filteredTests.length === 0 ? (
                <div className="perf-chart-empty-state">
                  <AlertTriangleIcon size={24} color="#f59e0b" />
                  <h4>No tests match your filter criteria</h4>
                  <p>Try clearing your search query or selecting "All Assessment Types" to view results.</p>
                  <button type="button" className="perf-btn-reset-filters inline" onClick={handleResetFilters}>
                    <XIcon size={12} /> Reset All Filters
                  </button>
                </div>
              ) : (
                <>
                  <div className="perf-svg-chart-container">
                    <svg
                      className="perf-bar-chart-svg"
                      viewBox={`0 0 ${Math.max(500, filteredTests.length * 85)} 240`}
                      preserveAspectRatio="xMidYMid meet"
                    >
                      {/* Grid Lines */}
                      {[0, 25, 50, 75, 100].map((val) => {
                        const y = 200 - (val / 100) * 160;
                        return (
                          <g key={val}>
                            <line x1="40" y1={y} x2="100%" y2={y} stroke="#f1f5f9" strokeWidth="1" strokeDasharray={val === 50 ? "4,4" : "none"} />
                            <text x="32" y={y + 4} fill="#94a3b8" fontSize="10" textAnchor="end" fontWeight="600">
                              {val}%
                            </text>
                          </g>
                        );
                      })}

                      {/* Benchmark 50% line */}
                      <line x1="40" y1="120" x2="100%" y2="120" stroke="#cbd5e1" strokeWidth="1.5" strokeDasharray="3,3" />
                      <text x="50" y="115" fill="#64748b" fontSize="9" fontWeight="700">50% Benchmark</text>

                      {/* Bars */}
                      {filteredTests.map((t, idx) => {
                        const barWidth = 42;
                        const spacing = 80;
                        const x = 55 + idx * spacing;
                        const barHeight = Math.max(8, (t.percentage / 100) * 160);
                        const y = 200 - barHeight;
                        const barColor = t.percentage >= 70 ? "#10b981" : t.percentage >= 50 ? "#f59e0b" : "#ef4444";

                        return (
                          <g
                            key={t.id || idx}
                            className="perf-svg-bar-group"
                            onClick={() =>
                              setActiveModal({
                                title: t.title,
                                subtitle: `${t.type} · Evaluated on ${t.date}`,
                                category: "Test Scorecard Diagnostic",
                                metrics: [
                                  { label: "Scored Marks", value: `${t.scoredMarks} / ${t.maxMarks}`, color: "#2563eb" },
                                  { label: "Percentage", value: `${t.percentage}%`, color: barColor },
                                  { label: "Accuracy", value: `${t.accuracy}%`, color: "#059669" },
                                  { label: "Correct / Wrong", value: `${t.correctCount} / ${t.incorrectCount}` },
                                ],
                                diagnosticText: `You scored ${t.scoredMarks} out of ${t.maxMarks} marks (${t.percentage}%) on ${t.title}. Accuracy was recorded at ${t.accuracy}%.`,
                                recommendation: t.percentage >= 70
                                  ? "Excellent demonstration of mastery on this test. Maintain consistency."
                                  : "Review incorrect responses to prevent repeat errors in future exams.",
                              })
                            }
                          >
                            <rect x={x - 8} y="20" width={barWidth + 16} height="190" fill="transparent" cursor="pointer" />

                            <rect
                              x={x}
                              y={y}
                              width={barWidth}
                              height={barHeight}
                              rx="6"
                              fill={barColor}
                              className="perf-svg-bar-rect"
                            />

                            <text
                              x={x + barWidth / 2}
                              y={y - 6}
                              fill="#0f172a"
                              fontSize="11"
                              fontWeight="800"
                              textAnchor="middle"
                            >
                              {t.percentage}%
                            </text>

                            <text
                              x={x + barWidth / 2}
                              y="218"
                              fill="#475569"
                              fontSize="10"
                              fontWeight="700"
                              textAnchor="middle"
                            >
                              {`Test ${idx + 1}`}
                            </text>

                            <text
                              x={x + barWidth / 2}
                              y="232"
                              fill="#94a3b8"
                              fontSize="8.5"
                              textAnchor="middle"
                            >
                              {t.date}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  <div className="perf-chart-footer">
                    <div className="perf-chart-legend">
                      <span className="perf-legend-chip green"><span className="perf-dot green" /> Strong (≥ 70%)</span>
                      <span className="perf-legend-chip amber"><span className="perf-dot amber" /> Moderate (50-69%)</span>
                      <span className="perf-legend-chip red"><span className="perf-dot red" /> Review (&lt; 50%)</span>
                    </div>
                    <span className="perf-tap-pill">Tap Any Bar to Inspect ↗</span>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ─────────────────────────────────────────────────────────────
              CHART 2: PIE / DONUT CHART — QUESTION OUTCOME DISTRIBUTION
              ───────────────────────────────────────────────────────────── */}
          {(selectedChartTab === "all" || selectedChartTab === "accuracy") && (
            <div className="perf-chart-card">
              <div className="perf-chart-card-header">
                <div>
                  <h3 className="perf-chart-title">
                    <PieChartIcon size={18} color="#059669" />
                    Pie Chart: Question Performance Distribution
                  </h3>
                  <p className="perf-chart-desc">
                    Proportion of correct, wrong, and skipped questions. <strong>Click any slice</strong> to inspect error impact.
                  </p>
                </div>
                <span className="perf-chart-tag green">Interactive Donut Chart</span>
              </div>

              <div className="perf-pie-chart-wrap">
                <div className="perf-donut-svg-container">
                  <svg className="perf-donut-svg" viewBox="0 0 200 200">
                    <circle cx="100" cy="100" r={donutRadius} fill="none" stroke="#f1f5f9" strokeWidth="24" />

                    <circle
                      cx="100"
                      cy="100"
                      r={donutRadius}
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="24"
                      strokeDasharray={`${correctStroke} ${donutCircumference - correctStroke}`}
                      strokeDashoffset="0"
                      strokeLinecap="round"
                      className="perf-donut-segment"
                      onClick={() =>
                        setActiveModal({
                          title: "Correct Answers Analysis",
                          subtitle: `${activeKpis.totalCorrect} questions answered correctly`,
                          category: "Positive Marks Source",
                          metrics: [
                            { label: "Correct Answers", value: activeKpis.totalCorrect, color: "#10b981" },
                            { label: "Accuracy Share", value: `${correctPct}%`, color: "#10b981" },
                            { label: "Marks Generated", value: `+${(activeKpis.totalCorrect * 2).toFixed(1)}`, color: "#10b981" },
                          ],
                          diagnosticText: `You scored correctly on ${activeKpis.totalCorrect} questions (${correctPct}% of evaluated questions). These correct hits are your core score drivers.`,
                          recommendation: "Maintain your structured preparation in high-accuracy subjects to defend these marks.",
                        })
                      }
                    />

                    <circle
                      cx="100"
                      cy="100"
                      r={donutRadius}
                      fill="none"
                      stroke="#ef4444"
                      strokeWidth="24"
                      strokeDasharray={`${incorrectStroke} ${donutCircumference - incorrectStroke}`}
                      strokeDashoffset={-correctStroke}
                      strokeLinecap="round"
                      className="perf-donut-segment"
                      onClick={() =>
                        setActiveModal({
                          title: "Incorrect Answers & Penalty Leakage",
                          subtitle: `${activeKpis.totalIncorrect} incorrect attempts recorded`,
                          category: "Negative Marks Drain",
                          metrics: [
                            { label: "Incorrect Answers", value: activeKpis.totalIncorrect, color: "#ef4444" },
                            { label: "Error Share", value: `${incorrectPct}%`, color: "#ef4444" },
                            { label: "Marks Deducted", value: `-${activeKpis.negativeMarksLost > 0 ? activeKpis.negativeMarksLost : "4.0"}`, color: "#ef4444" },
                          ],
                          diagnosticText: `Incorrect answers resulted in penalty mark loss of -${activeKpis.negativeMarksLost > 0 ? activeKpis.negativeMarksLost : "4.0"} marks across tests.`,
                          recommendation: "Skip doubtful 50/50 questions to protect your earned points from negative mark deductions.",
                        })
                      }
                    />

                    <circle
                      cx="100"
                      cy="100"
                      r={donutRadius}
                      fill="none"
                      stroke="#cbd5e1"
                      strokeWidth="24"
                      strokeDasharray={`${skippedStroke} ${donutCircumference - skippedStroke}`}
                      strokeDashoffset={-(correctStroke + incorrectStroke)}
                      strokeLinecap="round"
                      className="perf-donut-segment"
                      onClick={() =>
                        setActiveModal({
                          title: "Skipped / Unattempted Questions",
                          subtitle: `${activeKpis.totalUnattempted} questions strategically passed`,
                          category: "Score Preservation",
                          metrics: [
                            { label: "Skipped Questions", value: activeKpis.totalUnattempted },
                            { label: "Unattempted Share", value: `${skippedPct}%` },
                            { label: "Penalty Saved", value: `+${(activeKpis.totalUnattempted * 0.5).toFixed(1)} Marks Protected`, color: "#059669" },
                          ],
                          diagnosticText: `Skipping unconfident questions prevented penalty deductions, successfully safeguarding your earned marks.`,
                          recommendation: "Disciplined skipping is a hallmark of top competitive exam rankers.",
                        })
                      }
                    />

                    <text x="100" y="93" fill="#0f172a" fontSize="22" fontWeight="800" textAnchor="middle">
                      {activeKpis.overallAccuracy}%
                    </text>
                    <text x="100" y="112" fill="#64748b" fontSize="10.5" fontWeight="700" textAnchor="middle">
                      ACCURACY
                    </text>
                  </svg>
                </div>

                {/* Pie Chart Clickable Interactive Legend */}
                <div className="perf-donut-legend-col">
                  <div
                    className="perf-pie-legend-card perf-clickable-card"
                    onClick={() =>
                      setActiveModal({
                        title: "Correct Answers Diagnostic",
                        subtitle: `${activeKpis.totalCorrect} questions correctly answered`,
                        category: "Positive Marks",
                        metrics: [
                          { label: "Correct Answers", value: activeKpis.totalCorrect, color: "#10b981" },
                          { label: "Share of Total", value: `${correctPct}%`, color: "#10b981" },
                        ],
                        diagnosticText: "Strong question resolution in high-confidence areas.",
                        recommendation: "Continue disciplined revision to maintain speed.",
                      })
                    }
                  >
                    <div className="perf-pie-legend-row">
                      <span className="perf-pie-badge green" />
                      <strong>Correct Answers</strong>
                      <span className="perf-pie-val" style={{ color: "#10b981" }}>{correctPct}%</span>
                    </div>
                    <span className="perf-pie-sub">{activeKpis.totalCorrect} questions correctly answered</span>
                  </div>

                  <div
                    className="perf-pie-legend-card perf-clickable-card"
                    onClick={() =>
                      setActiveModal({
                        title: "Incorrect Answers Diagnostic",
                        subtitle: `${activeKpis.totalIncorrect} wrong attempts causing penalty`,
                        category: "Negative Marks Drain",
                        metrics: [
                          { label: "Wrong Answers", value: activeKpis.totalIncorrect, color: "#ef4444" },
                          { label: "Penalty Deducted", value: `-${activeKpis.negativeMarksLost > 0 ? activeKpis.negativeMarksLost : "4.0"}`, color: "#ef4444" },
                        ],
                        diagnosticText: "Marks were deducted from your total score due to inaccurate attempts.",
                        recommendation: "Avoid low-confidence attempts to instantly preserve marks.",
                      })
                    }
                  >
                    <div className="perf-pie-legend-row">
                      <span className="perf-pie-badge red" />
                      <strong>Incorrect (Penalty)</strong>
                      <span className="perf-pie-val" style={{ color: "#ef4444" }}>{incorrectPct}%</span>
                    </div>
                    <span className="perf-pie-sub">{activeKpis.totalIncorrect} questions (-{activeKpis.negativeMarksLost || "4.0"} marks)</span>
                  </div>

                  <div
                    className="perf-pie-legend-card perf-clickable-card"
                    onClick={() =>
                      setActiveModal({
                        title: "Skipped Questions Strategy",
                        subtitle: `${activeKpis.totalUnattempted} questions left unattempted`,
                        category: "Score Preservation",
                        metrics: [
                          { label: "Skipped Questions", value: activeKpis.totalUnattempted },
                          { label: "Protected Marks", value: `+${(activeKpis.totalUnattempted * 0.5).toFixed(1)} Protected`, color: "#059669" },
                        ],
                        diagnosticText: "Disciplined skipping prevented penalty deductions.",
                        recommendation: "Smart question selection increases your overall percentile.",
                      })
                    }
                  >
                    <div className="perf-pie-legend-row">
                      <span className="perf-pie-badge gray" />
                      <strong>Skipped / Unattempted</strong>
                      <span className="perf-pie-val" style={{ color: "#64748b" }}>{skippedPct}%</span>
                    </div>
                    <span className="perf-pie-sub">{activeKpis.totalUnattempted} questions skipped safely</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ─────────────────────────────────────────────────────────────
              CHART 3: BAR GRAPH — SUBJECT & SECTION MASTERY COMPARISON
              ───────────────────────────────────────────────────────────── */}
          {(selectedChartTab === "all" || selectedChartTab === "subjects") && (
            <div className="perf-chart-card">
              <div className="perf-chart-card-header">
                <div>
                  <h3 className="perf-chart-title">
                    <LayersIcon size={18} color="#7c3aed" />
                    Bar Graph: Subject & Section Mastery Comparison
                  </h3>
                  <p className="perf-chart-desc">
                    Comparing performance across subjects. <strong>Click any subject bar</strong> to inspect topic-level diagnostics.
                  </p>
                </div>
                <span className="perf-chart-tag purple">Subject Bar Graph</span>
              </div>

              {filteredSubjects.length === 0 ? (
                <div className="perf-chart-empty-state">
                  <AlertTriangleIcon size={24} color="#f59e0b" />
                  <h4>No subjects match your filter criteria</h4>
                  <p>Try clearing your search query or selecting "All Subjects" to view results.</p>
                  <button type="button" className="perf-btn-reset-filters inline" onClick={handleResetFilters}>
                    <XIcon size={12} /> Reset All Filters
                  </button>
                </div>
              ) : (
                <div className="perf-subj-bars-list">
                  {filteredSubjects.map((s, idx) => {
                    const score = Math.round(s.overallPercentage);
                    const acc = Math.round(s.accuracy);
                    const isWeak = score < 50;
                    const isMod = score >= 50 && score < 70;
                    const barColor = isWeak ? "#ef4444" : isMod ? "#f59e0b" : "#10b981";
                    const statusLabel = isWeak ? "Needs Review" : isMod ? "Moderate" : "Strong Mastery";

                    return (
                      <div
                        key={s.subject || idx}
                        className="perf-subj-bar-item perf-clickable-card"
                        onClick={() =>
                          setActiveModal({
                            title: s.subject,
                            subtitle: `Performance diagnostic for ${s.subject}`,
                            category: "Subject Diagnostic Report",
                            metrics: [
                              { label: "Mastery Score", value: `${score}%`, color: barColor },
                              { label: "Accuracy", value: `${acc}%`, color: "#059669" },
                              { label: "Total Questions", value: s.totalQuestions },
                              { label: "Correct Answers", value: s.correctCount, color: "#10b981" },
                              { label: "Wrong Answers", value: s.incorrectCount, color: "#ef4444" },
                              { label: "Penalty Deducted", value: `-${s.negativeMarksLost ?? 2.5} Marks`, color: "#ef4444" },
                            ],
                            diagnosticText: isWeak
                              ? `${s.subject} scored at ${score}%, which is currently below the 50% cutoff benchmark. This is an urgent area for score uplift.`
                              : isMod
                              ? `${s.subject} scored at ${score}%. Good foundation, but incorrect responses in advanced questions are dampening your score.`
                              : `${s.subject} scored at ${score}%, representing strong conceptual clarity and high execution accuracy.`,
                            recommendation: isWeak
                              ? "Focus on fundamental concepts and review past test errors for this subject before attempting new mocks."
                              : isMod
                              ? "Target high-frequency question patterns and practice elimination techniques to cross the 70% threshold."
                              : "Maintain consistent revision intervals to retain this high level of mastery.",
                          })
                        }
                        title={`Click to inspect ${s.subject} diagnostics`}
                      >
                        <div className="perf-subj-bar-label-row">
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <strong className="perf-subj-bar-name">{s.subject}</strong>
                            <span className={`perf-subj-status-badge ${isWeak ? "weak" : isMod ? "average" : "strong"}`}>
                              {statusLabel}
                            </span>
                          </div>
                          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                            <span className="perf-subj-bar-val" style={{ color: barColor }}>{score}%</span>
                            <span className="perf-card-inspect-pill">Inspect ↗</span>
                          </div>
                        </div>

                        <div className="perf-subj-bar-track">
                          <div
                            className="perf-subj-bar-fill"
                            style={{
                              width: `${Math.min(100, Math.max(8, score))}%`,
                              background: barColor,
                            }}
                          />
                        </div>

                        <div className="perf-subj-bar-meta-row">
                          <span>Accuracy: <strong>{acc}%</strong></span>
                          <span>{s.correctCount} Correct • {s.incorrectCount} Wrong • {s.totalQuestions} Questions</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────
          CLICKABLE DRILLDOWN MODAL (EASY TO UNDERSTAND)
          ───────────────────────────────────────────────────────────────── */}
      {activeModal && (
        <div className="perf-detail-modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="perf-detail-modal" onClick={(e) => e.stopPropagation()}>
            <div className="perf-modal-header">
              <div>
                <span className="perf-modal-badge">{activeModal.category}</span>
                <h3 className="perf-modal-title">{activeModal.title}</h3>
                <p className="perf-modal-sub">{activeModal.subtitle}</p>
              </div>
              <button
                type="button"
                className="perf-modal-close-btn"
                onClick={() => setActiveModal(null)}
                title="Close modal"
              >
                <XIcon size={14} />
              </button>
            </div>

            <div className="perf-modal-body">
              {/* Metrics Grid */}
              <div className="perf-modal-stat-strip">
                {activeModal.metrics.map((m, mIdx) => (
                  <div key={mIdx} className="perf-modal-stat-box">
                    <span className="perf-stat-lbl">{m.label}</span>
                    <strong className="perf-stat-val" style={{ color: m.color || "#0f172a" }}>
                      {m.value}
                    </strong>
                  </div>
                ))}
              </div>

              {/* Diagnostic Box */}
              <div className="perf-modal-diagnostic-tip">
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, color: "#1e293b" }}>
                  <BarChartIcon size={15} color="#2563eb" />
                  <span>Diagnostic Findings:</span>
                </div>
                <p style={{ margin: "6px 0 0", fontSize: "13.5px", lineHeight: "1.5", color: "#334155" }}>
                  {activeModal.diagnosticText}
                </p>
              </div>

              {/* Recommendation Box */}
              <div className="perf-modal-rec-box">
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, color: "#065f46" }}>
                  <TargetIcon size={15} color="#059669" />
                  <span>Actionable Strategy to Score Higher:</span>
                </div>
                <p style={{ margin: "6px 0 0", fontSize: "13px", lineHeight: "1.5", color: "#065f46" }}>
                  {activeModal.recommendation}
                </p>
              </div>
            </div>

            <div className="perf-modal-footer">
              <button
                type="button"
                className="perf-modal-done-btn"
                onClick={() => setActiveModal(null)}
              >
                Close Diagnostic
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PerformanceHeatmap;
