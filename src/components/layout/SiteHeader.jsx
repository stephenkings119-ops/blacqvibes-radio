import { useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { navigationItems } from "../../app/navigation";
import { useSiteSettings } from "../../data/siteSettingsContext.js";
import MobileNavigation from "./MobileNavigation";

function SiteHeader() {
  const { brand, station } = useSiteSettings();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuButtonRef = useRef(null);

  function closeMenu() {
    setIsMenuOpen(false);
  }

  useEffect(() => {
    if (!isMenuOpen) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        closeMenu();
        menuButtonRef.current?.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMenuOpen]);

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link
          className="brand-lockup"
          to="/"
          aria-label={`${station.name} home`}
          onClick={closeMenu}
        >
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
            <span className="brand-lockup__detail">
              {brand.descriptor}
            </span>
          </span>
        </Link>

        <nav className="desktop-navigation" aria-label="Main navigation">
          {navigationItems.map(({ label, to, live }) => (
            <NavLink
              className={({ isActive }) =>
                [
                  "navigation-link",
                  live && "navigation-link--live",
                  isActive && "is-active",
                ]
                  .filter(Boolean)
                  .join(" ")
              }
              end={to === "/"}
              key={to}
              to={to}
            >
              {label}
            </NavLink>
          ))}
        </nav>

        <button
          aria-controls="mobile-navigation"
          aria-expanded={isMenuOpen}
          aria-label={isMenuOpen ? "Close navigation" : "Open navigation"}
          className={`menu-toggle${isMenuOpen ? " is-open" : ""}`}
          onClick={() => setIsMenuOpen((open) => !open)}
          ref={menuButtonRef}
          type="button"
        >
          <span />
          <span />
          <span className="visually-hidden">
            {isMenuOpen ? "Close menu" : "Open menu"}
          </span>
        </button>

        <MobileNavigation
          isOpen={isMenuOpen}
          items={navigationItems}
          onClose={closeMenu}
        />
      </div>
    </header>
  );
}

export default SiteHeader;
