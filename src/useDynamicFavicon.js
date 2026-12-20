import { useEffect } from "react";

// Independent favicon rotation order: DISCOVERY (initial) -> SKY S -> PORTAL -> repeat.
const FAVICON_SEQUENCE = [
  "/brand/logo-discovery.svg?icon=discovery",
  "/brand/logo-sky-s.svg?icon=sky-s",
  "/brand/logo-portal.svg?icon=portal",
];

const FAVICON_INTERVAL_MS = 7000;

function applyFavicon(href) {
  let link = document.head.querySelector('link[rel="icon"][type="image/svg+xml"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    link.type = "image/svg+xml";
    document.head.appendChild(link);
  }
  if (link.getAttribute("href") !== href) {
    link.setAttribute("href", href);
  }
}

export function useDynamicFavicon() {
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;

    // Ensure the initial favicon is always DISCOVERY on mount.
    applyFavicon(FAVICON_SEQUENCE[0]);

    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let index = 0;
    let timer = null;

    const stop = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    const start = () => {
      stop();
      if (motionQuery?.matches) {
        index = 0;
        applyFavicon(FAVICON_SEQUENCE[0]);
        return;
      }
      timer = window.setInterval(() => {
        index = (index + 1) % FAVICON_SEQUENCE.length;
        applyFavicon(FAVICON_SEQUENCE[index]);
      }, FAVICON_INTERVAL_MS);
    };

    start();
    motionQuery?.addEventListener?.("change", start);

    return () => {
      stop();
      motionQuery?.removeEventListener?.("change", start);
    };
  }, []);
}
