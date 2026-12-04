import React, { useEffect, useState } from "react";
import { API_BASE, apiGet, apiPost, getMediaUrl } from "../services/api";
import { documentDownloadUrl } from "../services/documentFiles";
import { SensitiveContent, useSecurityContext } from "../security";
import DynamicWatermark from "../security/DynamicWatermark";
import { DocumentPreview } from "./PdfPreview";
import "./CandidateResources.css";

export interface CandidateBookmark {
  id: string;
  type: "test" | "question";
  testId: string;
  questionId?: string;
  title: string;
  question?: string;
  createdAt: string;
}

interface CandidateDocument {
  id: string;
  title: string;
  description: string;
  originalName: string;
  mimeType?: string;
  size: number;
  createdAt: string;
}

interface CandidateAnnouncement {
  id: string;
  title: string;
  message: string;
  linkUrl: string;
  imageUrl: string;
  publishAt: string;
  createdAt: string;
}

export const ResourceHero = ({ icon, title, text }: { icon: string; title: string; text: string }) => (
  <div className="resource-hero">
    <span>{icon}</span>
    <div>
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  </div>
);

export const CandidateDocuments = ({ userId }: { userId: string }) => {
  const [documents, setDocuments] = useState<CandidateDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<CandidateDocument | null>(null);
  const { profile } = useSecurityContext();

  useEffect(() => {
    apiGet<{ documents: CandidateDocument[] }>(`/answerer/documents?userId=${encodeURIComponent(userId)}`)
      .then((result) => setDocuments(result.documents || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [userId]);

  const size = (bytes: number) =>
    bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

  return (
    <section className="portal-page resource-page">
      <ResourceHero icon="▧" title="Documents" text="Study material assigned to you by the Shine administrator." />

      {loading ? (
        <div className="resource-empty">Loading your documents…</div>
      ) : documents.length === 0 ? (
        <div className="resource-empty">
          <b>▧</b>
          <h3>No documents assigned</h3>
          <p>Documents assigned by your administrator will appear here.</p>
        </div>
      ) : (
        <div className="resource-grid">
          {documents.map((document) => {
            const cleanDesc =
              document.description && document.description.trim() !== document.originalName.trim()
                ? document.description
                : "";
            const ext = (document.originalName.split('.').pop() || 'PDF').toUpperCase();

            return (
              <article key={document.id} className="candidate-document-card">
                <div className="doc-type-icon-wrap">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                    <polyline points="14 2 14 8 20 8"></polyline>
                    <line x1="16" y1="13" x2="8" y2="13"></line>
                    <line x1="16" y1="17" x2="8" y2="17"></line>
                  </svg>
                  <span className="doc-ext-badge">{ext}</span>
                </div>

                <div className="doc-card-info">
                  <h3>{document.title || document.originalName}</h3>
                  {cleanDesc && <p className="doc-desc">{cleanDesc}</p>}
                  <div className="doc-file-meta">
                    <span className="doc-name">{document.originalName}</span>
                    <span className="doc-size-badge">{size(document.size)}</span>
                  </div>
                </div>

                <div className="resource-actions">
                  <button
                    type="button"
                    className="view-resource-btn"
                    onClick={() => setPreview(document)}
                  >
                    View <span>↗</span>
                  </button>
                  {profile?.allowPdfDownloads !== false && <a
                    className="download-resource-btn"
                    href={documentDownloadUrl(`${API_BASE}/answerer/documents/${document.id}/download?userId=${encodeURIComponent(userId)}`, document.originalName || `${document.title}.pdf`)}
                  >
                    Download <span>↓</span>
                  </a>}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {preview && (
        <SensitiveContent module="documents" showWatermark={false}>
          <div className="candidate-pdf-backdrop">
            <section role="dialog" aria-modal="true" aria-label={preview.title} className="candidate-pdf-preview">
              <header><strong>{preview.title}</strong><button type="button" onClick={() => setPreview(null)}>Close</button></header>
              <div className="candidate-pdf-body">
                <DocumentPreview
                  name={preview.originalName || preview.title}
                  mimeType={preview.mimeType}
                  source={`${API_BASE}/answerer/documents/${preview.id}/view?userId=${encodeURIComponent(userId)}`}
                />
                <DynamicWatermark module="documents" contained />
              </div>
            </section>
          </div>
        </SensitiveContent>
      )}
    </section>
  );
};

export const CandidateBookmarks = ({
  userId,
  bookmarks,
  onChanged,
  onOpenTest,
}: {
  userId: string;
  bookmarks: CandidateBookmark[];
  onChanged: () => void;
  onOpenTest: (testId: string) => void;
}) => {
  const remove = async (bookmark: CandidateBookmark) => {
    await apiPost("/answerer/bookmarks/toggle", {
      userId,
      type: bookmark.type,
      testId: bookmark.testId,
      questionId: bookmark.questionId,
    });
    onChanged();
  };

  return (
    <section className="portal-page resource-page">
      <ResourceHero icon="★" title="Bookmarks" text="Saved tests and questions for quick revision." />

      {bookmarks.length === 0 ? (
        <div className="resource-empty">
          <b>☆</b>
          <h3>No bookmarks yet</h3>
          <p>Use the bookmark button on a test card or question to save it here.</p>
        </div>
      ) : (
        <div className="bookmark-list">
          {bookmarks.map((bookmark) => (
            <article key={bookmark.id} className="candidate-bookmark-card">
              <span className={`bookmark-type-icon ${bookmark.type}`}>★</span>
              <div className="bookmark-card-info">
                <small className={`bookmark-badge ${bookmark.type}`}>
                  {bookmark.type === "test" ? "SAVED TEST" : "SAVED QUESTION"}
                </small>
                <h3>{bookmark.title}</h3>
                {bookmark.question && <p className="bookmark-question-preview">{bookmark.question}</p>}
              </div>
              <div className="bookmark-actions">
                <button className="open-test-btn" onClick={() => onOpenTest(bookmark.testId)}>
                  Open test <span>→</span>
                </button>
                <button className="remove-bookmark-btn" onClick={() => remove(bookmark)}>
                  Remove
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};

export const CandidateAnnouncements = ({ userId }: { userId: string }) => {
  const [announcements, setAnnouncements] = useState<CandidateAnnouncement[]>([]);
  const [loading, setLoading] = useState(true);
  const [enlargedImage, setEnlargedImage] = useState<{ url: string; title: string } | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(1);

  useEffect(() => {
    apiGet<{ announcements: CandidateAnnouncement[] }>(`/answerer/announcements?userId=${encodeURIComponent(userId)}`)
      .then((result) => setAnnouncements(result.announcements || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [userId]);

  const handleOpenImage = (url: string, title: string) => {
    setZoomScale(1);
    setEnlargedImage({ url, title });
  };

  const handleZoomIn = () => {
    setZoomScale((prev) => Math.min(4, +(prev + 0.5).toFixed(1)));
  };

  const handleZoomOut = () => {
    setZoomScale((prev) => Math.max(1, +(prev - 0.5).toFixed(1)));
  };

  const handleResetZoom = () => {
    setZoomScale(1);
  };

  const handleDoubleTap = () => {
    setZoomScale((prev) => (prev > 1 ? 1 : 2.2));
  };

  return (
    <section className="portal-page resource-page">
      <ResourceHero icon="📢" title="Announcements" text="Latest updates and notices from Shine Exam Portal." />

      {loading ? (
        <div className="resource-empty">Loading announcements…</div>
      ) : announcements.length === 0 ? (
        <div className="resource-empty">
          <b>📢</b>
          <h3>No announcements</h3>
          <p>Important notices from your administrator will appear here.</p>
        </div>
      ) : (
        <div className="announcement-list">
          {announcements.map((item) => {
            const hasImage = Boolean(item.imageUrl);
            const mediaUrl = hasImage ? getMediaUrl(item.imageUrl) : "";

            return (
              <article key={item.id} className={hasImage ? "has-banner-image" : ""}>
                {hasImage && (
                  <div
                    className="announcement-image-container"
                    onClick={() => handleOpenImage(mediaUrl, item.title)}
                    title="Click to view full screen with zoom"
                  >
                    <img
                      src={mediaUrl}
                      alt={item.title}
                      loading="lazy"
                      onError={(e) => {
                        (e.currentTarget.parentElement as HTMLElement)?.style.setProperty("display", "none");
                      }}
                    />
                    <span className="ann-zoom-badge">🔍 Tap to Zoom Full Screen</span>
                  </div>
                )}
                <div className="announcement-content">
                  <div className="announcement-top-meta">
                    <span className="ann-date-pill">
                      📅 {new Date(item.publishAt || item.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                    </span>
                  </div>
                  <h3>{item.title}</h3>
                  <p className="announcement-body-text">{item.message}</p>
                  {item.linkUrl && (
                    <a href={item.linkUrl} target="_blank" rel="noreferrer" className="ann-action-link">
                      Open Attached Link <span>→</span>
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full Resolution Immersive Image Lightbox Modal with Zoom & Back Button */}
      {enlargedImage && (
        <div className="ann-lightbox-backdrop" onClick={() => { setEnlargedImage(null); setZoomScale(1); }}>
          <div className="ann-lightbox-box" onClick={(e) => e.stopPropagation()}>
            <div className="ann-lightbox-header">
              <div className="ann-lightbox-header-left">
                <button
                  type="button"
                  className="ann-lightbox-back-btn"
                  onClick={() => { setEnlargedImage(null); setZoomScale(1); }}
                  aria-label="Back to announcements"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="19" y1="12" x2="5" y2="12"></line>
                    <polyline points="12 19 5 12 12 5"></polyline>
                  </svg>
                  <span>Back</span>
                </button>
                <h4 title={enlargedImage.title}>{enlargedImage.title}</h4>
              </div>

              <div className="ann-lightbox-header-actions">
                {/* Zoom Controls */}
                <div className="ann-zoom-controls">
                  <button
                    type="button"
                    className="ann-zoom-btn"
                    onClick={handleZoomOut}
                    disabled={zoomScale <= 1}
                    title="Zoom Out"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className="ann-zoom-btn ann-zoom-pct-btn"
                    onClick={handleResetZoom}
                    title="Click to reset zoom to 100%"
                  >
                    {Math.round(zoomScale * 100)}%
                  </button>
                  <button
                    type="button"
                    className="ann-zoom-btn"
                    onClick={handleZoomIn}
                    disabled={zoomScale >= 4}
                    title="Zoom In"
                  >
                    +
                  </button>
                </div>

                <a
                  href={enlargedImage.url}
                  target="_blank"
                  rel="noreferrer"
                  className="ann-lightbox-open-btn"
                  title="Open original in new browser tab"
                >
                  Open Original ↗
                </a>

                <button
                  type="button"
                  className="ann-lightbox-close-btn"
                  onClick={() => { setEnlargedImage(null); setZoomScale(1); }}
                  aria-label="Close"
                >
                  ✕
                </button>
              </div>
            </div>

            <div
              className={`ann-lightbox-body ${zoomScale > 1 ? "is-zoomed" : ""}`}
              onDoubleClick={handleDoubleTap}
            >
              <div
                className="ann-lightbox-img-wrapper"
                style={{
                  transform: `scale(${zoomScale})`,
                  transformOrigin: "center center",
                  transition: "transform 0.18s ease-out",
                }}
              >
                <img src={enlargedImage.url} alt={enlargedImage.title} />
              </div>
              <span className="ann-lightbox-hint">
                💡 Double tap or use +/- to zoom image
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
