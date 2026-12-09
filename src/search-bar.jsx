import React, { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, RotateCcw, Search, X } from "lucide-react";

const fieldRegistry = new Set();
let shortcutBound = false;

function isEditableElement(element) {
  if (!element) return false;
  const tag = element.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return Boolean(element.isContentEditable);
}

function ensureShortcut() {
  if (shortcutBound || typeof document === "undefined") return;
  shortcutBound = true;
  document.addEventListener("keydown", (event) => {
    if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
    if (isEditableElement(document.activeElement)) return;
    for (const getter of fieldRegistry) {
      const node = getter();
      if (node && node.isConnected && node.offsetParent !== null) {
        event.preventDefault();
        node.focus();
        node.select();
        return;
      }
    }
  });
}

export function SearchBar({
  value = "",
  onChange,
  onSearch,
  debounceMs = 200,
  placeholder = "Search…",
  label = "Search",
  className = "",
  fieldClass = "data-search",
  iconSize = 16,
  loading = false,
  resultsText = "",
  autoFocus = false,
  enableShortcut = true,
  id,
  inputRef,
  onFocus,
  onBlur,
  onClick,
  onMouseDown,
}) {
  const [draft, setDraft] = useState(value);
  const timerRef = useRef(0);
  const nodeRef = useRef(null);

  useEffect(() => {
    setDraft((current) => (current === value ? current : value));
  }, [value]);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  useEffect(() => {
    if (!enableShortcut) return undefined;
    ensureShortcut();
    const getter = () => nodeRef.current;
    fieldRegistry.add(getter);
    return () => fieldRegistry.delete(getter);
  }, [enableShortcut]);

  useEffect(() => {
    if (autoFocus) nodeRef.current?.focus();
  }, [autoFocus]);

  const assignRef = useCallback((node) => {
    nodeRef.current = node;
    if (typeof inputRef === "function") inputRef(node);
    else if (inputRef) inputRef.current = node;
  }, [inputRef]);

  const emit = useCallback((next, { immediate = false } = {}) => {
    setDraft(next);
    onChange?.(next);
    window.clearTimeout(timerRef.current);
    if (!onSearch) return;
    if (immediate) onSearch(next);
    else timerRef.current = window.setTimeout(() => onSearch(next), debounceMs);
  }, [onChange, onSearch, debounceMs]);

  const handleKeyDown = (event) => {
    if (event.key === "Escape" && (draft || value)) {
      event.preventDefault();
      emit("", { immediate: true });
    }
  };

  return (
    <label className={`search-bar ${fieldClass} ${className}`.trim()} onClick={onClick} onMouseDown={onMouseDown}>
      <Search size={iconSize} className="search-bar-icon" aria-hidden="true" />
      <input
        ref={assignRef}
        id={id}
        className="search-bar-input"
        type="search"
        inputMode="search"
        value={draft}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        onChange={(event) => emit(event.target.value)}
        onKeyDown={handleKeyDown}
        onFocus={onFocus}
        onBlur={onBlur}
      />
      {loading ? <LoaderCircle size={15} className="search-bar-spinner spin" aria-hidden="true" /> : null}
      {resultsText && !loading ? (
        <span className="search-bar-results" aria-live="polite">{resultsText}</span>
      ) : null}
      {draft ? (
        <button
          type="button"
          className="search-bar-clear"
          onClick={() => { emit("", { immediate: true }); nodeRef.current?.focus(); }}
          aria-label="Clear search"
          title="Clear search"
          tabIndex={-1}
        >
          <X size={14} aria-hidden="true" />
        </button>
      ) : null}
    </label>
  );
}

export function FilterBar({ className = "", children }) {
  return <div className={`filter-bar ${className}`.trim()}>{children}</div>;
}

export function ActiveFilterChips({ filters = [], onClearAll, className = "", clearLabel = "Clear all" }) {
  const active = filters.filter((filter) => filter && filter.label && filter.onRemove);
  if (!active.length) return null;
  return (
    <div className={`filter-tag-list ${className}`.trim()} aria-label="Active filters">
      {active.map((filter) => (
        <span className="filter-tag" key={filter.key}>
          <span className="filter-tag-text">{filter.label}</span>
          <button
            type="button"
            className="filter-tag-remove"
            onClick={filter.onRemove}
            aria-label={`Remove ${filter.label} filter`}
          >
            <X size={12} aria-hidden="true" />
          </button>
        </span>
      ))}
      {onClearAll ? (
        <button type="button" className="filter-tag-clear" onClick={onClearAll}>
          <RotateCcw size={12} aria-hidden="true" /> {clearLabel}
        </button>
      ) : null}
    </div>
  );
}
