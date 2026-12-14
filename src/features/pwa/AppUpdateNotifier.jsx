import { useEffect, useRef, useState } from "react";
import {
  SERVICE_WORKER_URL,
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_RELOAD_FALLBACK_MS,
  checkForServiceWorkerUpdate,
  isUpdateSnoozed,
  selectWaitingWorker,
  shouldReloadAfterControllerChange,
  snoozeUpdatePrompt,
} from "./updateDetection.js";
import "./app-update-notifier.css";

export default function AppUpdateNotifier() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updating, setUpdating] = useState(false);
  const registrationRef = useRef(null);
  const userInitiatedRef = useRef(false);
  const reloadStartedRef = useRef(false);
  const checkingRef = useRef(false);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return undefined;

    let cancelled = false;
    let intervalId;

    const maybeShowPrompt = () => {
      const registration = registrationRef.current;
      if (!registration || cancelled) return;
      const waiting = selectWaitingWorker(registration, navigator.serviceWorker.controller);
      if (!waiting) return;
      if (isUpdateSnoozed(window.sessionStorage, Date.now())) return;
      setUpdateAvailable(true);
    };

    const watchedWorkers = new WeakSet();
    const watchInstallingWorker = (worker) => {
      if (!worker || watchedWorkers.has(worker)) return;
      watchedWorkers.add(worker);
      worker.addEventListener("statechange", () => {
        if (worker.state === "installed") maybeShowPrompt();
      });
    };

    const runUpdateCheck = async () => {
      const registration = registrationRef.current;
      if (!registration || checkingRef.current) return;
      checkingRef.current = true;
      try {
        await checkForServiceWorkerUpdate(registration, { isOnline: navigator.onLine });
        if (!cancelled) {
          watchInstallingWorker(registration.installing);
          maybeShowPrompt();
        }
      } finally {
        checkingRef.current = false;
      }
    };

    const handleControllerChange = () => {
      if (cancelled) return;
      if (!shouldReloadAfterControllerChange({
        userInitiated: userInitiatedRef.current,
        alreadyReloaded: reloadStartedRef.current,
      })) return;
      reloadStartedRef.current = true;
      window.location.reload();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") void runUpdateCheck();
    };

    const handleFocus = () => { void runUpdateCheck(); };
    const handleOnline = () => { void runUpdateCheck(); };

    const handleUpdateFound = () => {
      watchInstallingWorker(registrationRef.current?.installing);
    };

    navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);

    navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: "/" })
      .then((registration) => {
        if (cancelled) return;
        registrationRef.current = registration;
        registration.addEventListener("updatefound", handleUpdateFound);
        watchInstallingWorker(registration.installing);
        maybeShowPrompt();
        void runUpdateCheck();
        intervalId = window.setInterval(() => {
          if (document.visibilityState === "visible") void runUpdateCheck();
        }, UPDATE_CHECK_INTERVAL_MS);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  function handleLater() {
    snoozeUpdatePrompt(window.sessionStorage, Date.now());
    setUpdateAvailable(false);
  }

  function handleUpdateNow() {
    if (updating || reloadStartedRef.current) return;
    const registration = registrationRef.current;
    const waiting = selectWaitingWorker(registration, navigator.serviceWorker.controller) || registration?.waiting;
    setUpdating(true);
    userInitiatedRef.current = true;
    if (waiting) {
      waiting.postMessage({ type: "SKIP_WAITING" });
    }
    window.setTimeout(() => {
      if (reloadStartedRef.current) return;
      reloadStartedRef.current = true;
      window.location.reload();
    }, UPDATE_RELOAD_FALLBACK_MS);
  }

  if (!updateAvailable) return null;

  return (
    <section aria-label="New version available" aria-live="polite" className="app-update-notifier">
      <div className="app-update-notifier__mark" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="app-update-notifier__copy">
        <strong>NEW VERSION AVAILABLE</strong>
        <p>A new version of BlacqVibes Radio is ready.</p>
      </div>
      <div className="app-update-notifier__actions">
        <button
          className="app-update-notifier__update"
          disabled={updating}
          onClick={handleUpdateNow}
          type="button"
        >
          {updating ? "UPDATING…" : "UPDATE NOW"}
        </button>
        <button
          className="app-update-notifier__later"
          disabled={updating}
          onClick={handleLater}
          type="button"
        >
          LATER
        </button>
      </div>
    </section>
  );
}
