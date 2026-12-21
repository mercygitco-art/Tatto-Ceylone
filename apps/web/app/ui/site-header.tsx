"use client";

import { useEffect, useState } from "react";

const links = [
  ["Services", "#services"],
  ["Gallery", "#work"],
  ["The studio", "#studio"],
  ["Artists", "#artists"],
  ["Visit", "#visit"],
];

export default function SiteHeader() {
  const [open, setOpen] = useState(false);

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
          <a className="brand" href="#home" aria-label="Tattoo Ceylon home">
            <strong>TATTOO CEYLON</strong><small>COLOMBO · SRI LANKA</small>
          </a>
          <div className="header-actions">
            <a className="nav-book" href="#visit">Booking info</a>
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
