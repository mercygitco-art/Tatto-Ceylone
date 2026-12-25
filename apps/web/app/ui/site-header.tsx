"use client";

import { useEffect, useState } from "react";
import { socialProfiles } from "@/app/ui/social-links";
import SocialIcon from "@/app/ui/social-icon";

const homeLinks = [
  ["Services", "#services"],
  ["Gallery", "/gallery"],
  ["The studio", "#studio"],
  ["Artists", "#artists"],
  ["Visit", "#visit"],
];

const galleryLinks = [
  ["Services", "/#services"],
  ["Gallery", "/gallery"],
  ["The studio", "/#studio"],
  ["Artists", "/#artists"],
  ["Visit", "/#visit"],
];

export default function SiteHeader({ isHome = true }: { isHome?: boolean }) {
  const [open, setOpen] = useState(false);
  const links = isHome ? homeLinks : galleryLinks;

  useEffect(() => {
    document.body.classList.toggle("menu-open", open);
    return () => document.body.classList.remove("menu-open");
  }, [open]);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, []);

  return (
    <>
      <header className="hero-header">
        <div className="wrap hero-nav">
          <a className="brand" href={isHome ? "#home" : "/"} aria-label="Tattoo Ceylon home">
            <strong>TATTOO CEYLON</strong><small>COLOMBO · SRI LANKA</small>
          </a>
          <div className="header-actions">
            <nav className="header-social" aria-label="Social media">
              {socialProfiles.map(({ name, href }) => (
                <a
                  key={name}
                  className="header-social-link"
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${name} (opens in a new tab)`}
                  title={name}
                >
                  <SocialIcon name={name} />
                </a>
              ))}
            </nav>
            <button
              className="menu-toggle"
              type="button"
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              aria-controls="menu-panel"
              onClick={() => setOpen((value) => !value)}
            >
              <span className="menu-icon" aria-hidden="true"><i /><i /></span>
              <span className="menu-toggle-label">Menu</span>
            </button>
          </div>
        </div>
      </header>
      <div
        className={`menu-panel${open ? " open" : ""}`}
        id="menu-panel"
        aria-hidden={!open}
        inert={!open}
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
        }}
      >
        <nav aria-label="Main navigation">
          {links.map(([label, href]) => <a key={href} href={href}>{label}</a>)}
        </nav>
      </div>
    </>
  );
}
