import { useEffect } from "react";

// Independent favicon rotation order: DISCOVERY (initial) -> SKY S -> PORTAL -> repeat.
const FAVICON_SEQUENCE = [
  "/brand/logo-discovery.svg?icon=discovery&v=2",
  "/brand/logo-sky-s.svg?icon=sky-s&v=2",
  "/brand/logo-portal.svg?icon=portal&v=2",
];

const FAVICON_INTERVAL_MS = 7000;

function replaceSvgFavicon(href) {
  // Remove competing static PNG/ICO icon hints so Chromium/Firefox repaint the live SVG icon.
  document.head
    .querySelectorAll('link[rel="icon"][type="image/png"], link[rel="icon"][sizes="any"]')
    .forEach((el) => el.remove());

  const existing = document.head.querySelectorAll(
    'link[rel="icon"][type="image/svg+xml"], link[rel="shortcut icon"]',
  );
  existing.forEach((el) => el.remove());

  const link = document.createElement("link");
  link.rel = "icon";
  link.type = "image/svg+xml";
  link.setAttribute("data-soraix-favicon", "dynamic");
  link.href = href;
  document.head.appendChild(link);
}

export function useDynamicFavicon() {
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;

    let index = 0;
    replaceSvgFavicon(FAVICON_SEQUENCE[index]);

    const timer = window.setInterval(() => {
      index = (index + 1) % FAVICON_SEQUENCE.length;
      replaceSvgFavicon(FAVICON_SEQUENCE[index]);
    }, FAVICON_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, []);
}
