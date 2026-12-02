import React, { useEffect, useState } from "react";
import { apiDelete, apiGet } from "../services/api";

type Device = { id: string; domain?: string; signedInAt: string; expiresAt: string; current: boolean };

export default function DeviceSessions({ onLogout }: { onLogout: () => void }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [message, setMessage] = useState("Loading devices…");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    let active = true;
    apiGet<{ devices: Device[] }>("/auth/devices", { bypassCache: true })
      .then(({ devices: result }) => { if (active) { setDevices(result); setMessage(result.length ? "" : "No active devices."); } })
      .catch(() => { if (active) setMessage("Could not load active devices."); });
    return () => { active = false; };
  }, []);

  const revoke = async (device: Device) => {
    setBusy(device.id);
    try {
      await apiDelete(`/auth/devices/${encodeURIComponent(device.id)}`);
      if (device.current) onLogout();
      else setDevices((current) => current.filter((item) => item.id !== device.id));
      setMessage("Device signed out.");
    } catch { setMessage("Could not sign out this device."); }
    finally { setBusy(""); }
  };

  return (
    <div className="settings-section">
      <h3>Active devices</h3>
      {message && <p role="status">{message}</p>}
      {devices.map((device) => <div className="setting-row" key={device.id}>
        <div><strong>{device.current ? "This device" : "Another device"}</strong><small>{device.domain || "Portal"} · {new Date(device.signedInAt).toLocaleString()}</small></div>
        <button type="button" className="settings-save" disabled={Boolean(busy)} onClick={() => void revoke(device)}>Sign out device</button>
      </div>)}
    </div>
  );
}
