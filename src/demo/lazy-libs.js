// Lazy handles for the demo's heaviest third-party libraries.
//
// The production app imports these at module scope. In the static demo they are
// only needed after an explicit action — printing QR codes, exporting a zip or
// opening the camera scanner — so each one is pulled in on first use instead of
// delaying the first paint.

let qrCodePromise = null;
let zipPromise = null;
let scannerPromise = null;

function loadQrCode() {
  if (!qrCodePromise) qrCodePromise = import("qrcode").then((module) => module.default);
  return qrCodePromise;
}

function loadZip() {
  if (!zipPromise) zipPromise = import("jszip").then((module) => module.default);
  return zipPromise;
}

function loadScanner() {
  if (!scannerPromise) {
    scannerPromise = import("html5-qrcode").then((module) => module.Html5Qrcode);
  }
  return scannerPromise;
}

// Mirrors the `qrcode` default export's promise-based API surface the app uses.
export const QRCode = {
  toDataURL(...args) {
    return loadQrCode().then((lib) => lib.toDataURL(...args));
  },
};

export async function createZip() {
  const JSZip = await loadZip();
  return new JSZip();
}

export async function createQrScanner(...args) {
  const Html5Qrcode = await loadScanner();
  return new Html5Qrcode(...args);
}
