import { useEffect } from "react";

// Independent favicon rotation order: DISCOVERY (initial) -> SKY S -> PORTAL -> repeat.
const FAVICON_SEQUENCE = [
  "/brand/logo-discovery.svg?icon=discovery&v=2",
  "/brand/logo-sky-s.svg?icon=sky-s&v=2",
  "/brand/logo-portal.svg?icon=portal&v=2",
];

const DARK_FAVICON_SEQUENCE = [
  "/brand/dark-discovery.svg?icon=discovery&v=1",
  "/brand/dark-sky-s.svg?icon=sky-s&v=1",
  "/brand/dark-portal.svg?icon=portal&v=1",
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

export function useDynamicFavicon(theme = "glass") {
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;

    const sequence = theme === "soraix-dark" ? DARK_FAVICON_SEQUENCE : FAVICON_SEQUENCE;
    let index = 0;
    replaceSvgFavicon(sequence[index]);

    const timer = window.setInterval(() => {
      index = (index + 1) % sequence.length;
      replaceSvgFavicon(sequence[index]);
    }, FAVICON_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [theme]);
}
