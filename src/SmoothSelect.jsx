import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { useApp } from "./store";

const CLOSE_MS = 190;

export default function SmoothSelect({
  value,
  onChange,
  options = [],
  ariaLabel,
  className = "",
  name,
  placeholder = "Select",
  align = "left",
  placement = "auto",
  disabled = false,
}) {
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const closeTimerRef = useRef(null);
  const listId = useId();
  const app = useApp();
  const isNoir = app?.theme === "soraix-dark";

  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, minWidth: 160, dropUp: false, maxHeight: 280 });
  const [highlightIndex, setHighlightIndex] = useState(-1);

  const normalized = options.map((opt) =>
    typeof opt === "string" || typeof opt === "number"
      ? { value: opt, label: String(opt), disabled: false }
      : opt,
  );

  const selectedIndex = normalized.findIndex((o) => String(o.value) === String(value));
  const selectedOption = selectedIndex >= 0 ? normalized[selectedIndex] : null;

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 8;
    const estimatedHeight = Math.min(300, Math.max(48, normalized.length * 38 + 14));
    const spaceBelow = vh - rect.bottom - gap - 10;
    const spaceAbove = rect.top - gap - 10;

    let dropUp = false;
    if (placement === "top") dropUp = true;
    else if (placement === "bottom") dropUp = false;
    else dropUp = spaceBelow < Math.min(estimatedHeight, 210) && spaceAbove > spaceBelow;

    const maxHeight = Math.max(140, Math.min(300, dropUp ? spaceAbove : spaceBelow));
    const minWidth = Math.max(rect.width, 168);
    const maxMenuWidth = Math.min(vw - 20, Math.max(minWidth, 290));

    let left = align === "right" ? rect.right - minWidth : rect.left;
    if (left + maxMenuWidth > vw - 10) left = vw - maxMenuWidth - 10;
    if (left < 10) left = 10;

    const top = dropUp ? Math.max(10, rect.top - gap) : Math.min(vh - 10, rect.bottom + gap);
    setCoords({ top, left, minWidth, maxMenuWidth, dropUp, maxHeight });
  }, [align, normalized.length, placement]);

  const closeMenu = useCallback(() => {
    setOpen(false);
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setMounted(false);
    }, CLOSE_MS);
  }, []);

  const openMenu = useCallback(() => {
    if (disabled) return;
    window.clearTimeout(closeTimerRef.current);
    updatePosition();
    setHighlightIndex(selectedIndex >= 0 ? selectedIndex : normalized.findIndex((o) => !o.disabled));
    setMounted(true);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setOpen(true));
    });
  }, [disabled, normalized, selectedIndex, updatePosition]);

  const toggleMenu = useCallback(() => {
    if (open) closeMenu();
    else openMenu();
  }, [open, closeMenu, openMenu]);

  const commit = useCallback(
    (opt) => {
      if (!opt || opt.disabled) return;
      onChange?.(opt.value);
      closeMenu();
      triggerRef.current?.focus({ preventScroll: true });
    },
    [onChange, closeMenu],
  );

  useLayoutEffect(() => {
    if (mounted) updatePosition();
  }, [mounted, updatePosition]);

  useEffect(() => {
    if (!mounted) return;
    const onPointerDown = (event) => {
      const target = event.target;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      closeMenu();
    };
    const onResize = () => updatePosition();
    const onScroll = (event) => {
      if (menuRef.current?.contains(event.target)) return;
      updatePosition();
    };
    const onKey = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeMenu();
        triggerRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [mounted, closeMenu, updatePosition]);

  useEffect(() => () => window.clearTimeout(closeTimerRef.current), []);

  const moveHighlight = (dir) => {
    if (!normalized.length) return;
    let idx = highlightIndex;
    for (let step = 0; step < normalized.length; step++) {
      idx = (idx + dir + normalized.length) % normalized.length;
      if (!normalized[idx].disabled) {
        setHighlightIndex(idx);
        const optionEl = menuRef.current?.querySelector(`[data-opt-index="${idx}"]`);
        optionEl?.scrollIntoView({ block: "nearest" });
        return;
      }
    }
  };

  const onTriggerKeyDown = (event) => {
    if (disabled) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) openMenu();
      else moveHighlight(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) openMenu();
      else moveHighlight(-1);
    } else if (event.key === "Home" && open) {
      event.preventDefault();
      setHighlightIndex(normalized.findIndex((o) => !o.disabled));
    } else if (event.key === "End" && open) {
      event.preventDefault();
      for (let i = normalized.length - 1; i >= 0; i--) {
        if (!normalized[i].disabled) {
          setHighlightIndex(i);
          break;
        }
      }
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!open) openMenu();
      else if (highlightIndex >= 0) commit(normalized[highlightIndex]);
    }
  };

  const portalHost =
    typeof document !== "undefined" ? document.fullscreenElement || document.body : null;

  return (
    <span className={`smooth-select ${open ? "is-open" : ""} ${className}`.trim()}>
      {name && <input type="hidden" name={name} value={value ?? ""} />}
      <button
        ref={triggerRef}
        type="button"
        className="smooth-select-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={mounted ? listId : undefined}
        disabled={disabled}
        onClick={toggleMenu}
        onKeyDown={onTriggerKeyDown}
      >
        <span className="smooth-select-value">
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        {isNoir ? (
          <svg
            className="smooth-select-chevron smooth-select-chevron-noir"
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <path d="M2.5 5.25 8 10.75l5.5-5.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square" />
            <polygon points="8,3.6 9.3,4.9 8,6.2 6.7,4.9" fill="#d92638" />
          </svg>
        ) : (
          <ChevronDown className="smooth-select-chevron" size={14} aria-hidden="true" />
        )}
      </button>
      {mounted &&
        portalHost &&
        createPortal(
          <div
            ref={menuRef}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            className={`smooth-select-menu${open ? " is-open" : ""}${coords.dropUp ? " is-drop-up" : ""}`}
            style={{
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              minWidth: `${coords.minWidth}px`,
              maxWidth: `${coords.maxMenuWidth}px`,
              maxHeight: `${coords.maxHeight}px`,
            }}
          >
            <div className="smooth-select-sheen" aria-hidden="true" />
            {normalized.map((opt, index) => {
              const isSelected = String(opt.value) === String(value);
              const isHighlighted = index === highlightIndex;
              return (
                <button
                  key={`${String(opt.value)}-${index}`}
                  type="button"
                  role="option"
                  data-opt-index={index}
                  aria-selected={isSelected}
                  aria-disabled={opt.disabled || undefined}
                  disabled={opt.disabled}
                  className={`smooth-select-option${isSelected ? " is-selected" : ""}${isHighlighted ? " is-highlighted" : ""}`}
                  style={{ "--opt-i": Math.min(index, 8) }}
                  onPointerEnter={() => !opt.disabled && setHighlightIndex(index)}
                  onClick={() => commit(opt)}
                >
                  <span className="smooth-select-option-label">{opt.label}</span>
                  <span className="smooth-select-check" aria-hidden="true">
                    {isSelected &&
                      (isNoir ? (
                        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                          <polygon points="6,1 11,6 6,11 1,6" fill="#d92638" />
                          <polygon points="6,3.7 8.3,6 6,8.3 3.7,6" fill="#f4f2ee" />
                        </svg>
                      ) : (
                        <Check size={14} strokeWidth={2.5} />
                      ))}
                  </span>
                </button>
              );
            })}
          </div>,
          portalHost,
        )}
    </span>
  );
}
