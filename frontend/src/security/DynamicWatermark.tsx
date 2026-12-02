import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useSecurityContext } from './SecurityContext';
import { buildUrl } from '../services/api';
import './security.css';

export type WatermarkModuleType = 'exam' | 'results' | 'documents' | 'classes' | 'dashboard' | 'general';

export interface DynamicWatermarkProps {
  /** Which module this watermark is in — used to check admin module-wise controls */
  module?: WatermarkModuleType;
  /** Legacy display hint. Authenticated identity is read from context. */
  userId?: string;
  /** Legacy display hint. Tenant branding is read from context. */
  orgName?: string;
  /** Custom headline or watermark text (e.g. "CONFIDENTIAL SOLUTION REPORT") */
  customText?: string;
  /** Bold color string (e.g. "#dc2626", "#2563eb", "#7c3aed", etc.); default "#1a1a2e" */
  color?: string;
  /** Font weight bolding (true = 800/900 ultra bold, false = 600 bold) */
  isBold?: boolean;
  /** Opacity 0–1; default 0.18 */
  opacity?: number;
  /** Include candidate name/userId */
  includeCandidate?: boolean;
  /** Include live date and timestamp */
  includeTimestamp?: boolean;
  /** Include session code */
  includeSession?: boolean;
  /** Redraw interval in milliseconds; default 8000 (8s) */
  intervalMs?: number;
  /** Fit the watermark to a positioned PDF or video viewer. */
  contained?: boolean;
}

interface PublicSecurityConfig {
  watermarkEnabled: boolean;
  watermarkModules: string[];
  watermarkIntervalSec: number;
  solutionReportWatermarkEnabled?: boolean;
  solutionReportWatermarkText?: string;
  solutionReportWatermarkColor?: string;
  solutionReportWatermarkOpacity?: number;
}

function drawWatermark(
  canvas: HTMLCanvasElement,
  userId: string,
  name: string,
  sessionId: string,
  orgName: string,
  customText: string,
  color: string,
  opacity: number,
  isBold: boolean,
  includeCandidate: boolean,
  includeTimestamp: boolean,
  includeSession: boolean
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Match canvas dimensions to its rendered size
  canvas.width = canvas.offsetWidth || window.innerWidth;
  canvas.height = canvas.offsetHeight || window.innerHeight;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const now = new Date();
  const dateStr = now.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const lines: string[] = [];
  
  // Clean up any legacy hardcoded brand names if a tenant organisation name exists
  let headline = (customText || '').trim();
  if (headline && orgName && (headline.toUpperCase().includes('SHINE EXAM') || headline.toUpperCase().includes('SHINE'))) {
    headline = headline.replace(/SHINE\s+EXAM/gi, orgName).replace(/SHINE/gi, orgName);
  }

  if (headline) {
    lines.push(headline.toUpperCase());
  }
  if (orgName && headline.toLowerCase() !== orgName.toLowerCase()) lines.push(orgName.toUpperCase());

  if (includeCandidate && userId) {
    if (name) lines.push(`Student: ${name}`);
    lines.push(`Student ID: ${userId}`);
  }

  if (includeTimestamp) {
    lines.push(`${dateStr} • ${timeStr}`);
  }

  if (includeSession && sessionId) {
    const shortSession = sessionId.slice(0, 8).toUpperCase();
    lines.push(`SEC-ID: ${shortSession}`);
  }

  ctx.globalAlpha = Math.max(0.04, Math.min(0.95, opacity));
  ctx.fillStyle = color || '#1a1a2e';
  const weight = isBold ? '900' : '700';

  // Scale font for short org names so they look prominent, smaller for long names
  const baseFontSize = orgName.length > 20 ? 12 : orgName.length > 12 ? 13 : 14.5;
  ctx.font = `${weight} ${baseFontSize}px "Inter", "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'center';

  // Tile width: narrower on mobile viewports for proper tiling
  const isMobile = canvas.width < 600;
  const tileW = isMobile ? 220 : 340;
  const tileH = Math.max(120, lines.length * 26 + 36);
  const angleRad = -Math.PI / 6; // -30 degrees

  // Random positional jitter (re-applied on each draw cycle)
  const jitterX = Math.floor(Math.random() * 28) - 14;
  const jitterY = Math.floor(Math.random() * 28) - 14;

  for (let y = -tileH; y < canvas.height + tileH * 2; y += tileH) {
    for (let x = -tileW; x < canvas.width + tileW * 2; x += tileW) {
      ctx.save();
      ctx.translate(x + jitterX, y + jitterY);
      ctx.rotate(angleRad);

      lines.forEach((line, idx) => {
        ctx.fillText(line, 0, idx * 18 - ((lines.length - 1) * 18) / 2);
      });

      ctx.restore();
    }
  }
}

// Module-level cache of the public security config (refreshed every 5s)
let _cachedConfig: PublicSecurityConfig | null = null;
let _lastConfigFetch = 0;
const CONFIG_CACHE_TTL_MS = 5_000; // 5 seconds — fast response to admin toggle

async function fetchSecurityConfig(): Promise<PublicSecurityConfig> {
  const now = Date.now();
  if (_cachedConfig && now - _lastConfigFetch < CONFIG_CACHE_TTL_MS) {
    return _cachedConfig;
  }
  try {
    const activeTenantId = (typeof sessionStorage !== 'undefined' ? (sessionStorage.getItem('activeTenantId') || sessionStorage.getItem('tenantId')) : null) || 'default';
    const headers: Record<string, string> = {};
    if (activeTenantId) headers['X-Tenant-Id'] = activeTenantId;

    const res = await fetch(buildUrl('/public/security/config'), {
      headers,
      credentials: 'omit',
    });
    if (res.ok) {
      const data = await res.json();
      _cachedConfig = {
        watermarkEnabled: data.watermarkEnabled !== false,
        watermarkModules: Array.isArray(data.watermarkModules) ? data.watermarkModules : ['exam', 'results', 'documents', 'classes', 'dashboard'],
        watermarkIntervalSec: typeof data.watermarkIntervalSec === 'number' ? data.watermarkIntervalSec : 8,
        solutionReportWatermarkEnabled: data.solutionReportWatermarkEnabled !== false,
        solutionReportWatermarkText: data.solutionReportWatermarkText || '',
        solutionReportWatermarkColor: data.solutionReportWatermarkColor || '#dc2626',
        solutionReportWatermarkOpacity: typeof data.solutionReportWatermarkOpacity === 'number' ? data.solutionReportWatermarkOpacity : 0.25,
      };
      _lastConfigFetch = now;
      return _cachedConfig;
    }
  } catch {
    // Backend offline — use last known config to respect admin's last known setting
  }
  // If we have a cached config (from a prior successful fetch), use it even if stale
  if (_cachedConfig) return _cachedConfig;
  // Fallback defaults
  return {
    watermarkEnabled: true,
    watermarkModules: ['exam', 'results', 'documents', 'classes', 'dashboard'],
    watermarkIntervalSec: 8,
    solutionReportWatermarkEnabled: true,
    solutionReportWatermarkText: '',
    solutionReportWatermarkColor: '#dc2626',
    solutionReportWatermarkOpacity: 0.25,
  };
}

const DynamicWatermark: React.FC<DynamicWatermarkProps> = ({
  module = 'general',
  customText = '',
  color: colorProp,
  isBold = true,
  opacity = 0.18,
  includeCandidate = true,
  includeTimestamp = true,
  includeSession = false,
  intervalMs = 8_000,
  contained = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { profile, orgName: resolvedOrgName } = useSecurityContext();

  // Admin-controlled visibility: null = pending first check, true/false = known state
  const [isWatermarkActive, setIsWatermarkActive] = useState<boolean | null>(null);

  // Fetch security config on mount and every 5s to respond to admin toggles quickly
  useEffect(() => {
    let cancelled = false;
    const loadConfig = async () => {
      const config = await fetchSecurityConfig();
      if (cancelled) return;

      // Master switch: If master watermark toggle is OFF, immediately disable
      if (!config.watermarkEnabled) {
        setIsWatermarkActive(false);
        return;
      }

      // If this is the results / solution report module, check both solutionReportWatermarkEnabled and watermarkModules
      if (module === 'results') {
        const isResultsActive =
          config.solutionReportWatermarkEnabled !== false &&
          config.watermarkModules.includes('results');
        setIsWatermarkActive(isResultsActive);
      } else if (module === 'general') {
        setIsWatermarkActive(true);
      } else {
        setIsWatermarkActive(config.watermarkModules.includes(module));
      }
    };

    // First fetch — immediately
    loadConfig();
    // Poll every 5s so admin disable takes effect within 5 seconds
    const pollInterval = setInterval(() => {
      _lastConfigFetch = 0; // force cache bypass
      loadConfig();
    }, CONFIG_CACHE_TTL_MS);

    return () => {
      cancelled = true;
      clearInterval(pollInterval);
    };
  }, [module]);

  const resolvedColor = colorProp || profile?.tenant?.watermarkColor || profile?.tenant?.primaryColor || '#1a1a2e';
  const userId = profile?.userId || '';
  const studentName = profile?.name || '';
  const sessionId = profile?.sessionId || '';
  const authorized = profile?.role === 'answerer' && profile.watermarkEnabled !== false;

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Still pending first config check — keep canvas hidden
    if (isWatermarkActive === null) return;
    if (!isWatermarkActive || !authorized) {
      // Immediately clear canvas when watermark is disabled by admin
      const ctx = canvas.getContext('2d');
      if (ctx) {
        canvas.width = canvas.offsetWidth || window.innerWidth;
        canvas.height = canvas.offsetHeight || window.innerHeight;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }
    drawWatermark(
      canvas,
      userId,
      studentName,
      sessionId,
      resolvedOrgName,
      customText,
      resolvedColor,
      opacity,
      isBold,
      includeCandidate,
      includeTimestamp,
      includeSession
    );
  }, [userId, studentName, sessionId, authorized, resolvedOrgName, customText, resolvedColor, opacity, isBold, includeCandidate, includeTimestamp, includeSession, isWatermarkActive]);

  // Initial draw and redraw on resize
  useEffect(() => {
    redraw();

    let resizeRaf: number | null = null;
    const onResize = () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => redraw());
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
    };
  }, [redraw]);

  // Periodic redraw (updates timestamp + jitter)
  useEffect(() => {
    const timerId = setInterval(redraw, intervalMs);
    return () => clearInterval(timerId);
  }, [redraw, intervalMs]);

  return (
    <canvas
      ref={canvasRef}
      className={`shine-watermark-canvas${contained ? ' shine-watermark-canvas--contained' : ''}`}
      aria-hidden="true"
      role="presentation"
      style={!authorized || isWatermarkActive === false ? { display: 'none' } : undefined}
    />
  );
};

export default DynamicWatermark;
