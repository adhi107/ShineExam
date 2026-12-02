import React, { useEffect, useRef, useState } from "react";
import { apiGet } from "../services/api";
import { formatIndiaTimestamp } from "../utils/indiaTime";
import "./BackendErrorLogs.css";

interface BackendError {
  id: string;
  timestamp: string;
  kind: string;
  error: string;
  file: string;
  line: number | null;
  exception: string | null;
  status: number | null;
  operation: string | null;
  databaseCode: number | null;
  requestId?: string;
  method?: string;
  route?: string;
}

interface ErrorLogResponse {
  date: string;
  days: string[];
  enabled?: boolean;
  logs: BackendError[];
}

export default function BackendErrorLogs() {
  const [day, setDay] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<ErrorLogResponse | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const scrollRegion = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;
    let pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      setLoading(true);
      try {
        const query = day ? `?date=${encodeURIComponent(day)}` : "";
        const report = await apiGet<ErrorLogResponse>(`/super-admin/system/error-logs${query}`, { bypassCache: true });
        if (mounted) {
          setData(report);
          setError(false);
        }
      } catch {
        if (mounted) {
          setData((report) => report && { ...report, logs: [] });
          setError(true);
        }
      } finally {
        pending = false;
        if (mounted) setLoading(false);
      }
    };
    void load();
    const interval = window.setInterval(load, 30_000);
    return () => {
      mounted = false;
      window.clearInterval(interval);
    };
  }, [day, refresh]);

  const selectedDay = day || data?.days[0];
  const logs = data && data.date === selectedDay ? data.logs : undefined;
  const exactStatus = /^\d+$/.test(status) ? Number(status) : null;
  const statuses = new Set<number>();
  const sources = new Set<string>();
  if (exactStatus !== null) statuses.add(exactStatus);
  if (source) sources.add(source);
  for (const log of logs ?? []) {
    if (log.status !== null) statuses.add(log.status);
    if (log.file) sources.add(log.file);
  }
  const query = search.trim().toLowerCase();
  const filteredLogs = (logs ?? []).filter((log) => {
    if (source && log.file !== source) return false;
    if (status === "4xx" && (log.status == null || log.status < 400 || log.status >= 500)) return false;
    if (status === "5xx" && (log.status == null || log.status < 500 || log.status >= 600)) return false;
    if (status === "none" && log.status != null) return false;
    if (exactStatus !== null && log.status !== exactStatus) return false;
    if (!query) return true;
    const fields = [
      `${log.status ?? log.kind} ${log.error}`,
      log.line == null ? log.file : `${log.file}:${log.line}`,
      [log.method, log.route].filter(Boolean).join(" "),
      log.requestId,
      log.exception,
      log.operation,
      log.databaseCode,
    ];
    return fields.some((value) => value != null && String(value).toLowerCase().includes(query));
  });
  const hasFilters = Boolean(query || status || source);
  const pageCount = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const offset = (currentPage - 1) * pageSize;
  const pageLogs = filteredLogs.slice(offset, offset + pageSize);

  useEffect(() => {
    setPage((value) => Math.min(value, pageCount));
  }, [pageCount]);

  useEffect(() => {
    if (scrollRegion.current) scrollRegion.current.scrollTop = 0;
  }, [currentPage, day, pageSize, search, source, status]);

  return (
    <section className="backend-errors" aria-labelledby="backend-error-logs-heading">
      <header className="backend-errors__header">
        <div>
          <h3 id="backend-error-logs-heading">Backend errors</h3>
          <p>Latest 150 events per day · All times in IST</p>
        </div>
        <div className="backend-errors__controls">
          <label className="backend-errors__date">
            <span>Date</span>
            <span className="backend-errors__date-field">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18" />
              </svg>
              <select value={day} onChange={(event) => { setError(false); setDay(event.target.value); setPage(1); }}>
                <option value="">Today{data?.days[0] ? ` (${data.days[0]})` : ""}</option>
                {data?.days.slice(1).map((date) => <option key={date} value={date}>{date}</option>)}
              </select>
            </span>
          </label>
          <button type="button" className="backend-errors__refresh" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 11a8 8 0 1 0-2.2 5.5M20 5v6h-6" />
            </svg>
            {loading ? "Refreshing…" : "Refresh errors"}
          </button>
        </div>
      </header>
      <div className="backend-errors__filters">
        <label className="backend-errors__search">
          <span>Search</span>
          <span className="backend-errors__search-field">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 4.5 4.5" />
            </svg>
            <input type="search" value={search} placeholder="Message, route, request ID…" onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
          </span>
        </label>
        <label className="backend-errors__status-filter">
          <span>HTTP status</span>
          <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            <option value="4xx">4xx · Client errors</option>
            <option value="5xx">5xx · Server errors</option>
            <option value="none">No HTTP status</option>
            {statuses.size > 0 && <optgroup label="Status codes">
              {[...statuses].sort((a, b) => a - b).map((code) => <option key={code} value={code}>{code}</option>)}
            </optgroup>}
          </select>
        </label>
        <label className="backend-errors__file-filter">
          <span>Source file</span>
          <select value={source} onChange={(event) => { setSource(event.target.value); setPage(1); }}>
            <option value="">All files</option>
            {[...sources].sort().map((file) => <option key={file} value={file}>{file}</option>)}
          </select>
        </label>
        <button type="button" className="backend-errors__clear" disabled={!hasFilters} onClick={() => { setSearch(""); setStatus(""); setSource(""); setPage(1); }}>Clear filters</button>
      </div>
      {error && <p className="backend-errors__state backend-errors__state--error" role="alert">Could not load backend errors. Try refreshing.</p>}
      {!logs && !error && <p className="backend-errors__state" role="status">Loading backend errors…</p>}
      {logs && !error && data?.enabled === false && (
        <p className="backend-errors__state" role="status">Backend error logging is disabled.</p>
      )}
      {logs && !error && data?.enabled !== false && filteredLogs.length === 0 && (
        <p className="backend-errors__state" role="status">{logs.length ? "No errors match these filters." : "No errors recorded for this date."}</p>
      )}
      {pageLogs.length > 0 && (
        <div ref={scrollRegion} className="backend-errors__scroll" role="region" aria-label="Error entries" tabIndex={0}>
          <table className="backend-errors__table" role="table" aria-labelledby="backend-error-logs-heading">
            <thead><tr role="row">
              <th scope="col" role="columnheader">Time</th>
              <th scope="col" role="columnheader">Error</th>
              <th scope="col" role="columnheader">Source</th>
              <th scope="col" role="columnheader">Request</th>
            </tr></thead>
            <tbody>
              {pageLogs.map((log) => {
                const tone = log.status == null ? "neutral" : log.status >= 500 ? "error" : "warning";
                const detail = [log.exception, log.operation, log.databaseCode].filter((value) => value != null).join(" · ");
                return (
                  <tr key={log.id} role="row">
                    <td className="backend-errors__time" role="cell"><time dateTime={log.timestamp}>{formatIndiaTimestamp(log.timestamp, false)}</time></td>
                    <td className="backend-errors__event" role="cell">
                      <div className="backend-errors__event-content">
                        <span className={`backend-errors__badge backend-errors__badge--${tone}`}>{log.status ?? log.kind}</span>
                        <div>
                          <strong className="backend-errors__message">{log.error}</strong>
                          {detail && <div className="backend-errors__detail">{detail}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="backend-errors__source" role="cell">
                      <span className="backend-errors__mobile-label" aria-hidden="true">Source</span>
                      <code>{log.file}{log.line != null && <span className="backend-errors__line">:{log.line}</span>}</code>
                    </td>
                    <td className="backend-errors__request" role="cell">
                      <span className="backend-errors__mobile-label" aria-hidden="true">Request</span>
                      {log.route && <div className="backend-errors__route">{log.method && <span>{log.method}</span>}<code>{log.route}</code></div>}
                      {log.requestId && <code className="backend-errors__request-id">{log.requestId}</code>}
                      {!log.route && !log.requestId && <span className="backend-errors__detail">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {filteredLogs.length > 0 && (
        <footer className="backend-errors__footer">
          <span role="status">{offset + 1}–{offset + pageLogs.length} of {filteredLogs.length} {hasFilters ? "matching events" : "events"}</span>
          <nav className="backend-errors__pagination" aria-label="Error log pagination">
            <label className="backend-errors__page-size">
              Rows per page
              <select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}>
                {[10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
            <div className="backend-errors__page-controls">
              <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
              <span className="backend-errors__page">Page {currentPage} of {pageCount}</span>
              <button type="button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Next</button>
            </div>
          </nav>
        </footer>
      )}
    </section>
  );
}
