import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "./store";

// Navbar logo rotation order: SKY S (primary) -> PORTAL -> DISCOVERY -> repeat.
const BRAND_LOGOS = [
  { id: "sky-s", src: "/brand/logo-sky-s.svg?v=2", alt: "" },
  { id: "portal", src: "/brand/logo-portal.svg?v=2", alt: "" },
  { id: "discovery", src: "/brand/logo-discovery.svg?v=2", alt: "" },
];

const DARK_BRAND_LOGOS = [
  { id: "dark-sky-s", src: "/brand/dark-sky-s.svg?v=1", alt: "" },
  { id: "dark-portal", src: "/brand/dark-portal.svg?v=1", alt: "" },
  { id: "dark-discovery", src: "/brand/dark-discovery.svg?v=1", alt: "" },
];

const JP_MODE_LABELS = {
  anime: "アニメ",
  manga: "漫画",
  manhwa: "韓国漫画",
  manhua: "中国漫画",
  donghua: "動画",
};

const NAVBAR_ROTATE_MS = 5000;

export default function Brand({ mode = "anime" }) {
  const { theme } = useApp();
  const isNoir = theme === "soraix-dark";
  const logos = isNoir ? DARK_BRAND_LOGOS : BRAND_LOGOS;
  const name = mode[0].toUpperCase() + mode.slice(1);
  const displayMode = isNoir ? JP_MODE_LABELS[mode] || name : name;
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    // Rotate across all 3 logos every 5s; CSS handles disabling transitions for reduced motion.
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % logos.length);
    }, NAVBAR_ROTATE_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [logos.length]);

  const currentLogo = logos[activeIndex % logos.length];

  return (
    <Link
      to="/"
      className="logo soraix-brand"
      data-brand-mode={mode}
      aria-label={`SoraiX ${name} home`}
    >
      <span
        className="soraix-mark soraix-mark-stack"
        data-active-logo={currentLogo.id}
        aria-hidden="true"
      >
        {logos.map((logo, index) => (
          <img
            key={logo.id}
            src={logo.src}
            alt={logo.alt}
            width="44"
            height="44"
            decoding="sync"
            loading="eager"
            draggable="false"
            className={`soraix-mark-layer${index === activeIndex % logos.length ? " is-active" : ""}`}
          />
        ))}
      </span>
      <span className="soraix-lockup">
        <span className="soraix-wordmark">
          {isNoir ? (
            <>
              <span className="soraix-jp-name">ソライ</span>
              <span className="soraix-letter-x">X</span>
            </>
          ) : (
            <>
              Sorai<span className="soraix-letter-x">X</span>
            </>
          )}
        </span>
        <small className="brand-mode">{displayMode}</small>
      </span>
    </Link>
  );
}
