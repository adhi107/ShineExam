import { getDocument, GlobalWorkerOptions, version } from 'pdfjs-dist/legacy/build/pdf.mjs';

export function loadPdf(data: ArrayBuffer) {
  const assets = new URL(`${process.env.PUBLIC_URL || ''}/pdf-assets/`, window.location.origin);
  GlobalWorkerOptions.workerSrc = new URL(`pdf.worker.${version}.mjs`, assets).href;
  return getDocument({
    data,
    isEvalSupported: false,
    cMapUrl: new URL('cmaps/', assets).href,
    cMapPacked: true,
    standardFontDataUrl: new URL('standard_fonts/', assets).href,
    wasmUrl: new URL('wasm/', assets).href,
  });
}
