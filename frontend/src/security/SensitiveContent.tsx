/**
 * SensitiveContent
 * ─────────────────
 * Full-protection wrapper:
 * Reports screenshot shortcuts and browser recording in protected student content.
 *  1. Checks if current module is enabled in screenshotProtectedModules.
 *  2. Calls backend /security/violation/block.
 *  3. Shows a warning or suspension according to the server's policy decision.
 */

import React, { useRef, useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useScreenProtection } from './useScreenProtection';
import { useVideoOverlayProtection } from './useVideoOverlayProtection';
import { useSecurityContext } from './SecurityContext';
import DynamicWatermark from './DynamicWatermark';
import { apiGet, buildUrl, getAuthHeaders } from '../services/api';
import './security.css';

export type ProtectedModuleType = 'exam' | 'results' | 'documents' | 'classes' | 'dashboard';

interface SensitiveContentProps {
  children: React.ReactNode;
  userId?: string;
  module?: ProtectedModuleType;
  showWatermark?: boolean;
  watermarkColor?: string;
  watermarkCustomText?: string;
  watermarkOpacity?: number;
  watermarkIsBold?: boolean;
  hideOnTabSwitch?: boolean;
  blurOnTabSwitch?: boolean;
  shieldOnScreenShare?: boolean;
  /** Hide content when browser window loses focus (default: true) */
  hideOnWindowBlur?: boolean;
  /** Enable the GPU video overlay trick (default: true) */
  enableVideoOverlay?: boolean;
  className?: string;
  shieldMessage?: string;
  /** Exempt violations during exam submission phase */
  exemptOnSubmit?: boolean;
}

interface ViolationResult {
  blocked: boolean;
  warned: boolean;
  message: string;
}

type CaptureSignal = 'screenshot_shortcut' | 'recording_detected';

const SensitiveContent: React.FC<SensitiveContentProps> = ({
  children,
  userId: userIdProp,
  module = 'exam',
  showWatermark = true,
  watermarkColor,
  watermarkCustomText,
  watermarkOpacity,
  watermarkIsBold = true,
  hideOnTabSwitch = true,
  blurOnTabSwitch = false,
  shieldOnScreenShare = true,
  hideOnWindowBlur = false,
  enableVideoOverlay = false,
  className = '',
  shieldMessage = 'Content is hidden while switching tabs. Return to this tab to resume.',
  exemptOnSubmit = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { userId: ctxUserId, profile, clearSession } = useSecurityContext();
  const userId = userIdProp || ctxUserId || (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('userId') || '' : '');

  // === Dynamic Module Protection Status ===
  const [protectedByPolicy, setProtectedByPolicy] = useState(true);
  const [preventRecording, setPreventRecording] = useState(true);
  const isStudent = profile?.role === 'answerer';
  const isModuleProtected = isStudent && protectedByPolicy;
  const [policyLoaded, setPolicyLoaded] = useState(false);
  const [reportError, setReportError] = useState(false);
  const [suspension, setSuspension] = useState('');

  // === Warning state (grace period — threshold not reached yet) ===
  const [warning, setWarning] = useState('');

  // Track in-flight calls to avoid duplicate rapid triggers
  const violationInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    window.ShineAndroid?.setSensitive(isModuleProtected);
    return () => window.ShineAndroid?.setSensitive(false);
  }, [isModuleProtected]);

  useEffect(() => {
    if (!isStudent) return;
    let disposed = false;
    setPolicyLoaded(false);
    const loadPolicy = async () => {
      try {
        const policy = await apiGet<{ screenshotProtectedModules: string[]; blockOnScreenRecord?: boolean }>('/public/security/config', { bypassCache: true });
        if (disposed) return;
        setProtectedByPolicy(policy.screenshotProtectedModules.includes(module));
        setPreventRecording(policy.blockOnScreenRecord !== false);
        setPolicyLoaded(true);
      } catch {
        if (!disposed) setPolicyLoaded(false);
      }
    };
    void loadPolicy();
    return () => { disposed = true; };
  }, [isStudent, module, profile?.sessionId]);

  const reportCapture = useCallback(async (reason: CaptureSignal): Promise<ViolationResult | null> => {
    if (profile?.role !== 'answerer' || !profile.sessionId) return null;
    try {
      const response = await fetch(buildUrl('/security/violation/block'), {
        method: 'POST',
        credentials: 'include',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason, module, sessionId: profile.sessionId, eventId: window.crypto?.randomUUID?.(),
        }),
        keepalive: true,
      });
      const result = await response.json();
      if (response.ok) return result as ViolationResult;
    } catch {
      return null;
    }
    return null;
  }, [module, profile]);

  const triggerViolation = useCallback(async (reason: CaptureSignal) => {
    // Exempt if user is submitting the exam
    if (exemptOnSubmit) return;

    // If this module is not in the protected list, bypass
    if (!isModuleProtected || !policyLoaded || document.hidden) return;
    if (reason === 'screenshot_shortcut' && !document.hasFocus()) return;

    // Avoid duplicate rapid calls
    if (violationInFlightRef.current || suspension) return;
    violationInFlightRef.current = true;
    setReportError(false);

    try {
      const result = await reportCapture(reason);
      if (result?.blocked) {
        setSuspension(result.message || 'Your account is suspended. Contact your administrator.');
      } else if (result?.warned) {
        setWarning(result.message);
        setTimeout(() => setWarning(''), 8000);
      } else if (!result) {
        setReportError(true);
      }
    } finally {
      setTimeout(() => { violationInFlightRef.current = false; }, 2000);
    }
  }, [exemptOnSubmit, isModuleProtected, policyLoaded, reportCapture, suspension]);

  const reportScreenshot = useCallback(() => { void triggerViolation('screenshot_shortcut'); }, [triggerViolation]);
  const reportRecording = useCallback(() => { void triggerViolation('recording_detected'); }, [triggerViolation]);

  const {
    isPageHidden,
    isScreenSharing,
    isWindowBlurred,
  } = useScreenProtection({
    enableCaptureProtection: isModuleProtected && !exemptOnSubmit,
    blockCopy: isModuleProtected && !exemptOnSubmit,
    blockContextMenu: isModuleProtected && !exemptOnSubmit,
    blockDrag: isModuleProtected && !exemptOnSubmit,
    flashOnPrintScreen: isModuleProtected && !exemptOnSubmit,
    // Enable blur detection only when the module is actively protected
    enableBlurDetection: isModuleProtected && !exemptOnSubmit,
    // Block MediaRecorder-based screen recording
    blockMediaRecorder: isModuleProtected && preventRecording && !exemptOnSubmit,
    onPrintScreenAttempt: reportScreenshot,
    onScreenShareStart: policyLoaded ? reportRecording : undefined,
  });

  // Hardware GPU video overlay
  useVideoOverlayProtection(enableVideoOverlay && isModuleProtected && !exemptOnSubmit);

  const shouldShieldShare = isModuleProtected && shieldOnScreenShare && isScreenSharing;
  const shouldHideTab     = isModuleProtected && hideOnTabSwitch && isPageHidden && !blurOnTabSwitch;
  const shouldBlurTab     = isModuleProtected && blurOnTabSwitch && isPageHidden;
  const shouldHideBlur    = isModuleProtected && hideOnWindowBlur && isWindowBlurred;

  const [userDismissedShield, setUserDismissedShield] = useState<boolean>(false);

  useEffect(() => {
    if (!isPageHidden && !isWindowBlurred && !isScreenSharing) {
      setUserDismissedShield(false);
    }
  }, [isPageHidden, isWindowBlurred, isScreenSharing]);

  const isTemporarilyShielded = !userDismissedShield && (shouldShieldShare || shouldHideTab || shouldHideBlur);
  const isShielded = Boolean(suspension) || isTemporarilyShielded;
  const isBlurred = shouldBlurTab && !isShielded;

  const wrapperClasses = [
    'shine-sensitive-content',
    isBlurred ? 'shine-sensitive-content--blurred' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={containerRef}
      className={wrapperClasses}
      data-capture-protected={isModuleProtected}
      onCopy={(e) => {
        if (!isModuleProtected) return;
        const t = e.target as HTMLElement;
        if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.isContentEditable) return;
        e.preventDefault();
      }}
      onCut={(e) => {
        if (!isModuleProtected) return;
        const t = e.target as HTMLElement;
        if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.isContentEditable) return;
        e.preventDefault();
      }}
      onDragStart={(e) => {
        if (!isModuleProtected) return;
        const t = e.target as HTMLElement;
        if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.isContentEditable) return;
        e.preventDefault();
      }}
      onContextMenu={(e) => {
        if (!isModuleProtected) return;
        const t = e.target as HTMLElement;
        if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.isContentEditable) return;
        e.preventDefault();
      }}
    >
      {/* ── Protected content (preserved in memory with display hidden when shielded to prevent state destruction and blank screens on resume) ── */}
      <div style={isShielded ? { display: 'none' } : undefined}>
        {children}
      </div>

      {/* ── Anti-capture GPU compositing overlay ── */}
      {!isShielded && isModuleProtected && (
        <div className="shine-anti-capture-layer" aria-hidden="true" />
      )}

      {reportError && <p className="shine-capture-report-error" role="status">The capture report could not be saved. Check your connection.</p>}
      {!suspension && warning && (
        <div className="shine-violation-warning-banner" role="alert">
          <div className="shine-violation-warning-inner">
            <div className="shine-violation-warning-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
              </svg>
            </div>
            <div className="shine-violation-warning-text">
              <strong>Capture warning</strong>
              <span>{warning}</span>
            </div>
            <button
              type="button"
              className="shine-violation-warning-close"
              onClick={() => setWarning('')}
              aria-label="Dismiss warning"
            >
              &#x2715;
            </button>
          </div>
        </div>
      )}

      {suspension && (
        <div className="shine-screen-shield shine-screen-suspended-backdrop" role="alert">
          <div className="shine-screen-shield__inner shine-suspended-modal-card">
            <h2 className="shine-suspended-title">Account Suspended</h2>
            <p className="shine-suspended-highlight-msg">{suspension}</p>
            <button type="button" className="shine-shield-unlock-btn" onClick={() => {
              clearSession();
              sessionStorage.removeItem('userId');
              sessionStorage.removeItem('role');
              navigate('/login', { replace: true });
            }}>Exit to Login</button>
          </div>
        </div>
      )}

      {/* ── TEMPORARY TAB-AWAY / WINDOW-BLUR PAUSE SHIELD (Non-blocking) ── */}
      {!suspension && isTemporarilyShielded && (
        <div
          className="shine-screen-shield shine-temporary-pause-backdrop"
          role="alert"
        >
          <div className="shine-screen-shield__inner shine-temporary-shield-card">
            {/* Shield icon with pulse */}
            <div className="shine-temporary-shield-icon" aria-hidden="true">
              <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              </svg>
            </div>

            <h3 className="shine-temporary-title">Exam Paused</h3>

            {/* Resume context info extracted from shieldMessage */}
            {shieldMessage ? (
              <div className="shine-resume-info-box">
                <p className="shine-resume-info-text">{shieldMessage}</p>
              </div>
            ) : (
              <p className="shine-temporary-msg">
                Your exam is protected. Return to this tab to resume where you left off.
              </p>
            )}

            {/* Live pulse indicator */}
            <div className="shine-resume-pulse-row" aria-hidden="true">
              <span className="shine-pulse-dot" />
              <span style={{ fontSize: '0.78rem', color: '#7dd3fc', fontWeight: 600 }}>
                Timer paused — your answers are saved
              </span>
            </div>

            {/* Resume CTA */}
            <button
              type="button"
              className="shine-shield-unlock-btn shine-resume-btn"
              onClick={(e) => {
                e.stopPropagation();
                setUserDismissedShield(true);
                try {
                  window.focus();
                } catch {}
              }}
            >
              ▶ Resume Exam
            </button>

            <p className="shine-resume-hint">
              Tap anywhere or press Resume to continue
            </p>
          </div>
        </div>
      )}

      {/* ── Dynamic watermark (rendered if enabled; DynamicWatermark checks admin config) ── */}
      {showWatermark && (
        <DynamicWatermark
          module={module as any}
          userId={userId}
          color={watermarkColor}
          customText={watermarkCustomText}
          opacity={watermarkOpacity}
          isBold={watermarkIsBold}
        />
      )}
    </div>
  );
};

export default SensitiveContent;
