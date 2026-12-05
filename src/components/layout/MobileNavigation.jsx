import { NavLink } from "react-router-dom";
import { siteConfig } from "../../config/site";

function MobileNavigation({ isOpen, items, onClose }) {
  return (
    <>
      {isOpen && (
        <button
          aria-label="Close navigation menu"
          className="mobile-navigation__backdrop"
          onClick={onClose}
          type="button"
        />
      )}

      <nav
        aria-label="Mobile navigation"
        className="mobile-navigation"
        hidden={!isOpen}
        id="mobile-navigation"
      >
        <div className="mobile-navigation__heading">
          <span>EXPLORE</span>
          <span className="mobile-navigation__location">
            {siteConfig.brand.mobileLocation}
          </span>
        </div>
        <ul className="mobile-navigation__list">
          {items.map(({ label, to, live }, index) => (
            <li key={to}>
              <NavLink
                className={({ isActive }) =>
                  [
                    "mobile-navigation__link",
                    live && "mobile-navigation__link--live",
                    isActive && "is-active",
                  ]
                    .filter(Boolean)
                    .join(" ")
                }
                end={to === "/"}
                onClick={onClose}
                to={to}
              >
                <span className="mobile-navigation__index">
                  0{index + 1}
                </span>
                <span>{label}</span>
                <span aria-hidden="true" className="mobile-navigation__arrow">
                  ↗
                </span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}

export default MobileNavigation;
