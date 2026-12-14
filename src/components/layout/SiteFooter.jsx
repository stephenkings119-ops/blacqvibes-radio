import { Link } from "react-router-dom";
import { navigationItems } from "../../app/navigation";
import { useSiteSettings } from "../../data/siteSettingsContext.js";
import Container from "../ui/Container";
import SocialIcon from "../ui/SocialIcon.jsx";

const copyrightYear = new Date().getFullYear();

function SiteFooter() {
  const { brand, contact, socialLinks, station } = useSiteSettings();

  return (
    <footer className="site-footer">
      <Container className="site-footer__inner">
        <div className="site-footer__brand">
          <Link className="brand-lockup" to="/">
            <img
              alt=""
              className="brand-lockup__logo"
              decoding="async"
              height="841"
              sizes="(max-width: 40rem) 48px, 64px"
              src="/logo-320.png"
              srcSet="/logo-320.png 320w, /logo.png 900w"
              width="900"
            />
            <span className="brand-lockup__text">
              <span className="brand-lockup__name">{brand.name}</span>
              <span className="brand-lockup__detail">{brand.descriptor}</span>
            </span>
          </Link>
          <p>{station.footerTagline}</p>

          <div className="site-footer__contact">
            {contact.email.href && <a href={contact.email.href}>{contact.email.label}</a>}
            {contact.whatsapp.href && <a href={contact.whatsapp.href} rel="noreferrer" target="_blank">{contact.whatsapp.label || "WhatsApp"}</a>}
            <nav aria-label="Social media" className="site-footer__social">
              {socialLinks.map(({ href, label, platform }) => (
                <a
                  aria-label={`${label} (opens in a new tab)`}
                  href={href}
                  key={`${platform}-${href}-${label}`}
                  rel="noreferrer noopener"
                  target="_blank"
                  title={label}
                >
                  <SocialIcon platform={platform} />
                  <span className="site-footer__social-label">{label}</span>
                </a>
              ))}
            </nav>
          </div>
        </div>

        <nav aria-label="Footer navigation" className="site-footer__navigation">
          {navigationItems.map(({ label, to }) => (
            <Link key={to} to={to}>
              {label}
            </Link>
          ))}
        </nav>

        <div className="site-footer__bottom">
          <span>
            © {copyrightYear} {brand.stationName}
          </span>
          <span>{brand.location}</span>
        </div>
      </Container>
    </footer>
  );
}

export default SiteFooter;
