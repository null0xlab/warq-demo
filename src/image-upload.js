/**
 * Client-side profile image validation, resizing, and modern WebP/JPEG compression.
 * Shrinks multi-megabyte smartphone photos down to <= 512x512 (~20-60 KB) before
 * upload so profile picture updates complete quickly even on slow connections.
 */

const ALLOWED_IMAGE_MIME = /^image\/(png|jpeg|jpg|webp)$/i;
const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024;

function dataUrlByteSize(dataUrl) {
  const base64 = String(dataUrl || '').split(',')[1] || '';
  return Math.floor((base64.length * 3) / 4);
}

function loadBitmapOrImage(file) {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file).then((bitmap) => ({
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close?.(),
    }));
  }
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('The image could not be decoded. Please try another file.'));
    };
    img.src = objectUrl;
  });
}

function renderScaledDataUrl(source, srcWidth, srcHeight, maxDimension, mime, quality) {
  const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
  const width = Math.max(1, Math.round(srcWidth * scale));
  const height = Math.max(1, Math.round(srcHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas image processing is unavailable.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);

  let dataUrl = canvas.toDataURL(mime, quality);
  let actualMime = mime;
  if (mime === 'image/webp' && !dataUrl.startsWith('data:image/webp')) {
    actualMime = 'image/jpeg';
    dataUrl = canvas.toDataURL(actualMime, quality);
  }
  return { dataUrl, width, height, mime: actualMime, bytes: dataUrlByteSize(dataUrl) };
}

export async function compressProfileImage(
  file,
  { maxDimension = 512, targetMaxBytes = 160 * 1024 } = {},
) {
  if (!file) {
    const err = new Error('Choose an image file first.');
    err.code = 'image/missing';
    throw err;
  }
  if (!ALLOWED_IMAGE_MIME.test(file.type || '')) {
    const err = new Error('Unsupported format. Upload a PNG, JPEG or WebP image.');
    err.code = 'image/unsupported-type';
    throw err;
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    const err = new Error('The image is too large. Choose an image under 15 MB.');
    err.code = 'image/too-large';
    throw err;
  }

  const decoded = await loadBitmapOrImage(file);
  try {
    const { source, width, height } = decoded;
    let attempt = renderScaledDataUrl(source, width, height, maxDimension, 'image/webp', 0.85);
    if (attempt.bytes > targetMaxBytes) {
      attempt = renderScaledDataUrl(source, width, height, maxDimension, attempt.mime, 0.72);
    }
    if (attempt.bytes > targetMaxBytes) {
      attempt = renderScaledDataUrl(source, width, height, Math.min(384, maxDimension), attempt.mime, 0.65);
    }
    return {
      dataUrl: attempt.dataUrl,
      width: attempt.width,
      height: attempt.height,
      format: attempt.mime,
      originalBytes: file.size,
      compressedBytes: attempt.bytes,
    };
  } finally {
    decoded.cleanup?.();
  }
}
