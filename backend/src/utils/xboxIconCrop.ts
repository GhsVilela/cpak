import type sharp from 'sharp';

type SharpFactory = typeof sharp;

export interface CropRegion {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type XboxIconCropDecision =
  | { strategy: 'extract'; region: CropRegion }
  | { strategy: 'attention' };

interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const ANALYSIS_MAX_DIMENSION = 320;
const ALPHA_THRESHOLD = 16;
const COLOR_THRESHOLD = 24;
const BORDER_UNIFORMITY_MIN = 0.72;
const FULL_CANVAS_RATIO = 0.94;
const MIN_CONTENT_AREA_RATIO = 0.0005;
const CROP_PADDING_RATIO = 0.08;
const NEAR_SQUARE_RATIO = 1.12;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function centerSquareCrop(srcWidth: number, srcHeight: number): CropRegion {
  const side = Math.max(1, Math.min(srcWidth, srcHeight));
  return {
    left: Math.floor((srcWidth - side) / 2),
    top: Math.floor((srcHeight - side) / 2),
    width: side,
    height: side,
  };
}

function findAlphaBounds(
  data: Buffer,
  width: number,
  height: number,
  channels: number,
): Bounds | null {
  let hasTransparency = false;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * channels;
      const alpha = channels >= 4 ? data[offset + 3] : 255;
      if (alpha < 250) hasTransparency = true;
      if (alpha > ALPHA_THRESHOLD) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!hasTransparency || maxX < minX || maxY < minY) return null;
  return { left: minX, top: minY, right: maxX + 1, bottom: maxY + 1 };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)];
}

function findBackgroundBounds(
  data: Buffer,
  width: number,
  height: number,
  channels: number,
): Bounds | null {
  const red: number[] = [];
  const green: number[] = [];
  const blue: number[] = [];
  const addSample = (x: number, y: number): void => {
    const offset = (y * width + x) * channels;
    red.push(data[offset]);
    green.push(data[offset + 1]);
    blue.push(data[offset + 2]);
  };

  for (let x = 0; x < width; x++) {
    addSample(x, 0);
    if (height > 1) addSample(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    addSample(0, y);
    if (width > 1) addSample(width - 1, y);
  }

  const bgR = median(red);
  const bgG = median(green);
  const bgB = median(blue);
  const samples = red.length;
  let uniformSamples = 0;
  for (let index = 0; index < samples; index++) {
    if (
      Math.abs(red[index] - bgR) <= COLOR_THRESHOLD
      && Math.abs(green[index] - bgG) <= COLOR_THRESHOLD
      && Math.abs(blue[index] - bgB) <= COLOR_THRESHOLD
    ) {
      uniformSamples++;
    }
  }
  if (samples === 0 || uniformSamples / samples < BORDER_UNIFORMITY_MIN) return null;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let contentPixels = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * channels;
      if (channels >= 4 && data[offset + 3] <= ALPHA_THRESHOLD) continue;
      const diff = Math.max(
        Math.abs(data[offset] - bgR),
        Math.abs(data[offset + 1] - bgG),
        Math.abs(data[offset + 2] - bgB),
      );
      if (diff <= COLOR_THRESHOLD) continue;
      contentPixels++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  if (contentPixels === 0 || maxX < minX || maxY < minY) return null;
  if (contentPixels / (width * height) > 0.75) return null;
  return { left: minX, top: minY, right: maxX + 1, bottom: maxY + 1 };
}

function isUsefulBounds(bounds: Bounds, width: number, height: number): boolean {
  const boxWidth = bounds.right - bounds.left;
  const boxHeight = bounds.bottom - bounds.top;
  if (boxWidth <= 0 || boxHeight <= 0) return false;
  const widthRatio = boxWidth / width;
  const heightRatio = boxHeight / height;
  if (widthRatio >= FULL_CANVAS_RATIO && heightRatio >= FULL_CANVAS_RATIO) return false;
  return (boxWidth * boxHeight) / (width * height) >= MIN_CONTENT_AREA_RATIO;
}

function cropAroundBounds(
  bounds: Bounds,
  analysisWidth: number,
  analysisHeight: number,
  srcWidth: number,
  srcHeight: number,
): CropRegion {
  const scaleX = srcWidth / analysisWidth;
  const scaleY = srcHeight / analysisHeight;
  const left = clamp(Math.floor(bounds.left * scaleX), 0, srcWidth - 1);
  const top = clamp(Math.floor(bounds.top * scaleY), 0, srcHeight - 1);
  const right = clamp(Math.ceil(bounds.right * scaleX), left + 1, srcWidth);
  const bottom = clamp(Math.ceil(bounds.bottom * scaleY), top + 1, srcHeight);
  const contentWidth = right - left;
  const contentHeight = bottom - top;
  const maxSide = Math.max(1, Math.min(srcWidth, srcHeight));
  const desiredSide = Math.ceil(
    Math.max(contentWidth, contentHeight) * (1 + CROP_PADDING_RATIO * 2),
  );
  const side = Math.min(maxSide, desiredSide);
  const centerX = left + contentWidth / 2;
  const centerY = top + contentHeight / 2;
  return {
    left: clamp(Math.round(centerX - side / 2), 0, srcWidth - side),
    top: clamp(Math.round(centerY - side / 2), 0, srcHeight - side),
    width: side,
    height: side,
  };
}

/**
 * Choose a square crop for an Xbox achievement icon. Xbox One/Series assets
 * are 1920x1080 PNGs where the badge can be placed off-center; detect the
 * artwork area on a small copy and crop around it. Full-bleed artwork falls
 * back to Sharp's attention crop.
 */
export async function determineXboxIconCrop(
  sharpFactory: SharpFactory,
  input: Buffer,
  srcWidth: number,
  srcHeight: number,
): Promise<XboxIconCropDecision> {
  if (srcWidth <= 0 || srcHeight <= 0) {
    return { strategy: 'extract', region: { left: 0, top: 0, width: 1, height: 1 } };
  }

  const aspectRatio = Math.max(srcWidth, srcHeight) / Math.min(srcWidth, srcHeight);
  if (Math.max(srcWidth, srcHeight) <= 128 || aspectRatio < NEAR_SQUARE_RATIO) {
    return { strategy: 'extract', region: centerSquareCrop(srcWidth, srcHeight) };
  }

  try {
    const scale = Math.min(1, ANALYSIS_MAX_DIMENSION / Math.max(srcWidth, srcHeight));
    const analysisWidth = Math.max(1, Math.round(srcWidth * scale));
    const analysisHeight = Math.max(1, Math.round(srcHeight * scale));
    const { data, info } = await sharpFactory(input)
      .resize(analysisWidth, analysisHeight, { fit: 'fill' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const width = info.width || analysisWidth;
    const height = info.height || analysisHeight;
    const channels = info.channels || 4;

    const detected = findAlphaBounds(data, width, height, channels)
      ?? findBackgroundBounds(data, width, height, channels);
    if (detected && isUsefulBounds(detected, width, height)) {
      return {
        strategy: 'extract',
        region: cropAroundBounds(detected, width, height, srcWidth, srcHeight),
      };
    }
    return { strategy: 'attention' };
  } catch {
    return { strategy: 'extract', region: centerSquareCrop(srcWidth, srcHeight) };
  }
}
