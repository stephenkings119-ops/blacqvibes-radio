import "./global-loading-screen.css";

export default function GlobalLoadingScreen({ className = "" }) {
  return (
    <div
      className={`global-loading-screen ${className}`.trim()}
      role="status"
      aria-label="Loading BlacqVibes Radio"
    >
      <div className="global-loading-screen__overlay">
        <div className="global-loading-screen__content">
          <div className="global-loading-screen__brand">
            BLACQVIBES RADIO
          </div>
          <div className="global-loading-screen__tagline">
            THE SOUND OF A NEW GENERATION
          </div>
          <div className="global-loading-screen__supporting">
            Loading your experience…
          </div>
        </div>
      </div>
    </div>
  );
}
