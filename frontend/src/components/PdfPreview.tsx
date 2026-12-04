import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { documentUrl, fetchDocument, isPortalFile } from '../services/documentFiles';
import './PdfPreview.css';

interface DocumentPreviewProps {
  source: string;
  name: string;
  mimeType?: string;
  className?: string;
  style?: React.CSSProperties;
}

function PdfReader({ source, name }: Pick<DocumentPreviewProps, 'source' | 'name'>) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [error, setError] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    let task: PDFDocumentLoadingTask | undefined;
    setPdf(null);
    setError('');
    setPage(1);
    setZoom(100);
    const load = async () => {
      try {
        const response = await fetchDocument(source, controller.signal);
        const data = await response.arrayBuffer();
        const { loadPdf } = await import('../services/pdfEngine');
        if (controller.signal.aborted) return;
        task = loadPdf(data);
        const loaded = await task.promise;
        if (!controller.signal.aborted) setPdf(loaded);
      } catch (failure) {
        if (controller.signal.aborted) return;
        const message = failure instanceof Error ? failure.message : '';
        setError(message || 'Unable to display this PDF.');
      }
    };
    void load();
    return () => {
      controller.abort();
      void task?.destroy().catch(() => undefined);
    };
  }, [source]);

  useEffect(() => {
    if (!pdf || !canvas.current) return;
    const target = canvas.current;
    let active = true;
    let renderTask: RenderTask | undefined;
    setError('');
    target.width = 0;
    target.height = 0;
    viewport.current?.scrollTo(0, 0);
    void pdf.getPage(page).then((current) => {
      if (!active) return;
      const original = current.getViewport({ scale: 1 });
      const scale = Math.min(3, 2200 / Math.max(original.width, original.height));
      const dimensions = current.getViewport({ scale });
      target.width = Math.ceil(dimensions.width);
      target.height = Math.ceil(dimensions.height);
      renderTask = current.render({ canvas: target, viewport: dimensions });
      return renderTask.promise;
    }).catch(() => {
      if (active) setError('Unable to display this PDF page.');
    });
    return () => {
      active = false;
      renderTask?.cancel();
    };
  }, [page, pdf]);

  return <>
    {error && <p className="portal-document-message" role="alert">{error}</p>}
    {!pdf && !error && <p className="portal-document-message" role="status">Loading document…</p>}
    {pdf && <>
      <div className="portal-pdf-controls">
        <div>
          <button type="button" aria-label="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}>‹</button>
          <span aria-live="polite">Page {page} of {pdf.numPages}</span>
          <button type="button" aria-label="Next page" disabled={page === pdf.numPages} onClick={() => setPage(page + 1)}>›</button>
        </div>
        <div>
          <button type="button" aria-label="Zoom out" disabled={zoom === 100} onClick={() => setZoom(zoom - 25)}>−</button>
          <span>{zoom}%</span>
          <button type="button" aria-label="Zoom in" disabled={zoom === 225} onClick={() => setZoom(zoom + 25)}>+</button>
        </div>
      </div>
      <div className="portal-pdf-page" ref={viewport} tabIndex={0} aria-label={name}>
        <canvas ref={canvas} role="img" aria-label={`${name}, page ${page}`} style={{ width: `${zoom}%` }} />
      </div>
    </>}
  </>;
}

function TextDocument({ source }: { source: string }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState('Loading document…');

  useEffect(() => {
    const controller = new AbortController();
    fetchDocument(source, controller.signal)
      .then(response => response.text())
      .then(result => {
        if (!controller.signal.aborted) {
          setText(result);
          setStatus('');
        }
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setStatus(error.message);
      });
    return () => controller.abort();
  }, [source]);

  return status ? <p className="portal-document-message">{status}</p> : <pre className="portal-document-text">{text}</pre>;
}

export function DocumentPreview({ source, name, mimeType = '', className, style }: DocumentPreviewProps) {
  const [failedImage, setFailedImage] = useState('');
  const type = mimeType.split(';')[0].toLowerCase();
  let url: URL;
  try {
    url = documentUrl(source);
  } catch {
    return <p role="alert">This document link could not be opened.</p>;
  }
  const path = url.pathname;
  const office = /\.(docx?|xlsx?|pptx?|odt|ods|odp|rtf)$/i.test(name) && isPortalFile(url);
  if (office) url.searchParams.set('preview', 'pdf');
  const pdf = office || type === 'application/pdf' || /\.pdf$/i.test(name) || /\.pdf$/i.test(path);
  const image = type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(name);
  const text = type.startsWith('text/') || /\.(txt|csv|tsv|json)$/i.test(name);

  return <div className={`portal-document-preview ${className || ''}`} style={style}>
    {pdf ? <PdfReader key={url.href} source={url.href} name={name} />
      : image && failedImage !== source ? <img className="portal-document-image" src={url.href} alt={name} onError={() => setFailedImage(source)} />
      : image ? <p className="portal-document-message" role="alert">Unable to display this image.</p>
      : text ? <TextDocument key={source} source={source} />
      : <p className="portal-document-message">Download this file to open it in a compatible app.</p>}
  </div>;
}
