import { GalleryProvider, GallerySection, PhotoStrips } from "@/app/ui/gallery";
import ClientStories from "@/app/ui/client-stories";
import SiteEffects from "@/app/ui/site-effects";
import SiteHeader from "@/app/ui/site-header";
import { socialProfiles } from "@/app/ui/social-links";
import SocialIcon from "@/app/ui/social-icon";

export default function HomePage() {
  return (
    <GalleryProvider>
      <SiteEffects />
      <main>
        <section className="hero" id="home" aria-labelledby="hero-title">
          <div className="hero-art" aria-hidden="true" />
          <SiteHeader />
          <div className="wrap hero-grid">
            <div className="hero-copy">
              <p className="eyebrow">Tattoo Ceylon · Colombo</p>
              <h1 id="hero-title">Custom tattooing by Tattoo Ceylon in Colombo</h1>
              <div className="hero-type-window" aria-hidden="true">
                <div className="hero-type-track">
                  <span className="hero-type-line">Tattoo</span>
                  <span className="hero-type-line">Ceylon</span>
                  <span className="hero-type-line">Custom</span>
                </div>
              </div>
              <div className="hero-bottom">
                <p>Fine line, blackwork and custom designs. By appointment in Colombo.</p>
                <a className="button" href="#work">
                  Explore the work <span aria-hidden="true">↓</span>
                </a>
              </div>
            </div>
          </div>
          <span className="scroll-cue" aria-hidden="true" />
        </section>

        <div className="marquee" aria-label="Tattoo Ceylon services">
          <div className="marquee-track">
            <div className="marquee-group">
              <span>Custom Tattoo Design</span><i className="marquee-diamond" aria-hidden="true" />
              <span>Fine Line</span><i className="marquee-diamond" aria-hidden="true" />
              <span>Black and Grey</span><i className="marquee-diamond" aria-hidden="true" />
              <span>Blackwork</span><i className="marquee-diamond" aria-hidden="true" />
            </div>
            <div className="marquee-group" aria-hidden="true">
              <span>Custom Tattoo Design</span><i className="marquee-diamond" />
              <span>Fine Line</span><i className="marquee-diamond" />
              <span>Black and Grey</span><i className="marquee-diamond" />
              <span>Blackwork</span><i className="marquee-diamond" />
            </div>
          </div>
        </div>

        <section className="services" id="services" aria-labelledby="services-title">
          <div className="wrap">
            <div className="services-head" data-reveal>
              <div><p className="eyebrow">Services</p><h2 id="services-title">Made to <em>wear.</em></h2></div>
              <p className="services-note">Design, placement and tattooing, discussed with you before we begin.</p>
            </div>
            <div className="service-grid">
              <a className="service-card" href="#work" data-reveal>
                <span className="service-icon" aria-hidden="true">
                  <svg viewBox="0 0 48 48" fill="none"><path d="M11 7h20l6 6v28H11zM31 7v7h6M17 23h14M17 29h14M17 35h8" stroke="currentColor" strokeWidth="1.5" /><path d="m8 36 15-15 4 4-15 15-6 2z" stroke="currentColor" strokeWidth="1.5" /></svg>
                </span>
                <span>01 / Design</span><h3>Custom design</h3>
                <p>Original artwork shaped around your idea, placement and scale.</p>
              </a>
              <a className="service-card" href="#work" data-reveal>
                <span className="service-icon" aria-hidden="true">
                  <svg viewBox="0 0 48 48" fill="none"><path d="m14 34 18-21 5 4-18 21-7 3zM28 17l5 4M12 30l6 4M24 25l5 4M18 37l4 4" stroke="currentColor" strokeWidth="1.5" /><circle cx="35" cy="10" r="2" fill="currentColor" /></svg>
                </span>
                <span>02 / Tattoo</span><h3>Tattooing</h3>
                <p>A personal piece, created with care and attention to detail.</p>
              </a>
              <a className="service-card" href="#work" data-reveal>
                <span className="service-icon" aria-hidden="true">
                  <svg viewBox="0 0 48 48" fill="none"><path d="M24 7c9.4 0 17 7.6 17 17s-7.6 17-17 17S7 33.4 7 24 14.6 7 24 7Z" stroke="currentColor" strokeWidth="1.5" /><path d="M24 7v34M24 7c-5.8 4.1-9 10-9 17s3.2 12.9 9 17M24 7c5.8 4.1 9 10 9 17s-3.2 12.9-9 17M8 24h32" stroke="currentColor" strokeWidth="1.2" /></svg>
                </span>
                <span>03 / Detail</span><h3>Fine line</h3>
                <p>Delicate linework with a clean, considered finish.</p>
              </a>
              <a className="service-card" href="#work" data-reveal>
                <span className="service-icon" aria-hidden="true">
                  <svg viewBox="0 0 48 48" fill="none"><path d="M9 9h30v30H9z" stroke="currentColor" strokeWidth="1.5" /><path d="M9 9h15v15H9zM24 24h15v15H24z" fill="currentColor" /><path d="M24 9v30M9 24h30" stroke="currentColor" strokeWidth="1.2" /></svg>
                </span>
                <span>04 / Contrast</span><h3>Blackwork</h3>
                <p>Bold shapes and confident contrast, made to stand out.</p>
              </a>
            </div>
          </div>
        </section>

        <GallerySection />

        <section className="studio" id="studio" aria-labelledby="studio-title">
          <div className="wrap studio-grid">
            <div className="studio-visuals" data-reveal>
              <figure className="studio-photo studio-photo-main">
                <img src="/assets/tattoo-gallery-session.jpg" alt="Tattoo session in progress; reference image, not a Tattoo Ceylon studio photograph" loading="lazy" />
                <figcaption>Tattoo session · visual reference</figcaption>
              </figure>
              <figure className="studio-photo studio-photo-detail">
                <img src="/assets/FK_BLOG_Tattoo_Machine_Glossary_-_Common_Machine_Terms_Explained_Simply_Blog_Cover_Images.webp" alt="Tattoo machine close-up, equipment reference image" loading="lazy" />
                <figcaption>Tattoo equipment · reference image</figcaption>
              </figure>
              <span className="studio-stamp">TATTOO CEYLON<br />COLOMBO · SRI LANKA</span>
            </div>
            <div className="studio-copy" data-reveal>
              <p className="eyebrow">The studio</p>
              <h2 id="studio-title">Start with a <em>conversation.</em></h2>
              <p>Bring a sketch, a reference, or just an idea. We’ll talk through design and placement before your appointment.</p>
              <a className="text-link" href="#visit">Plan your visit <span aria-hidden="true">↗</span></a>
              <div className="studio-facts">
                <div><span>Location</span><strong>Colombo, Sri Lanka</strong></div>
                <div><span>Visits</span><strong>By appointment</strong></div>
              </div>
            </div>
          </div>
        </section>

        <section className="artists" id="artists" aria-labelledby="artists-title">
          <div className="wrap">
            <div className="artists-head" data-reveal>
              <div><p className="eyebrow">The people</p><h2 id="artists-title">Our <em>Artist</em></h2></div>
              <p className="artists-intro">A custom tattoo is a collaboration between you and your artist.</p>
            </div>
            <div className="artist-profile" data-reveal>
              <figure className="artist-profile-photo">
                <img src="/assets/tattoo-ceylon-artist.jpg" alt="Tattoo Ceylon artist in the Colombo studio" loading="lazy" />
                <figcaption>In the studio · Colombo, Sri Lanka</figcaption>
              </figure>
              <div className="artist-profile-info">
                <span>Person behind the needle</span>
                <h3><span>Yasheera</span><em>Rangana Dias</em></h3>
                <div className="artist-profile-facts">
                  <div><span>Years of experience</span><strong>10+</strong></div>
                  <div><span>Satisfied clients</span><strong>10K+</strong></div>
                </div>
              </div>
              <div className="artist-specialties">
                <article className="artist-specialty">
                  <span aria-hidden="true">I</span>
                  <h4>Custom design</h4>
                  <p>Original artwork shaped around your idea, placement and scale.</p>
                </article>
                <article className="artist-specialty">
                  <span aria-hidden="true">II</span>
                  <h4>Fine line</h4>
                  <p>Delicate linework with a clean, considered finish.</p>
                </article>
                <article className="artist-specialty">
                  <span aria-hidden="true">III</span>
                  <h4>Blackwork</h4>
                  <p>Bold shapes and confident contrast, made to stand out.</p>
                </article>
                <article className="artist-specialty">
                  <span aria-hidden="true">IV</span>
                  <h4>One-to-one planning</h4>
                  <p>Talk through your idea and the details before your appointment.</p>
                </article>
              </div>
            </div>
          </div>
        </section>

        <ClientStories />

        <PhotoStrips />
      </main>
      <footer className="footer">
        <div className="wrap footer-main">
          <div className="footer-copy">
            <a className="brand" href="#home"><strong>TATTOO CEYLON</strong><small>COLOMBO · SRI LANKA</small></a>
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
            <a href="#home">Home</a><a href="#services">Services</a><a href="/gallery">Gallery</a><a href="#studio">Studio</a><a href="#artists">Artists</a><a href="#visit">Visit</a>
          </nav>
        </div>
        <div className="wrap footer-bottom">
          <p>© <span id="year" /> Tattoo Ceylon</p>
          <p>Colombo · Sri Lanka · By appointment</p>
        </div>
      </footer>
    </GalleryProvider>
  );
}
