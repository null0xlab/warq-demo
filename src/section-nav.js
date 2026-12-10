import { useEffect } from "react";

/**
 * Section-level (deep-link) navigation helpers.
 *
 * A shortcut that should land on a specific block inside a page carries a
 * `section` slug in the in-app hash route, e.g.
 *
 *     #/app/report?section=report-expiring-warranties
 *     #/app/products?section=products-most-returned
 *
 * The destination page renders an element whose `id` is the slug (or a slug it
 * maps to) and calls `useSectionScroll` so the block is revealed once it has
 * rendered. Putting the slug in the URL means the same view opens on refresh
 * and browser back/forward without any extra state.
 *
 * Scrolling is driven by the DOM (the target element must exist) rather than a
 * fixed timeout, and the sticky app header height is subtracted live so the
 * section heading is never hidden behind the header.
 */

export const SECTION_PARAM = "section";

// Fallback offset (desktop header 74px + a little breathing room) used only if
// the header cannot be measured.
const FALLBACK_HEADER_OFFSET = 90;

function headerOffset() {
  if (typeof document === "undefined") return FALLBACK_HEADER_OFFSET;
  const header = document.querySelector(".app-header");
  const height = header ? header.getBoundingClientRect().height : 0;
  return (height || 74) + 16;
}

/** Reads the `section` slug from an in-app hash route. */
export function readSectionFromHash(hash = typeof window === "undefined" ? "" : window.location.hash) {
  if (typeof hash !== "string" || !hash) return "";
  const queryIndex = hash.indexOf("?");
  if (queryIndex === -1) return "";
  try {
    return new URLSearchParams(hash.slice(queryIndex + 1)).get(SECTION_PARAM) || "";
  } catch {
    return "";
  }
}

/**
 * Scrolls the element with `id === section` into view, offset below the sticky
 * header. Returns true when the element was found and scrolled.
 */
export function scrollToSection(section, { behavior = "smooth", offset } = {}) {
  if (typeof document === "undefined" || !section) return false;
  const el = document.getElementById(section);
  if (!el) return false;
  const top = el.getBoundingClientRect().top + window.pageYOffset - (offset != null ? offset : headerOffset());
  window.scrollTo({ top: Math.max(0, top), behavior });
  return true;
}

/**
 * Reveals `section` once its element exists. React effects can run before the
 * target mounts (async panels, tab switching), so this waits for the DOM with a
 * MutationObserver instead of a fixed delay, then re-settles one frame later to
 * absorb any same-commit layout shift.
 */
export function useSectionScroll(section, { enabled = true, behavior = "smooth" } = {}) {
  useEffect(() => {
    if (!section || !enabled || typeof document === "undefined") return undefined;

    let cancelled = false;
    let completed = false;
    let observer = null;
    let timeout = 0;

    const finish = () => {
      completed = true;
      if (observer) observer.disconnect();
      if (timeout) window.clearTimeout(timeout);
      timeout = 0;
    };

    const settle = () => scrollToSection(section, { behavior });

    const attempt = () => {
      if (cancelled || completed) return;
      if (!scrollToSection(section, { behavior })) return;
      // Re-apply on the next frame so panels that mount in the same commit
      // (charts, async tables) cannot leave the viewport on a stale offset.
      window.requestAnimationFrame(() => {
        if (cancelled) return;
        settle();
        finish();
      });
    };

    attempt();

    if (!completed) {
      observer = new MutationObserver(attempt);
      observer.observe(document.body, { childList: true, subtree: true });
      // Safety net only: stop watching if the slug never resolves.
      timeout = window.setTimeout(finish, 6000);
    }

    return () => {
      cancelled = true;
      if (observer) observer.disconnect();
      if (timeout) window.clearTimeout(timeout);
    };
  }, [section, enabled, behavior]);
}
