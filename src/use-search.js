import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export function useDebouncedValue(value, delay = 220) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/**
 * Guards against stale async responses overwriting newer ones. Each request
 * calls begin() to obtain a token and later checks isCurrent(token) before
 * committing results.
 */
export function useLatestRequest() {
  const idRef = useRef(0);
  return useMemo(
    () => ({
      begin() {
        idRef.current += 1;
        return idRef.current;
      },
      isCurrent(id) {
        return idRef.current === id;
      },
    }),
    [],
  );
}

const HASH_FILTER_EVENT = "warq:hash-filters";

function readHashFilters(keys) {
  const hash = typeof window === "undefined" ? "" : window.location.hash || "";
  const queryIndex = hash.indexOf("?");
  const base = queryIndex === -1 ? hash : hash.slice(0, queryIndex);
  const params = new URLSearchParams(queryIndex === -1 ? "" : hash.slice(queryIndex + 1));
  const values = {};
  for (const key of keys) values[key] = params.get(key) || "";
  return { base, params, values };
}

/**
 * Syncs a fixed set of named values with the query string of the current
 * in-app hash route (e.g. #/app/sales?q=iphone&status=active). The route view
 * itself is left untouched, so refresh and back/forward keep the same results.
 */
export function useHashFilters(keys) {
  const signature = keys.join("|");
  const keysRef = useRef(keys);
  keysRef.current = keys;
  const [values, setValues] = useState(() => readHashFilters(keys).values);

  useEffect(() => {
    const sync = () => setValues(readHashFilters(keysRef.current).values);
    window.addEventListener("popstate", sync);
    window.addEventListener(HASH_FILTER_EVENT, sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener(HASH_FILTER_EVENT, sync);
    };
  }, [signature]);

  const setFilters = useCallback((patch, { replace = true } = {}) => {
    const currentKeys = keysRef.current;
    const { base, params, values: current } = readHashFilters(currentKeys);
    const next = { ...current };
    for (const [key, rawValue] of Object.entries(patch)) {
      if (!currentKeys.includes(key)) continue;
      const nextValue = rawValue == null ? "" : String(rawValue);
      next[key] = nextValue;
      if (nextValue) params.set(key, nextValue);
      else params.delete(key);
    }
    const queryString = params.toString();
    const target = queryString ? `${base}?${queryString}` : base;
    if (target !== window.location.hash) {
      const method = replace ? "replaceState" : "pushState";
      window.history[method]({ ...(window.history.state || {}), warq: true }, "", target);
    }
    setValues(next);
    window.dispatchEvent(new Event(HASH_FILTER_EVENT));
  }, [signature]);

  return [values, setFilters];
}
