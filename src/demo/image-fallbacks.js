import { appUrl } from "./config.js";

// Bundled artwork used when a product image cannot be resolved.
const FALLBACK_SRC = appUrl("assets/default-product.svg");

// Demo-only safeguard: any <img> whose source fails to load (a product whose
// artwork file is missing, or a user-supplied image URL that no longer
// resolves) is swapped for the bundled default product image, so the UI never
// shows a browser broken-image icon. The image "error" event does not bubble,
// so the listener is registered in the capture phase. An element is only
// retried once, which prevents an endless loop if the fallback itself fails.
export function installImageFallbacks() {
  if (typeof document === "undefined") return;
  document.addEventListener(
    "error",
    (event) => {
      const target = event.target;
      if (!target || target.tagName !== "IMG") return;
      if (target.dataset.warqImageFallback === "1") return;
      const current = target.currentSrc || target.src || "";
      if (current.endsWith("/assets/default-product.svg")) return;
      target.dataset.warqImageFallback = "1";
      target.src = FALLBACK_SRC;
    },
    true,
  );
}
