import React from 'react';

/** Render embedded source images as images, with plain text kept as text. */
export function SourceText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  const images = /!\[([^\]]*)\]\(([^\s)]+)\)/g;
  let offset = 0, match: RegExpExecArray | null;
  while ((match = images.exec(text))) {
    parts.push(text.slice(offset, match.index));
    const allowed = /^data:image\/(?:png|jpe?g|gif|webp|bmp|svg\+xml);base64,[a-zA-Z0-9+/=]+$/.test(match[2]) || /^https:\/\//i.test(match[2]);
    parts.push(allowed ? <img key={match.index} src={match[2]} alt={match[1] || 'Source image'} loading="lazy" style={{ maxWidth: '100%', maxHeight: 320, objectFit: 'contain', verticalAlign: 'middle' }} /> : match[0]);
    offset = images.lastIndex;
  }
  parts.push(text.slice(offset));
  return <>{parts}</>;
}
