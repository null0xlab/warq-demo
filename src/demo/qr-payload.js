import { absoluteUrl } from "./config.js";

// The signed payload for a warranty code only depends on the record's own
// fields (never on the page origin), so the compressed token can be reused
// across visits. The registry is kept in memory for lookups and mirrored to
// localStorage so a returning visitor — or a second call for the same codes —
// never has to compress and checksum the whole catalogue again.
const registry = new Map();
const REGISTRY_KEY = "warq.demo.qr.registry.v2";
const CONCURRENCY = 8;

const textEncoder = new TextEncoder();

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

export function crc32(text) {
  const bytes = typeof text === "string" ? textEncoder.encode(text) : text;
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}

export function compactRecord(record) {
  const duration = record?.warrantyDuration || null;
  return [
    record?.code || "",
    record?.productName || "",
    record?.productModel || "",
    record?.brandName || "",
    record?.shopName || "",
    record?.status || "generated",
    record?.warrantyStatus || "",
    record?.soldAt || record?.activatedAt || record?.activationDate || "",
    record?.warrantyExpiresAt || "",
    duration
      ? [duration.months || 0, duration.days || 0, duration.hours || 0, duration.minutes || 0, duration.seconds || 0]
      : null,
    record?.actualPrice === null || record?.actualPrice === undefined ? null : Number(record.actualPrice),
    record?.phoneLast4 || "",
  ];
}

export function expandRecord(compact) {
  const durationParts = compact?.[9] || null;
  const duration = durationParts
    ? {
        months: durationParts[0] || 0,
        days: durationParts[1] || 0,
        hours: durationParts[2] || 0,
        minutes: durationParts[3] || 0,
        seconds: durationParts[4] || 0,
      }
    : null;
  const hasDuration = duration && Object.values(duration).some((value) => value > 0);
  const soldAt = compact?.[7] || "";
  return {
    code: compact?.[0] || "",
    productName: compact?.[1] || "",
    productModel: compact?.[2] || "",
    brandName: compact?.[3] || "",
    shopName: compact?.[4] || "",
    status: compact?.[5] || "generated",
    warrantyStatus: compact?.[6] || "",
    activated: Boolean(soldAt),
    soldAt,
    activatedAt: soldAt,
    purchaseAt: soldAt,
    warrantyExpiresAt: compact?.[8] || "",
    warrantyDuration: hasDuration ? duration : null,
    actualPrice: compact?.[10] === null || compact?.[10] === undefined ? null : Number(compact[10]),
    phoneLast4: compact?.[11] || "",
    offlineRecord: true,
  };
}

function bytesToBase64Url(bytes) {
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(value) {
  const normalized = String(value).replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function deflate(text) {
  if (typeof CompressionStream === "undefined") return null;
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}

export async function encodeRecord(record) {
  const json = JSON.stringify(compactRecord(record));
  const compressed = await deflate(json);
  if (compressed) return `1${bytesToBase64Url(compressed)}`;
  return `0${bytesToBase64Url(new TextEncoder().encode(json))}`;
}

export async function decodeRecord(token) {
  const value = String(token || "");
  if (!value) return null;
  const flag = value.slice(0, 1);
  const body = value.slice(1);
  if (!body) return null;
  const bytes = base64UrlToBytes(body);
  const json = flag === "1" ? await inflate(bytes) : new TextDecoder().decode(bytes);
  return expandRecord(JSON.parse(json));
}

export async function registerQrRecords(records, onProgress) {
  loadPersisted();
  const list = (records || []).filter((record) => record && record.code);
  const total = list.length;
  const pending = [];
  let done = 0;
  for (const record of list) {
    const signature = signatureOf(record);
    const cached = registry.get(record.code);
    if (cached && cached.signature && cached.signature === signature) {
      done += 1;
      continue;
    }
    pending.push({ record, signature });
  }
  if (onProgress) onProgress(total ? Math.min(1, done / total) : 1);

  if (pending.length) {
    // Compression runs off the main thread; signing a few codes at a time cuts
    // the wall-clock cost from 740 sequential streams to a handful of batches.
    let cursor = 0;
    const workers = Array.from({ length: Math.min(CONCURRENCY, pending.length) }, async () => {
      while (cursor < pending.length) {
        const item = pending[cursor];
        cursor += 1;
        try {
          const encoded = await encodeRecord(item.record);
          registry.set(item.record.code, {
            encoded,
            checksum: crc32(encoded),
            signature: item.signature,
          });
        } catch {
          registry.delete(item.record.code);
        }
        done += 1;
        if (onProgress) onProgress(total ? Math.min(1, done / total) : 1);
      }
    });
    await Promise.all(workers);
  }

  // Prune codes that are no longer part of the catalogue so the persisted cache
  // cannot grow without bound across reseeds.
  if (total) {
    const live = new Set(list.map((record) => record.code));
    let removed = false;
    for (const code of registry.keys()) {
      if (!live.has(code)) {
        registry.delete(code);
        removed = true;
      }
    }
    if (pending.length || removed) schedulePersist();
  }
}

export function registerQrRecord(record) {
  if (!record?.code) return;
  loadPersisted();
  const signature = signatureOf(record);
  const cached = registry.get(record.code);
  if (cached && cached.signature === signature) return;
  encodeRecord(record)
    .then((encoded) => {
      registry.set(record.code, { encoded, checksum: crc32(encoded), signature });
      schedulePersist();
    })
    .catch(() => forgetQrRecord(record.code));
}

export function forgetQrRecord(code) {
  if (registry.delete(code)) schedulePersist();
}

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

let persistedLoaded = false;
let persistedDirty = false;
let persistTimer = 0;

function signatureOf(record) {
  return crc32(JSON.stringify(compactRecord(record)));
}

function loadPersisted() {
  if (persistedLoaded) return;
  persistedLoaded = true;
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(REGISTRY_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;
    for (const [code, entry] of Object.entries(parsed)) {
      if (entry && typeof entry.e === "string" && typeof entry.c === "string") {
        registry.set(code, { encoded: entry.e, checksum: entry.c, signature: entry.s || "" });
      }
    }
  } catch {
    void 0;
  }
}

function schedulePersist() {
  if (typeof window === "undefined" || !window.localStorage) return;
  persistedDirty = true;
  if (persistTimer) return;
  persistTimer = window.setTimeout(() => {
    persistTimer = 0;
    flushPersist();
  }, 400);
}

function flushPersist() {
  if (!persistedDirty || typeof window === "undefined" || !window.localStorage) return;
  persistedDirty = false;
  try {
    const out = {};
    for (const [code, entry] of registry) {
      out[code] = { e: entry.encoded, c: entry.checksum, s: entry.signature || "" };
    }
    window.localStorage.setItem(REGISTRY_KEY, JSON.stringify(out));
  } catch {
    void 0;
  }
}

export function qrScanUrl(code) {
  const base = absoluteUrl(`scan/${encodeURIComponent(code)}`);
  const cached = registry.get(code);
  if (!cached) return base;
  return `${base}?d=${cached.encoded}&k=${cached.checksum}`;
}

export function readPayloadFromLocation() {
  const search = typeof window === "undefined" ? "" : window.location.search || "";
  const hash = typeof window === "undefined" ? "" : window.location.hash || "";
  const sources = [search.replace(/^\?/, "")];
  const hashQueryIndex = hash.indexOf("?");
  if (hashQueryIndex >= 0) sources.push(hash.slice(hashQueryIndex + 1));
  for (const source of sources) {
    if (!source) continue;
    const params = new URLSearchParams(source);
    if (params.get("d")) {
      return { d: params.get("d"), k: params.get("k") || "" };
    }
  }
  return null;
}

export async function readOfflineQrRecord() {
  const payload = readPayloadFromLocation();
  if (!payload?.d) return null;
  try {
    const record = await decodeRecord(payload.d);
    if (!record) return null;
    const expected = crc32(payload.d);
    return { record, checksumOk: !payload.k || payload.k === expected, checksum: payload.k, expected };
  } catch {
    return null;
  }
}
