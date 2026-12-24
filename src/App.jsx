
import { useEffect, useState } from "react";
import { RouterProvider } from "react-router-dom";
import { router } from "./app/router";
import GlobalLoadingScreen from "./components/ui/GlobalLoadingScreen";

function App() {
  const [isInitialized, setIsInitialized] = useState(false);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    // Mark the app as initialized once React hydration and route setup complete.
    // The global loading screen shows during genuine initial load only.
    const timer = setTimeout(() => {
      setIsInitialized(true);
    }, 0);

    const handleError = (event) => {
      setLoadError(event?.message || "Unable to load BlacqVibes Radio.");
      setIsInitialized(true);
    };

    window.addEventListener("error", handleError);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("error", handleError);
    };
  }, []);

  if (!isInitialized && !loadError) {
    return <GlobalLoadingScreen />;
  }

  if (loadError) {
    return (
      <GlobalLoadingScreen />
    );
  }

  return <RouterProvider router={router} />;
}

export default App;
