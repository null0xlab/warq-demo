// Generates the demo's local product illustrations once, so the catalog shows
// real imagery without any external requests. Run: node scripts/make-product-art.mjs
import fs from "node:fs";
import path from "node:path";

const OUT = path.resolve("public/assets/products");

// Each device: [background gradient stops, foreground body markup]
const devices = {
  "phone": {
    bg: ["#3b82f6", "#6d28d9"],
    body: `<rect x="40" y="16" width="40" height="88" rx="9" fill="#0b1220"/>
      <rect x="43" y="20" width="34" height="80" rx="6" fill="url(#scr)"/>
      <rect x="55" y="19" width="10" height="3" rx="1.5" fill="#0b1220"/>
      <circle cx="60" cy="96" r="3" fill="#0b1220" opacity=".7"/>
      <rect x="47" y="30" width="20" height="6" rx="2" fill="#fff" opacity=".85"/>`,
  },
  "laptop": {
    bg: ["#0ea5e9", "#4338ca"],
    body: `<rect x="24" y="24" width="72" height="46" rx="4" fill="#0b1220"/>
      <rect x="28" y="28" width="64" height="38" rx="2" fill="url(#scr)"/>
      <path d="M18 74h84l6 8H12z" fill="#cbd5e1"/>
      <rect x="50" y="76" width="20" height="3" rx="1.5" fill="#94a3b8"/>`,
  },
  "tablet": {
    bg: ["#8b5cf6", "#2563eb"],
    body: `<rect x="28" y="20" width="64" height="80" rx="8" fill="#0b1220"/>
      <rect x="32" y="24" width="56" height="72" rx="5" fill="url(#scr)"/>
      <circle cx="60" cy="94" r="2.5" fill="#0b1220" opacity=".7"/>`,
  },
  "tv": {
    bg: ["#1d4ed8", "#0f766e"],
    body: `<rect x="16" y="24" width="88" height="54" rx="4" fill="#0b1220"/>
      <rect x="20" y="28" width="80" height="46" rx="2" fill="url(#scr)"/>
      <rect x="52" y="80" width="16" height="8" fill="#64748b"/>
      <rect x="42" y="88" width="36" height="5" rx="2.5" fill="#94a3b8"/>`,
  },
  "refrigerator": {
    bg: ["#0891b2", "#1e293b"],
    body: `<rect x="34" y="14" width="52" height="94" rx="7" fill="#e2e8f0"/>
      <rect x="34" y="14" width="52" height="34" rx="7" fill="#cbd5e1"/>
      <rect x="36" y="50" width="48" height="1" fill="#94a3b8"/>
      <rect x="74" y="24" width="4" height="16" rx="2" fill="#475569"/>
      <rect x="74" y="58" width="4" height="24" rx="2" fill="#475569"/>
      <rect x="44" y="66" width="20" height="10" rx="2" fill="#fff" opacity=".5"/>`,
  },
  "fan": {
    bg: ["#0d9488", "#155e75"],
    body: `<circle cx="60" cy="58" r="30" fill="none" stroke="#e2e8f0" stroke-width="3"/>
      <path d="M60 34a16 16 0 0 1 8 30z" fill="#cbd5e1"/>
      <path d="M60 82a16 16 0 0 1-8-30z" fill="#cbd5e1"/>
      <circle cx="60" cy="58" r="6" fill="#475569"/>
      <rect x="57" y="88" width="6" height="18" fill="#94a3b8"/>
      <rect x="46" y="104" width="28" height="5" rx="2.5" fill="#64748b"/>`,
  },
  "kitchen": {
    bg: ["#f59e0b", "#b45309"],
    body: `<path d="M30 46h60v34a12 12 0 0 1-12 12H42a12 12 0 0 1-12-12z" fill="#f1f5f9"/>
      <rect x="26" y="40" width="68" height="8" rx="4" fill="#e2e8f0"/>
      <path d="M60 40v-6a8 8 0 0 1 8-8" fill="none" stroke="#e2e8f0" stroke-width="4" stroke-linecap="round"/>
      <rect x="40" y="56" width="40" height="5" rx="2.5" fill="#94a3b8"/>
      <circle cx="60" cy="74" r="6" fill="#fbbf24"/>`,
  },
  "washer": {
    bg: ["#0284c7", "#334155"],
    body: `<rect x="28" y="18" width="64" height="88" rx="8" fill="#e2e8f0"/>
      <rect x="34" y="24" width="52" height="12" rx="4" fill="#cbd5e1"/>
      <circle cx="60" cy="68" r="22" fill="#94a3b8"/>
      <circle cx="60" cy="68" r="15" fill="#38bdf8" opacity=".7"/>
      <circle cx="47" cy="30" r="3" fill="#64748b"/>`,
  },
  "watch": {
    bg: ["#ec4899", "#6d28d9"],
    body: `<rect x="48" y="12" width="24" height="14" rx="4" fill="#334155"/>
      <rect x="48" y="94" width="24" height="14" rx="4" fill="#334155"/>
      <rect x="40" y="24" width="40" height="72" rx="12" fill="#0b1220"/>
      <rect x="44" y="28" width="32" height="64" rx="9" fill="url(#scr)"/>
      <circle cx="60" cy="60" r="12" fill="none" stroke="#fff" stroke-width="2" opacity=".7"/>`,
  },
  "audio": {
    bg: ["#7c3aed", "#db2777"],
    body: `<path d="M28 64v-6a32 32 0 0 1 64 0v6" fill="none" stroke="#e2e8f0" stroke-width="6" stroke-linecap="round"/>
      <rect x="22" y="60" width="14" height="26" rx="7" fill="#e2e8f0"/>
      <rect x="84" y="60" width="14" height="26" rx="7" fill="#e2e8f0"/>`,
  },
  "camera": {
    bg: ["#1e293b", "#0d9488"],
    body: `<rect x="22" y="42" width="76" height="46" rx="8" fill="#e2e8f0"/>
      <rect x="44" y="34" width="24" height="12" rx="4" fill="#cbd5e1"/>
      <circle cx="60" cy="65" r="18" fill="#0b1220"/>
      <circle cx="60" cy="65" r="12" fill="#38bdf8" opacity=".8"/>
      <circle cx="60" cy="65" r="5" fill="#fff" opacity=".7"/>
      <circle cx="86" cy="50" r="3" fill="#f87171"/>`,
  },
  "power": {
    bg: ["#16a34a", "#065f46"],
    body: `<rect x="34" y="24" width="52" height="72" rx="10" fill="#e2e8f0"/>
      <rect x="44" y="16" width="32" height="10" rx="3" fill="#94a3b8"/>
      <path d="M63 38l-16 24h12l-4 20 18-26H60z" fill="#facc15"/>`,
  },
  "accessory": {
    bg: ["#f97316", "#7c2d12"],
    body: `<rect x="36" y="30" width="48" height="60" rx="8" fill="#e2e8f0"/>
      <rect x="46" y="24" width="28" height="8" rx="3" fill="#94a3b8"/>
      <rect x="44" y="46" width="32" height="5" rx="2.5" fill="#94a3b8"/>
      <rect x="44" y="58" width="32" height="5" rx="2.5" fill="#94a3b8"/>
      <rect x="44" y="70" width="20" height="5" rx="2.5" fill="#cbd5e1"/>`,
  },
};

fs.mkdirSync(OUT, { recursive: true });
let count = 0;
for (const [name, device] of Object.entries(devices)) {
  const [c1, c2] = device.bg;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120" role="img" aria-label="${name} product illustration">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/>
      <stop offset="1" stop-color="${c2}"/>
    </linearGradient>
    <linearGradient id="scr" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".9"/>
      <stop offset="1" stop-color="#bfdbfe" stop-opacity=".55"/>
    </linearGradient>
  </defs>
  <rect width="120" height="120" rx="20" fill="url(#bg)"/>
  <circle cx="96" cy="24" r="26" fill="#ffffff" opacity=".1"/>
  <circle cx="22" cy="100" r="30" fill="#000000" opacity=".08"/>
  ${device.body}
</svg>
`;
  fs.writeFileSync(path.join(OUT, `${name}.svg`), svg);
  count += 1;
}
console.log(`wrote ${count} product illustrations to ${OUT}`);
