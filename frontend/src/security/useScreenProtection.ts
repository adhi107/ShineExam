/** Protect content and report capture shortcuts delivered to the current page. */

import { useState, useEffect, useRef, useCallback } from 'react';

export interface ScreenProtectionState {
  isPageHidden: boolean;
  isScreenSharing: boolean;
  isPrintScreenAttempted: boolean;
  lockRemainingSeconds: number;
  isWindowBlurred: boolean;
  unlockScreenshotBlock: () => void;
}

interface UseScreenProtectionOptions {
  blockCopy?: boolean;
  blockContextMenu?: boolean;
  blockDrag?: boolean;
  flashOnPrintScreen?: boolean;
  enableCaptureProtection?: boolean;
  screenshotLockDurationSec?: number;
  /** Enable window blur / focus-loss detection (default: true) */
  enableBlurDetection?: boolean;
  /** Block MediaRecorder API (screen recording via browser APIs) */
  blockMediaRecorder?: boolean;
  onScreenShareStart?: () => void;
  onScreenShareStop?: () => void;
  onPageHide?: () => void;
  onPageShow?: () => void;
  onPrintScreenAttempt?: () => void;
}

const reportedDisplayTracks = new WeakSet<MediaStreamTrack>();

function isLiveDisplayTrack(track: MediaStreamTrack) {
  const { displaySurface: surface } = track.getSettings() as MediaTrackSettings & { displaySurface?: string };
  return track.readyState === 'live' && (surface === 'browser' || surface === 'window' || surface === 'monitor');
}

function reportDisplayTracks(tracks: MediaStreamTrack[], onCapture?: () => void) {
  if (!onCapture || !tracks.some(track => !reportedDisplayTracks.has(track))) return;
  tracks.forEach(track => reportedDisplayTracks.add(track));
  onCapture();
}

/** Flash a solid black overlay for `ms` milliseconds to dirty the captured frame. */
function flashBlackOverlay(ms = 800): void {
  const existing = document.getElementById('shine-prtsc-flash');
  if (existing) return;

  const overlay = document.createElement('div');
  overlay.id = 'shine-prtsc-flash';
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'width:100vw',
    'height:100vh',
    'z-index:2147483647',
    'background:#000000',
    'pointer-events:none',
    'opacity:1',
    'transition:opacity 0.2s ease',
  ].join(';');
  document.body.appendChild(overlay);

  setTimeout(() => {
    overlay.style.opacity = '0';
    setTimeout(() => overlay.remove(), 250);
  }, ms);
}

export function useScreenProtection(
  options: UseScreenProtectionOptions = {}
): ScreenProtectionState {
  const {
    blockCopy = true,
    blockContextMenu = true,
    blockDrag = true,
    flashOnPrintScreen = true,
    enableCaptureProtection = true,
    screenshotLockDurationSec = 300,
    enableBlurDetection = true,   // ← Default ON for protected modules
    blockMediaRecorder = true,
    onScreenShareStart,
    onScreenShareStop,
    onPageHide,
    onPageShow,
    onPrintScreenAttempt,
  } = options;

  const [isPageHidden, setIsPageHidden] = useState<boolean>(
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [isScreenSharing, setIsScreenSharing] = useState<boolean>(false);
  const [isPrintScreenAttempted, setIsPrintScreenAttempted] = useState<boolean>(false);
  const [lockRemainingSeconds, setLockRemainingSeconds] = useState<number>(0);
  const [isWindowBlurred, setIsWindowBlurred] = useState<boolean>(false);

  const streamTrackerRef = useRef<MediaStream | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Prevent double-firing violation callbacks from keydown+keyup of same key event
  const lastViolationCallRef = useRef<number>(0);

  const unlockScreenshotBlock = useCallback(() => {
    setIsPrintScreenAttempted(false);
    setIsWindowBlurred(false);
    setLockRemainingSeconds(0);
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  }, []);

  const isInputTarget = (target: EventTarget | null): boolean => {
    if (!target) return false;
    const el = target as HTMLElement;
    return (
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el.isContentEditable
    );
  };

  const preventCopy = useCallback((e: Event) => {
    if (isInputTarget(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const preventDrag = useCallback((e: Event) => {
    if (isInputTarget(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const preventContextMenu = useCallback((e: MouseEvent) => {
    if (isInputTarget(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  }, []);

  // ── PrintScreen / Screenshot Detection ──────────────────────────────────
  const handlePrintScreenDetected = useCallback(() => {
    if (flashOnPrintScreen) flashBlackOverlay(800);

    setIsPrintScreenAttempted(true);
    setLockRemainingSeconds(screenshotLockDurationSec);

    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);

    let remaining = screenshotLockDurationSec;
    countdownIntervalRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
        setIsPrintScreenAttempted(false);
        setLockRemainingSeconds(0);
      } else {
        setLockRemainingSeconds(remaining);
      }
    }, 1000);

    // Only call onPrintScreenAttempt once per 2 seconds to prevent keydown+keyup double-trigger
    const now = Date.now();
    if (now - lastViolationCallRef.current > 2000) {
      lastViolationCallRef.current = now;
      onPrintScreenAttempt?.();
    }
  }, [flashOnPrintScreen, screenshotLockDurationSec, onPrintScreenAttempt]);

  // ── Page Visibility change ──────────────────────────────────────────────
  useEffect(() => {
    const onVisibilityChange = () => {
      const hidden = document.hidden;
      setIsPageHidden(hidden);
      if (hidden) {
        onPageHide?.();
      } else {
        setIsWindowBlurred(false);
        onPageShow?.();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [onPageHide, onPageShow]);

  // ── Window blur/focus ──────────────────────────────────────────────────
  useEffect(() => {
    const onBlur = () => {
      if (!enableBlurDetection) return;
      // Do not treat focus shift to embedded iframe or when document has focus
      setTimeout(() => {
        if (typeof document !== 'undefined' && (document.hasFocus?.() || (document.activeElement && document.activeElement.tagName === 'IFRAME'))) {
          return;
        }
        setIsWindowBlurred(true);

      }, 100);
    };
    const onFocus = () => {
      setIsWindowBlurred(false);
    };
    window.addEventListener('blur', onBlur, { capture: true });
    window.addEventListener('focus', onFocus, { capture: true });
    return () => {
      window.removeEventListener('blur', onBlur, { capture: true });
      window.removeEventListener('focus', onFocus, { capture: true });
    };
  }, [enableBlurDetection]);

  // ── Print event protection ──────────────────────────────────────────────
  // NOTE: beforeprint is skipped intentionally — some browsers fire it during
  // form submission network transitions which creates false positives.
  // Ctrl+P is already caught in the keyboard handler above.

  // ── Copy / drag / context-menu listeners ─────────────────────────────────
  useEffect(() => {
    if (blockCopy) {
      document.addEventListener('copy', preventCopy, { capture: true });
      document.addEventListener('cut', preventCopy, { capture: true });
    }
    if (blockDrag) {
      document.addEventListener('dragstart', preventDrag, { capture: true });
    }
    if (blockContextMenu) {
      document.addEventListener('contextmenu', preventContextMenu, { capture: true });
    }
    return () => {
      document.removeEventListener('copy', preventCopy, { capture: true });
      document.removeEventListener('cut', preventCopy, { capture: true });
      document.removeEventListener('dragstart', preventDrag, { capture: true });
      document.removeEventListener('contextmenu', preventContextMenu, { capture: true });
    };
  }, [blockCopy, blockContextMenu, blockDrag, preventCopy, preventDrag, preventContextMenu]);

  useEffect(() => {
    if (!enableCaptureProtection) return;
    let printScreenDown = false;
    const handleKey = (event: KeyboardEvent) => {
      if (!event.isTrusted || event.repeat || document.hidden || !document.hasFocus()) return;
      const key = event.key.toLowerCase();
      const printScreen = event.code === "PrintScreen" || key === "printscreen" || key === "snapshot";
      const snippingTool = event.metaKey && event.shiftKey && event.code === "KeyS";
      const macCapture = event.metaKey && event.shiftKey && /^Digit[3456]$/.test(event.code);
      const print = (event.ctrlKey || event.metaKey) && key === "p";
      if (event.type === "keyup" && !printScreen) return;
      if (printScreen && event.type === "keyup" && printScreenDown) {
        printScreenDown = false;
        return;
      }
      if (printScreen && event.type === "keydown") printScreenDown = true;
      if (!(printScreen || snippingTool || macCapture || print)) return;
      event.preventDefault();
      event.stopPropagation();
      if (print) {
        if (flashOnPrintScreen) flashBlackOverlay();
      } else {
        handlePrintScreenDetected();
      }
    };

    window.addEventListener("keydown", handleKey, true);
    window.addEventListener("keyup", handleKey, true);
    return () => {
      window.removeEventListener("keydown", handleKey, true);
      window.removeEventListener("keyup", handleKey, true);
    };
  }, [enableCaptureProtection, flashOnPrintScreen, handlePrintScreenDetected]);

  // ── Screen Sharing Detection via MediaDevices ────────────────────────────
  useEffect(() => {
    if (!enableCaptureProtection || !navigator.mediaDevices) return;

    const originalGetDisplayMedia = navigator.mediaDevices.getDisplayMedia;

    if (!originalGetDisplayMedia) return;

    let disposed = false;
    const guardedGetDisplayMedia = async (
      constraints?: DisplayMediaStreamOptions
    ): Promise<MediaStream> => {
      const startedInPage = !document.hidden && document.hasFocus();
      const stream = await originalGetDisplayMedia.call(navigator.mediaDevices, constraints);
      const displayTracks = stream.getVideoTracks().filter(isLiveDisplayTrack);
      if (disposed || !startedInPage || document.hidden || !displayTracks.length) return stream;
      streamTrackerRef.current = stream;
      setIsScreenSharing(true);
      reportDisplayTracks(displayTracks, onScreenShareStart);

      stream.getTracks().forEach((track) => {
        track.addEventListener('ended', () => {
          const allEnded = stream.getTracks().every((t) => t.readyState === 'ended');
          if (allEnded) {
            streamTrackerRef.current = null;
            setIsScreenSharing(false);
            onScreenShareStop?.();
          }
        });
      });

      return stream;
    };

    navigator.mediaDevices.getDisplayMedia = guardedGetDisplayMedia;
    return () => {
      disposed = true;
      if (navigator.mediaDevices.getDisplayMedia === guardedGetDisplayMedia) {
        navigator.mediaDevices.getDisplayMedia = originalGetDisplayMedia;
      }
      streamTrackerRef.current?.getTracks().forEach((t) => t.stop());
      streamTrackerRef.current = null;
    };
  }, [enableCaptureProtection, onScreenShareStart, onScreenShareStop]);

  // ── MediaRecorder API Interception (screen recording detection) ──────────
  useEffect(() => {
    if (!blockMediaRecorder) return;
    if (typeof window === 'undefined' || !(window as any).MediaRecorder) return;

    const OriginalMediaRecorder = (window as any).MediaRecorder as typeof MediaRecorder;

    class PatchedMediaRecorder extends OriginalMediaRecorder {
      constructor(stream: MediaStream, options?: MediaRecorderOptions) {
        super(stream, options);
        const displayTracks = stream.getVideoTracks().filter(isLiveDisplayTrack);
        if (displayTracks.length) {
          if (!document.hidden && document.hasFocus()) reportDisplayTracks(displayTracks, onScreenShareStart);
          displayTracks.forEach(track => track.stop());
          setIsScreenSharing(false);
          throw new DOMException('Screen recording is disabled for protected content', 'NotAllowedError');
        }
      }
    }

    try {
      (window as any).MediaRecorder = PatchedMediaRecorder;
    } catch {
      // Some browsers don't allow MediaRecorder override — silent fail
    }

    return () => {
      try {
        (window as any).MediaRecorder = OriginalMediaRecorder;
      } catch {}
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockMediaRecorder, onScreenShareStart]);

  // ── Cleanup ───────────────────────────────────────────────────────────────
  useEffect(() => {
    return () => {
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
      document.getElementById('shine-prtsc-flash')?.remove();
    };
  }, []);

  return {
    isPageHidden,
    isScreenSharing,
    isPrintScreenAttempted,
    lockRemainingSeconds,
    isWindowBlurred,
    unlockScreenshotBlock,
  };
}
