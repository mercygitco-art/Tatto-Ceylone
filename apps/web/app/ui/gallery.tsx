"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
} from "react";

type GalleryItem = {
  imageUrl: string;
  altText: string;
  caption: string;
};

type GalleryContextValue = {
  items: GalleryItem[];
  uploadedItems: GalleryItem[];
  isPublished: boolean;
  isLoading: boolean;
  error: string | null;
  markImageUnavailable: (imageUrl: string) => void;
};

const apiUrl = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/+$/, "");
const fallbackItems: GalleryItem[] = [
  {
    imageUrl: "/assets/tattoo-gallery-fine-line.jpg",
    altText: "Fine-line floral tattoo on an arm, reference image",
    caption: "Fine line",
  },
  {
    imageUrl: "/assets/tattoo-gallery-black-and-grey.jpg",
    altText: "Black-and-grey back tattoo, reference image",
    caption: "Black and grey",
  },
  {
    imageUrl: "/assets/tattoo-gallery-session.jpg",
    altText: "Tattooing in progress, reference image",
    caption: "In the making",
  },
];

const GalleryContext = createContext<GalleryContextValue>({
  items: fallbackItems,
  uploadedItems: [],
  isPublished: false,
  isLoading: false,
  error: null,
  markImageUnavailable: () => undefined,
});

async function getApiError(response: Response) {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") {
      return body.error;
    }
  } catch {
    return "The live gallery is not available.";
  }
  return "The live gallery is not available.";
}

function normalizeItems(value: unknown): GalleryItem[] {
  if (!Array.isArray(value)) return [];
  const allowedOrigins = new Set([window.location.origin, new URL(apiUrl).origin]);

  return value.flatMap((candidate): GalleryItem[] => {
    if (typeof candidate !== "object" || candidate === null) return [];
    const item = candidate as Record<string, unknown>;
    if (typeof item.imageUrl !== "string") return [];

    try {
      const imageUrl = new URL(item.imageUrl, apiUrl);
      if (!allowedOrigins.has(imageUrl.origin) || !["http:", "https:"].includes(imageUrl.protocol)) {
        return [];
      }

      return [{
        imageUrl: imageUrl.toString(),
        altText: typeof item.altText === "string" ? item.altText : "",
        caption: typeof item.caption === "string" ? item.caption : "",
      }];
    } catch {
      return [];
    }
  });
}

export function GalleryProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState(fallbackItems);
  const [uploadedItems, setUploadedItems] = useState<GalleryItem[]>([]);
  const [isPublished, setIsPublished] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const unavailableImages = useRef(new Set<string>());
  const publishedImageUrls = useRef(new Set<string>());

  const markImageUnavailable = useCallback((imageUrl: string) => {
    if (unavailableImages.current.has(imageUrl)) return;
    unavailableImages.current.add(imageUrl);
    setItems((current) => current.filter((item) => item.imageUrl !== imageUrl));
    setUploadedItems((current) => current.filter((item) => item.imageUrl !== imageUrl));
    setIsPublished([...publishedImageUrls.current].some(
      (url) => url !== imageUrl && !unavailableImages.current.has(url),
    ));
    setError("A gallery image could not be loaded and was hidden; the other images remain visible.");
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadGallery() {
      try {
        const response = await fetch(`${apiUrl}/api/gallery?limit=2000`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (response.status === 503) {
          setError(await getApiError(response));
          return;
        }
        if (!response.ok) {
          throw new Error(`Gallery request failed (${response.status}).`);
        }

        const result: unknown = await response.json();
        if (typeof result !== "object" || result === null || !("items" in result)) {
          throw new Error("Gallery API returned an invalid response.");
        }
        const publishedItems = normalizeItems(result.items);
        publishedImageUrls.current = new Set(publishedItems.map((item) => item.imageUrl));
        const availablePublishedItems = publishedItems.filter(
          (item) => !unavailableImages.current.has(item.imageUrl),
        );
        setUploadedItems(availablePublishedItems);
        setItems([
          ...fallbackItems.filter((item) => !unavailableImages.current.has(item.imageUrl)),
          ...availablePublishedItems,
        ]);
        setIsPublished(availablePublishedItems.length > 0);
        setError(availablePublishedItems.length === publishedItems.length
          ? null
          : "A gallery image could not be loaded and was hidden; the other images remain visible.");
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = error instanceof Error ? error.message : "The live gallery is not available.";
          setError(message);
          console.error("Could not load the published tattoo gallery.", error);
        }
      } finally {
        setIsLoading(false);
      }
    }

    void loadGallery();
    const refreshGallery = () => void loadGallery();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refreshGallery();
    };
    window.addEventListener("focus", refreshGallery);
    window.addEventListener("tattoo-gallery-updated", refreshGallery);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refreshGallery);
      window.removeEventListener("tattoo-gallery-updated", refreshGallery);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  const value = useMemo(
    () => ({ items, uploadedItems, isPublished, isLoading, error, markImageUnavailable }),
    [items, uploadedItems, error, isLoading, isPublished, markImageUnavailable],
  );
  return <GalleryContext.Provider value={value}>{children}</GalleryContext.Provider>;
}

function useGallery() {
  return useContext(GalleryContext);
}

function usePortraitImages() {
  const [portraitImages, setPortraitImages] = useState<Set<string>>(() => new Set());
  const markImagePortrait = useCallback((imageUrl: string) => {
    setPortraitImages((current) => {
      if (current.has(imageUrl)) return current;
      return new Set(current).add(imageUrl);
    });
  }, []);

  return { portraitImages, markImagePortrait };
}

export function FullGallerySection() {
  const { uploadedItems, isLoading, error, markImageUnavailable } = useGallery();
  const [page, setPage] = useState(0);
  const pageSize = 24;
  const pageCount = Math.ceil(uploadedItems.length / pageSize);
  const currentPage = Math.min(page, Math.max(0, pageCount - 1));
  const visibleItems = uploadedItems.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  return (
    <section className="full-gallery" aria-labelledby="full-gallery-title">
      <div className="wrap">
        <a className="text-link full-gallery-back" href="/#work">
          <span aria-hidden="true">←</span> Back to home
        </a>
        <div className="full-gallery-head">
          <div>
            <p className="eyebrow">Tattoo Ceylon · Colombo</p>
            <h1 id="full-gallery-title">Studio <em>gallery.</em></h1>
          </div>
          <p>Explore the tattoos and artwork shared by Tattoo Ceylon.</p>
        </div>

        {error && <p className="full-gallery-notice" role="status">{error}</p>}
        {isLoading ? (
          <p className="full-gallery-empty" role="status">Loading studio work…</p>
        ) : uploadedItems.length === 0 ? (
          <p className="full-gallery-empty">
            No studio photos have been published yet. Please check back soon.
          </p>
        ) : (
          <>
            <p className="full-gallery-count" aria-live="polite">
              {uploadedItems.length} {uploadedItems.length === 1 ? "photo" : "photos"}
            </p>
            <div className="full-gallery-grid">
              {visibleItems.map((item) => (
                <figure className="full-gallery-card" key={item.imageUrl}>
                  <img
                    src={item.imageUrl}
                    alt={item.altText || item.caption || "Tattoo by Tattoo Ceylon"}
                    loading="lazy"
                    decoding="async"
                    onError={() => markImageUnavailable(item.imageUrl)}
                  />
                  <figcaption>{item.caption || "Tattoo Ceylon"}</figcaption>
                </figure>
              ))}
            </div>
            {pageCount > 1 && (
              <nav className="full-gallery-pagination" aria-label="Gallery pages">
                <button
                  className="cascade-btn"
                  type="button"
                  aria-label="Previous gallery page"
                  disabled={currentPage === 0}
                  onClick={() => setPage(currentPage - 1)}
                >
                  ←
                </button>
                <span aria-live="polite">Page {currentPage + 1} of {pageCount}</span>
                <button
                  className="cascade-btn"
                  type="button"
                  aria-label="Next gallery page"
                  disabled={currentPage >= pageCount - 1}
                  onClick={() => setPage(currentPage + 1)}
                >
                  →
                </button>
              </nav>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function wrap(index: number, length: number) {
  return ((index % length) + length) % length;
}

function shareAtDistance(distance: number) {
  const shares = [0.72, 0.14, 0.065, 0.025, 0];
  const absoluteDistance = Math.abs(distance);
  if (absoluteDistance >= 4) return 0;
  const index = Math.floor(absoluteDistance);
  const fraction = absoluteDistance - index;
  return shares[index] + (shares[index + 1] - shares[index]) * fraction;
}

export function GallerySection() {
  const { items, isPublished, error, markImageUnavailable } = useGallery();
  const [position, setPosition] = useState(0);
  const [trackWidth, setTrackWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const { portraitImages, markImagePortrait } = usePortraitImages();
  const trackRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ x: number; position: number } | null>(null);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const observer = new ResizeObserver(([entry]) => {
      setTrackWidth(entry.contentRect.width);
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (hovered || dragging || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => setPosition((value) => value + 1), 2600);
    return () => window.clearTimeout(timer);
  }, [dragging, hovered, position]);

  const panelStyles = useMemo(() => {
    const baseIndex = Math.floor(position);
    const panels = Array.from({ length: 9 }, (_, panelIndex) => {
      const logicalIndex = baseIndex + panelIndex - 4;
      const distance = logicalIndex - position;
      const share = shareAtDistance(distance);
      return {
        logicalIndex,
        distance,
        share,
        item: items[wrap(logicalIndex, items.length)],
      };
    }).sort((left, right) => left.distance - right.distance);

    const visiblePanels = panels.filter((panel) => panel.share > 0);
    const gap = 8;
    const totalShare = visiblePanels.reduce((sum, panel) => sum + panel.share, 0) || 1;
    const scale = trackWidth > 0
      ? (trackWidth - gap * Math.max(0, visiblePanels.length - 1)) / totalShare
      : 0;
    let left = 0;

    return panels.map((panel) => {
      const width = panel.share * scale;
      const style: CSSProperties = {
        left: `${left}px`,
        width: `${width}px`,
        opacity: width < 1 ? 0 : 1,
        zIndex: 10 - Math.round(Math.abs(panel.distance)),
      };
      if (panel.share > 0) left += width + gap;
      return { ...panel, style };
    });
  }, [items, position, trackWidth]);

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    dragStart.current = { x: event.clientX, position };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragStart.current || trackWidth === 0) return;
    const { x, position: startPosition } = dragStart.current;
    setPosition(startPosition - (event.clientX - x) / (trackWidth * 0.3));
  }

  function onPointerUp() {
    if (!dragStart.current) return;
    dragStart.current = null;
    setDragging(false);
    setPosition((value) => Math.round(value));
  }

  return (
    <section className="work" id="work" aria-labelledby="work-title">
      <div className="wrap">
        <div className="work-head" data-reveal>
          <div><p className="eyebrow">{isPublished ? "Studio work + references" : "Selected styles"}</p><h2 id="work-title">Ink in <em>focus.</em></h2></div>
          <p className="work-intro">
            {isPublished
              ? "Browse Tattoo Ceylon uploads alongside the selected style references."
              : "Explore a few visual references. This is not a portfolio of Tattoo Ceylon client work."}
          </p>
        </div>
        <div className="gallery" role="region" aria-label="Tattoo style gallery" tabIndex={0} onKeyDown={(event) => {
          if (event.key === "ArrowLeft") setPosition((value) => value - 1);
          if (event.key === "ArrowRight") setPosition((value) => value + 1);
        }}>
          <div className={`cascade${dragging ? " is-dragging" : ""}`} data-autoplay="2.6" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
            <div>
              <div
                className="cascade-track"
                ref={trackRef}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
              >
                {panelStyles.map((panel) => {
                  const isPortraitPanel = Math.abs(panel.distance) < 0.5 && portraitImages.has(panel.item.imageUrl);
                  return (
                    <article
                      className={`cascade-panel${isPortraitPanel ? " cascade-panel--portrait" : ""}`}
                      key={panel.logicalIndex}
                      style={panel.style}
                    >
                      {isPortraitPanel && (
                        <img
                          className="cascade-panel-backdrop"
                          src={panel.item.imageUrl}
                          alt=""
                          aria-hidden="true"
                          draggable={false}
                        />
                      )}
                      <img
                        className="cascade-panel-image"
                        src={panel.item.imageUrl}
                        alt={panel.item.altText || panel.item.caption || "Tattoo by Tattoo Ceylon"}
                        loading="lazy"
                        draggable={false}
                        onLoad={(event) => {
                          const { naturalWidth, naturalHeight } = event.currentTarget;
                          if (naturalHeight > naturalWidth) markImagePortrait(panel.item.imageUrl);
                        }}
                        onError={() => markImageUnavailable(panel.item.imageUrl)}
                      />
                      <div className="cascade-caption" style={{ opacity: Math.max(0, 1 - Math.abs(panel.distance) * 2) }}>
                        <span>{panel.item.caption || "Tattoo Ceylon"}</span>
                        <span>{`${String(wrap(panel.logicalIndex, items.length) + 1).padStart(2, "0")} / ${String(items.length).padStart(2, "0")}`}</span>
                      </div>
                    </article>
                  );
                })}
              </div>
              <div className="cascade-ui">
                <button className="cascade-btn cascade-prev" type="button" aria-label="Previous tattoo image" onClick={() => setPosition((value) => value - 1)}>←</button>
                <button className="cascade-btn cascade-next" type="button" aria-label="Next tattoo image" onClick={() => setPosition((value) => value + 1)}>→</button>
              </div>
            </div>
          </div>
        </div>
        <p className="work-note">
          {error
            ? `Gallery notice: ${error}`
            : isPublished
            ? "Studio uploads appear alongside reference photography; references are not confirmed client work."
            : "Reference photography only — these are not confirmed Tattoo Ceylon tattoos or client work."}
        </p>
        {isPublished && (
          <a className="text-link full-gallery-link" href="/gallery">
            View the full gallery <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>
    </section>
  );
}

function PhotoStrip({ items, reverse, label }: { items: GalleryItem[]; reverse: boolean; label: string }) {
  const { markImageUnavailable } = useGallery();
  const { portraitImages, markImagePortrait } = usePortraitImages();
  const className = reverse ? "photo-strip photo-strip--reverse" : "photo-strip";
  return (
    <section className={className} aria-label={label}>
      <div className="photo-strip-track">
        {[false, true].map((duplicate) => (
          <div className="photo-strip-group" aria-hidden={duplicate || undefined} key={duplicate ? "duplicate" : "photos"}>
            {items.map((item, index) => (
              <figure
                className={portraitImages.has(item.imageUrl) ? "photo-strip-portrait" : undefined}
                key={`${item.imageUrl}-${index}`}
              >
                {portraitImages.has(item.imageUrl) && (
                  <img
                    className="photo-strip-backdrop"
                    src={item.imageUrl}
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                  />
                )}
                <img
                  className="photo-strip-image"
                  src={item.imageUrl}
                  alt={duplicate ? "" : item.altText || item.caption || "Tattoo by Tattoo Ceylon"}
                  loading="lazy"
                  onLoad={(event) => {
                    const { naturalWidth, naturalHeight } = event.currentTarget;
                    if (naturalHeight > naturalWidth) markImagePortrait(item.imageUrl);
                  }}
                  onError={() => markImageUnavailable(item.imageUrl)}
                />
              </figure>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

export function PhotoStrips() {
  const { items } = useGallery();
  const recent = items.slice(0, 12);
  const earlier = items.slice(12, 24);
  return (
    <>
      <PhotoStrip items={recent} reverse={false} label="Tattoo imagery gallery" />
      <PhotoStrip
        items={earlier.length > 0 ? earlier : [...recent].reverse()}
        reverse
        label="More tattoo imagery"
      />
    </>
  );
}
