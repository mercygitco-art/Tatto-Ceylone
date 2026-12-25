import type { Metadata } from "next";
import { FullGallerySection, GalleryProvider } from "@/app/ui/gallery";
import SiteEffects from "@/app/ui/site-effects";
import SiteHeader from "@/app/ui/site-header";
import { socialProfiles } from "@/app/ui/social-links";
import SocialIcon from "@/app/ui/social-icon";

export const metadata: Metadata = {
  title: "Studio Gallery — Tattoo Ceylon",
  description: "Explore tattoo artwork shared by Tattoo Ceylon in Colombo, Sri Lanka.",
  openGraph: {
    title: "Studio Gallery — Tattoo Ceylon",
    description: "Explore tattoo artwork shared by Tattoo Ceylon in Colombo, Sri Lanka.",
    type: "website",
  },
};

export default function GalleryPage() {
  return (
    <GalleryProvider>
      <SiteEffects />
      <div className="gallery-page">
        <SiteHeader isHome={false} />
        <main>
          <FullGallerySection />
        </main>
        <footer className="footer">
          <div className="wrap footer-main">
            <div className="footer-copy">
              <a className="brand" href="/">
                <strong>TATTOO CEYLON</strong><small>COLOMBO · SRI LANKA</small>
              </a>
              <nav className="footer-social" aria-label="Social media">
                {socialProfiles.map(({ name, href }) => (
                  <a
                    key={name}
                    className="footer-social-link"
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
            </div>
            <nav className="footer-nav" aria-label="Footer navigation">
              <a href="/">Home</a><a href="/#services">Services</a><a href="/gallery">Gallery</a><a href="/#visit">Visit</a>
            </nav>
          </div>
          <div className="wrap footer-bottom">
            <p>© <span id="year" /> Tattoo Ceylon</p>
            <p>Colombo · Sri Lanka · By appointment</p>
          </div>
        </footer>
      </div>
    </GalleryProvider>
  );
}
