import { useEffect, useRef } from "react";

const ACTIVITY_KEY = "yagona-last-activity";
const NOTICE_KEY = "yagona-idle-notice";
const IDLE_MS = 30 * 60 * 1000;
const EVENTS = ["pointerdown", "keydown", "wheel", "touchstart"];

/** Shared through localStorage, so work in one tab keeps the other tabs signed in. */
export function touchActivity() {
  try {
    localStorage.setItem(ACTIVITY_KEY, String(Date.now()));
  } catch {
    /* storage unavailable */
  }
}

function idleFor() {
  const last = Number(localStorage.getItem(ACTIVITY_KEY) || 0);
  return last ? Date.now() - last : 0;
}

/** True once after an automatic sign-out: the login page explains what happened. */
export function takeIdleNotice() {
  try {
    const shown = sessionStorage.getItem(NOTICE_KEY) === "1";
    if (shown) window.setTimeout(() => sessionStorage.removeItem(NOTICE_KEY), 0);
    return shown;
  } catch {
    return false;
  }
}

/** Signs out after 30 minutes without a click, key or scroll, also when the tab is reopened later. */
export function useIdleLogout(enabled, onLogout) {
  const logout = useRef(onLogout);
  logout.current = onLogout;

  useEffect(() => {
    if (!enabled) return undefined;
    let done = false;
    let written = 0;

    function check() {
      if (done || idleFor() < IDLE_MS) return;
      done = true;
      sessionStorage.setItem(NOTICE_KEY, "1");
      logout.current();
    }
    function onActivity() {
      check();
      if (done || Date.now() - written < 10000) return;
      written = Date.now();
      touchActivity();
    }

    check();
    if (!done) touchActivity();
    const timer = window.setInterval(check, 30000);
    EVENTS.forEach((name) => window.addEventListener(name, onActivity, { passive: true }));
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      EVENTS.forEach((name) => window.removeEventListener(name, onActivity));
      document.removeEventListener("visibilitychange", check);
    };
  }, [enabled]);
}
