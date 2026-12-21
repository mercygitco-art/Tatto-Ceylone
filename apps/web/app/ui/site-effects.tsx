"use client";

import { useEffect } from "react";

export default function SiteEffects() {
  useEffect(() => {
    const revealItems = document.querySelectorAll<HTMLElement>("[data-reveal]");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let observer: IntersectionObserver | undefined;

    if ("IntersectionObserver" in window && !reducedMotion) {
      observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("revealed");
            observer?.unobserve(entry.target);
          }
        });
      }, { threshold: 0.14 });
      revealItems.forEach((item) => observer?.observe(item));
    } else {
      revealItems.forEach((item) => item.classList.add("revealed"));
    }

    const heroArt = document.querySelector<HTMLElement>(".hero-art");
    const heroHeader = document.querySelector<HTMLElement>(".hero-header");
    const year = document.querySelector<HTMLElement>("#year");
    if (year) year.textContent = String(new Date().getFullYear());

    let frame = 0;
    function updateScrollMotion() {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        const scrollable = document.documentElement.scrollHeight - window.innerHeight;
        document.body.style.setProperty(
          "--scroll-progress",
          scrollable > 0 ? String(window.scrollY / scrollable) : "0",
        );
        heroHeader?.classList.toggle("scrolled", window.scrollY > 24);
        if (!reducedMotion) {
          heroArt?.style.setProperty("--parallax-y", `${Math.min(window.scrollY * 0.13, 110)}px`);
        }
        frame = 0;
      });
    }

    window.addEventListener("scroll", updateScrollMotion, { passive: true });
    window.addEventListener("resize", updateScrollMotion);
    updateScrollMotion();

    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", updateScrollMotion);
      window.removeEventListener("resize", updateScrollMotion);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
