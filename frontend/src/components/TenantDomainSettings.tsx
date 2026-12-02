import React, { useEffect, useState } from "react";
import { apiGet, apiPost, apiPut } from "../services/api";

const endpoint = "/super-admin/tenant-domains";
const defaultPolicy = {
  enforceScreenShield: true, enforceWatermark: true, allowPdfDownloads: true,
  allowVideoDownloads: true, requirePlayIntegrity: false, sessionHours: 8, maxConcurrentDevices: 0,
};
type Policy = typeof defaultPolicy;
type Domain = { domain: string; status: string; challenge?: string; bootstrap?: boolean };
type Directory = { domains: Domain[]; primaryDomain?: string; policy: Partial<Policy> };

const switches = {
  enforceScreenShield: "Prevent Android screen capture",
  enforceWatermark: "Watermark protected student content",
  allowPdfDownloads: "Allow document downloads",
  allowVideoDownloads: "Allow explicit video downloads",
  requirePlayIntegrity: "Require a verified Play installation for student sign-in",
} as const;

export default function TenantDomainSettings({ tenantId }: { tenantId: string }) {
  const [directory, setDirectory] = useState<Directory>();
  const [policy, setPolicy] = useState<Policy>(defaultPolicy);
  const [domain, setDomain] = useState("");
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiGet<Directory>(`${endpoint}?tenantId=${encodeURIComponent(tenantId)}`, { bypassCache: true })
      .then((result) => { if (!cancelled) { setDirectory(result); setPolicy({ ...defaultPolicy, ...result.policy }); } })
      .catch((error) => { if (!cancelled) setMessage(error.message); });
    return () => { cancelled = true; };
  }, [tenantId, revision]);

  const submit = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setMessage("");
    try { await action(); setMessage(success); setRevision((value) => value + 1); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not save changes."); }
    finally { setBusy(false); }
  };

  return (
    <details className="telemetry-table-card">
      <summary>Verified domains and device policy</summary>
      <p>Institution code <code>{tenantId}</code></p>
      <form onSubmit={(event) => {
        event.preventDefault();
        void submit(async () => { await apiPost(endpoint, { tenantId, domain }); setDomain(""); }, "Domain added. Publish its DNS record before verifying.");
      }}>
        <label>Custom domain <input value={domain} onChange={(event) => setDomain(event.target.value)} required maxLength={253} /></label>
        <button type="submit" className="btn-super-primary" disabled={busy}>Add domain</button>
      </form>
      {directory?.domains.map((entry) => {
        const path = `${endpoint}/${encodeURIComponent(entry.domain)}`;
        return (
          <div key={entry.domain}>
            <strong>{entry.domain}</strong> {entry.status}{directory.primaryDomain === entry.domain && " · Primary"}
            {entry.challenge && <p>DNS TXT <code>_shine-tenant.{entry.domain}</code> <code>{entry.challenge}</code></p>}
            {entry.status === "pending" && <button type="button" disabled={busy} onClick={() => void submit(() => apiPost(`${path}/verify`, {}), "Domain verified.")}>Verify DNS and HTTPS</button>}
            {entry.status === "verified" && directory.primaryDomain !== entry.domain && <button type="button" disabled={busy} onClick={() => void submit(() => apiPut(`${path}/primary`, {}), "Primary domain updated.")}>Make primary</button>}
            {entry.status !== "disabled" && !entry.bootstrap && <button type="button" disabled={busy} onClick={() => {
              if (window.confirm(`Disable ${entry.domain}? Students will lose access through this domain.`)) void submit(() => apiPost(`${path}/disable`, {}), "Domain disabled.");
            }}>Disable</button>}
          </div>
        );
      })}
      {directory && <form onSubmit={(event) => {
        event.preventDefault();
        if (policy.requirePlayIntegrity && !directory.policy.requirePlayIntegrity && !window.confirm("Students using a browser will lose access with this policy. Enable verified Play sign-in only?")) return;
        const changes = Object.fromEntries(Object.entries(policy).filter(([key, value]) => value !== ({ ...defaultPolicy, ...directory.policy })[key as keyof Policy]));
        if (Object.keys(changes).length) void submit(() => apiPut(`${endpoint}/policy`, { tenantId, policy: changes }), "Security policy saved.");
      }}>
        <fieldset>
          <legend>Security policy</legend>
          {Object.entries(switches).map(([key, label]) => (
            <label key={key} style={{ display: "block" }}>
              <input type="checkbox" checked={policy[key as keyof typeof switches]} onChange={(event) => setPolicy({ ...policy, [key]: event.target.checked })} /> {label}
            </label>
          ))}
          <label>Session hours <input type="number" min={1} max={72} required value={policy.sessionHours} onChange={(event) => setPolicy({ ...policy, sessionHours: Number(event.target.value) })} /></label>{" "}
          <label>Active devices (0 for unlimited) <input type="number" min={0} max={10} required value={policy.maxConcurrentDevices} onChange={(event) => setPolicy({ ...policy, maxConcurrentDevices: Number(event.target.value) })} /></label>
        </fieldset>
        <button type="submit" className="btn-super-primary" disabled={busy}>Save security policy</button>
      </form>}
      {message && <p role="status">{message}</p>}
    </details>
  );
}
