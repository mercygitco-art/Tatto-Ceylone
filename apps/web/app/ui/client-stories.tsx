"use client";

import { useEffect, useRef, useState } from "react";

const sampleFeedback = [
  {
    quote: "I felt heard from the first conversation, and the design came together in a way that felt personal to me.",
    context: "Custom design",
  },
  {
    quote: "The fine-line details were handled with care, and I felt comfortable throughout the appointment.",
    context: "Fine line",
  },
  {
    quote: "I appreciated being part of the design process and having time to discuss placement and details.",
    context: "One-to-one planning",
  },
];

export default function ClientStories() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isNearViewport, setIsNearViewport] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(true);
  const sectionRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const activeFeedback = sampleFeedback[activeIndex];

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setPrefersReducedMotion(preference.matches);
    updatePreference();
    preference.addEventListener("change", updatePreference);
    return () => preference.removeEventListener("change", updatePreference);
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    if (!("IntersectionObserver" in window)) {
      setIsNearViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => setIsNearViewport(entry.isIntersecting),
      { rootMargin: "160px 0px" },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!isNearViewport || prefersReducedMotion) {
      video.pause();
      return;
    }

    video.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "AbortError") return;
      console.error("Unable to play the client stories background video.", error);
    });
  }, [isNearViewport, prefersReducedMotion]);

  useEffect(() => {
    if (!isNearViewport || prefersReducedMotion) return;
    const timer = window.setTimeout(() => {
      setActiveIndex((index) => (index + 1) % sampleFeedback.length);
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [activeIndex, isNearViewport, prefersReducedMotion]);

  function showPrevious() {
    setActiveIndex((index) => (index - 1 + sampleFeedback.length) % sampleFeedback.length);
  }

  function showNext() {
    setActiveIndex((index) => (index + 1) % sampleFeedback.length);
  }

  return (
    <section
      className="client-stories"
      id="visit"
      aria-labelledby="testimonials-title"
      ref={sectionRef}
    >
      <video
        className="client-stories-video"
        ref={videoRef}
        muted
        loop
        playsInline
        preload={isNearViewport && !prefersReducedMotion ? "metadata" : "none"}
        aria-hidden="true"
        tabIndex={-1}
      >
        <source src="/assets/client-stories-bg.mp4" type="video/mp4" />
      </video>
      <div className="client-stories-content wrap">
        <header className="client-stories-heading" data-reveal>
          <p className="eyebrow">Client stories</p>
          <h2 id="testimonials-title">Good work speaks <em>for itself.</em></h2>
        </header>

        <div className="testimonial-carousel" data-reveal>
          <button
            className="testimonial-nav"
            type="button"
            aria-label="Previous sample feedback"
            onClick={showPrevious}
          >
            <span aria-hidden="true">←</span>
          </button>
          <article className="testimonial-card">
            <div className="testimonial-card-content" key={activeIndex}>
              <span className="testimonial-sample-label">Sample feedback</span>
              <blockquote>
                <span className="testimonial-quote-mark" aria-hidden="true">“</span>
                <p>{activeFeedback.quote}</p>
              </blockquote>
              <div className="testimonial-attribution">
                <strong>Sample client</strong>
                <span>{activeFeedback.context}</span>
              </div>
              <span className="testimonial-count">
                {String(activeIndex + 1).padStart(2, "0")} / {String(sampleFeedback.length).padStart(2, "0")}
              </span>
            </div>
          </article>
          <button
            className="testimonial-nav"
            type="button"
            aria-label="Next sample feedback"
            onClick={showNext}
          >
            <span aria-hidden="true">→</span>
          </button>
        </div>

      </div>
    </section>
  );
}
