import { useEffect, useState } from "react";
import "./branded-loading.css";

export default function BrandedLoadingScreen() {
  const [error, setError] = useState(null);

  useEffect(() => {
    const handleError = () => {
      setError("Unable to load BlacqVibes Radio. Please refresh the page.");
    };
    window.addEventListener("error", handleError);
    return () => window.removeEventListener("error", handleError);
  }, []);

  return (
    <div className="branded-loading-screen" role="status" aria-label="Loading BlacqVibes Radio">
      <div className="branded-loading-screen__overlay">
        <div className="branded-loading-screen__content">
          <div className="branded-loading-screen__logo-container">
            <img
              alt="BlacqVibes Radio logo"
              className="branded-loading-screen__logo"
              src="/logo.png"
            />
          </div>
          <div className="branded-loading-screen__tagline">
            THE SOUND OF A NEW GENERATION
          </div>
          <div className="branded-loading-screen__equalizer">
            <span className="eq-bar eq-bar-1" />
            <span className="eq-bar eq-bar-2" />
            <span className="eq-bar eq-bar-3" />
            <span className="eq-bar eq-bar-4" />
            <span className="eq-bar eq-bar-5" />
            <span className="eq-bar eq-bar-6" />
            <span className="eq-bar eq-bar-7" />
          </div>
        </div>
        {error && (
          <p className="branded-loading-screen__error">{error}</p>
        )}
      </div>
    </div>
  );
}
