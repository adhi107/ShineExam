import React, { useState } from 'react';
import { openAndroidDocument } from '../platform/android';

function NativePreview({ source, title, className, style }: { source: string; title?: string; className?: string; style?: React.CSSProperties }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const open = async () => {
    setBusy(true); setError('');
    try { await openAndroidDocument(source, title || 'Document.pdf'); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to preview document'); }
    finally { setBusy(false); }
  };
  return <div className={className} style={{ ...style, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12 }}>
    <button type="button" onClick={open} disabled={busy} style={{ padding: '12px 20px', borderRadius: 8, cursor: 'pointer' }}>
      {busy ? 'Opening document…' : 'Open PDF reader'}
    </button>
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function PdfFrame(props: React.IframeHTMLAttributes<HTMLIFrameElement>) {
  return window.ShineAndroid ? <NativePreview source={props.src || ''} title={props.title} className={props.className} style={props.style} /> : <iframe {...props} title={props.title || 'PDF document'} />;
}
export function PdfObject(props: React.ObjectHTMLAttributes<HTMLObjectElement>) {
  return window.ShineAndroid ? <NativePreview source={props.data || ''} title={props.title} className={props.className} style={props.style} /> : <object {...props} aria-label={props['aria-label'] || props.title || 'PDF document'} />;
}
