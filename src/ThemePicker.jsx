import React, { useState } from "react";
import { useApp } from "./store";
import SmoothSelect from "./SmoothSelect";
export const THEMES = [
  ["glass", "Liquid Glass · Dark"],
  ["pearl", "Pearl Glass · Dark"],
  ["midnight", "Midnight black"],
  ["dim", "Soft charcoal"],
];
const UNLOCKABLE_THEMES = [
  ["soraix-dark", "Japanese Dark · 黒"],
];
export function getVisibleThemes(unlockedThemes = []) {
  const unlocked = Array.isArray(unlockedThemes) ? unlockedThemes : [];
  return [
    ...THEMES,
    ...UNLOCKABLE_THEMES.filter(([id]) => unlocked.includes(id)),
  ];
}
export function ThemeCodeForm({ onApplied }) {
  const { applyThemeCode } = useApp();
  const [code, setCode] = useState("");
  const submit = (event) => {
    event.preventDefault();
    if (!code.trim()) return;
    if (applyThemeCode(code)) {
      setCode("");
      onApplied?.();
    } else {
      setCode("");
    }
  };
  return (
    <form className="theme-code-form" onSubmit={submit}>
      <input
        type="password"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Code"
        aria-label="Theme code"
        autoComplete="off"
        spellCheck="false"
      />
      <button type="submit">Apply</button>
    </form>
  );
}
export default function ThemePicker() {
  const { theme, setTheme, openPearlPalette, unlockedThemes } = useApp();
  const visibleThemes = getVisibleThemes(unlockedThemes);
  return (
    <div className="theme-picker">
      <span>Appearance</span>
      <SmoothSelect
        ariaLabel="Theme"
        value={theme}
        onChange={setTheme}
        align="right"
        options={visibleThemes.map(([id, name]) => ({ value: id, label: name }))}
      />
      {theme === "pearl" && (
        <button type="button" className="pearl-palette-trigger"
          onClick={openPearlPalette} aria-label="Change Pearl Glass background">
          Colors
        </button>
      )}
      <ThemeCodeForm />
    </div>
  );
}
