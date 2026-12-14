export const SERVICE_WORKER_URL = "/sw.js";
export const UPDATE_CHECK_INTERVAL_MS = 60000;
export const UPDATE_SNOOZE_MS = 30 * 60 * 1000;
export const UPDATE_RELOAD_FALLBACK_MS = 4000;
export const SNOOZE_STORAGE_KEY = "blacqvibes-pwa-update-snoozed-until";

export function selectWaitingWorker(registration, controller) {
  if (!registration || !registration.waiting) return null;
  if (!controller) return null;
  return registration.waiting;
}

export function isUpdateSnoozed(storage, now = Date.now()) {
  if (!storage) return false;
  try {
    const until = Number(storage.getItem(SNOOZE_STORAGE_KEY));
    return Number.isFinite(until) && until > now;
  } catch {
    return false;
  }
}

export function snoozeUpdatePrompt(storage, now = Date.now(), snoozeMs = UPDATE_SNOOZE_MS) {
  if (!storage) return;
  try {
    storage.setItem(SNOOZE_STORAGE_KEY, String(now + snoozeMs));
  } catch {
  }
}

export function shouldReloadAfterControllerChange({ userInitiated, alreadyReloaded }) {
  return Boolean(userInitiated) && !alreadyReloaded;
}

export async function checkForServiceWorkerUpdate(registration, { isOnline = true } = {}) {
  if (!registration || typeof registration.update !== "function" || !isOnline) return false;
  try {
    await registration.update();
    return true;
  } catch {
    return false;
  }
}
