import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";

// Navbar logo rotation order: SKY S (primary) -> PORTAL -> DISCOVERY -> repeat.
const BRAND_LOGOS = [
  { id: "sky-s", src: "/brand/logo-sky-s.svg", alt: "" },
  { id: "portal", src: "/brand/logo-portal.svg", alt: "" },
  { id: "discovery", src: "/brand/logo-discovery.svg", alt: "" },
];

const NAVBAR_ROTATE_MS = 5000;

export default function Brand({ mode = "anime" }) {
  const name = mode[0].toUpperCase() + mode.slice(1);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const motionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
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
        setActiveIndex(0);
        return;
      }
      timer = window.setInterval(() => {
        setActiveIndex((prev) => (prev + 1) % BRAND_LOGOS.length);
      }, NAVBAR_ROTATE_MS);
    };

    start();
    motionQuery?.addEventListener?.("change", start);

    return () => {
      stop();
      motionQuery?.removeEventListener?.("change", start);
    };
  }, []);

  return (
    <Link
      to="/"
      className="logo soraix-brand"
      data-brand-mode={mode}
      aria-label={`SoraiX ${name} home`}
    >
      <span
        className="soraix-mark soraix-mark-stack"
        data-active-logo={BRAND_LOGOS[activeIndex].id}
        aria-hidden="true"
      >
        {BRAND_LOGOS.map((logo, index) => (
          <img
            key={logo.id}
            src={logo.src}
            alt={logo.alt}
            width="44"
            height="44"
            decoding="sync"
            loading="eager"
            draggable="false"
            className={`soraix-mark-layer${index === activeIndex ? " is-active" : ""}`}
          />
        ))}
      </span>
      <span className="soraix-lockup">
        <span className="soraix-wordmark">
          Sorai<span className="soraix-letter-x">X</span>
        </span>
        <small className="brand-mode">{name}</small>
      </span>
    </Link>
  );
}
