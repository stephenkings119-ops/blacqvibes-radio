import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import FloatingRadioPlayer from "../../features/live/FloatingRadioPlayer";
import AppUpdateNotifier from "../../features/pwa/AppUpdateNotifier.jsx";
import { RadioPlayerProvider } from "../../features/live/RadioPlayerProvider";
import { trackPageView } from "../../features/analytics/analyticsApi";
import SiteFooter from "./SiteFooter";
import SiteHeader from "./SiteHeader";
import { SiteSettingsProvider } from "../../data/siteSettingsContext.jsx";

function SiteLayout() {
  const { pathname } = useLocation();

  useEffect(() => {
    void trackPageView(pathname);
  }, [pathname]);

  return (
    <SiteSettingsProvider>
      <RadioPlayerProvider>
        <>
          <SiteHeader />
          <main className="site-main" id="main-content">
            <Outlet />
          </main>
          <SiteFooter />
          <FloatingRadioPlayer />
          <AppUpdateNotifier />
        </>
      </RadioPlayerProvider>
    </SiteSettingsProvider>
  );
}

export default SiteLayout;
