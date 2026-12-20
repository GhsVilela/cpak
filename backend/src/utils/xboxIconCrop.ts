import type sharp from 'sharp';

type SharpFactory = typeof sharp;

export interface CropRegion {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type XboxIconCropDecision = { strategy: 'extract'; region: CropRegion };

interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Cluster extends Bounds {
  area: number;
}

interface Candidate extends Cluster {
  threshold: number;
}

interface CandidateGroup {
  items: Candidate[];
  rep: Bounds;
}

const ANALYSIS_MAX_DIMENSION = 320;
const ALPHA_THRESHOLD = 16;
const ALPHA_OPAQUE_THRESHOLD = 250;
const FULL_CANVAS_RATIO = 0.94;
const NEAR_SQUARE_RATIO = 1.12;

// Contrast thresholds from the border background color. Coarse steps are
// enough for simple flat backgrounds; the finer 2-step range around higher
// contrasts keeps stability detection working for gradient/detailed badges
// whose bright pixels shift across thresholds.
const CONTRAST_THRESHOLDS = [
  24, 32, 40, 48, 56, 64, 72, 80, 88, 96, 104, 112, 120, 128, 136,
  140, 142, 144, 146, 148, 150, 152, 154, 156, 158, 160, 162, 164, 166, 168,
  170, 172, 174, 176, 178, 180, 182, 184, 186, 188, 190, 192, 194, 196, 198, 200,
  202, 204, 206, 208, 210, 212, 214, 216, 218, 220, 222, 224, 226, 228, 230, 232,
] as const;
const MIN_COMPONENT_AREA_RATIO = 0.00005;
const CLUSTER_GAP_RATIO = 0.05;
const MAX_BADGE_WIDTH_RATIO = 0.85;
const MAX_BADGE_ASPECT_RATIO = 2.4;
const FULL_BLEED_MIN_UNIQUE_COLORS = 240;
const FULL_BLEED_MIN_ENTROPY = 3.5;
const MAX_STABLE_BADGE_WIDTH_RATIO = 0.3;
const MAX_BADGE_HEIGHT_RATIO = 0.9;
const MAX_BADGE_BBOX_AREA_RATIO = 0.6;
const MIN_BADGE_BBOX_AREA_RATIO = 0.0005;
const MAX_FOREGROUND_RATIO = 0.65;
const DOMINANT_CLUSTER_RATIO = 0.5;
const GROUP_IOU_MIN = 0.72;
const GROUP_STABILITY_MIN = 3;
const CROP_PADDING_RATIO = 0.1;
const CENTER_SNAP_RATIO = 0.05;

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

function median(values: number[]): number {
  if (values.length === 0) return 0;
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)];
}

function medianEdge(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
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
      if (alpha < ALPHA_OPAQUE_THRESHOLD) hasTransparency = true;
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

function findBorderMedianColor(
  data: Buffer,
  width: number,
  height: number,
  channels: number,
): [number, number, number] {
  const red: number[] = [];
  const green: number[] = [];
  const blue: number[] = [];
  const addSample = (x: number, y: number): void => {
    const offset = (y * width + x) * channels;
    if (channels >= 4 && data[offset + 3] <= ALPHA_THRESHOLD) return;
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

  return [median(red), median(green), median(blue)];
}

function buildContrastMap(
  data: Buffer,
  width: number,
  height: number,
  channels: number,
): Uint8Array {
  const [bgR, bgG, bgB] = findBorderMedianColor(data, width, height, channels);
  const diff = new Uint8Array(width * height);
  for (let index = 0; index < width * height; index++) {
    const offset = index * channels;
    if (channels >= 4 && data[offset + 3] <= ALPHA_THRESHOLD) continue;
    const distance = Math.max(
      Math.abs(data[offset] - bgR),
      Math.abs(data[offset + 1] - bgG),
      Math.abs(data[offset + 2] - bgB),
    );
    diff[index] = distance > 255 ? 255 : distance;
  }
  return diff;
}

function extractClusters(
  diff: Uint8Array,
  width: number,
  height: number,
  threshold: number,
  minArea: number,
  gap: number,
): { foregroundCount: number; clusters: Cluster[] } {
  const pixelCount = width * height;
  const mask = new Uint8Array(pixelCount);
  let foregroundCount = 0;
  for (let index = 0; index < pixelCount; index++) {
    if (diff[index] > threshold) {
      mask[index] = 1;
      foregroundCount++;
    }
  }
  if (foregroundCount === 0) return { foregroundCount, clusters: [] };

  const seen = new Uint8Array(pixelCount);
  const stack = new Int32Array(pixelCount);
  const components: Cluster[] = [];

  for (let start = 0; start < pixelCount; start++) {
    if (!mask[start] || seen[start]) continue;
    let stackSize = 0;
    stack[stackSize++] = start;
    seen[start] = 1;
    let area = 0;
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    while (stackSize > 0) {
      const current = stack[--stackSize];
      const x = current % width;
      const y = (current / width) | 0;
      area++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
          const neighbor = ny * width + nx;
          if (mask[neighbor] && !seen[neighbor]) {
            seen[neighbor] = 1;
            stack[stackSize++] = neighbor;
          }
        }
      }
    }

    if (area >= minArea) {
      components.push({ area, left: minX, top: minY, right: maxX + 1, bottom: maxY + 1 });
    }
  }

  if (components.length === 0) return { foregroundCount, clusters: [] };

  // Merge nearby fragments (for example badge outline pieces, numerals and
  // symbols) without dilating the measured bounding box.
  const parent = Array.from({ length: components.length }, (_, index) => index);
  const find = (value: number): number => {
    let root = value;
    while (parent[root] !== root) {
      parent[root] = parent[parent[root]];
      root = parent[root];
    }
    return root;
  };
  const union = (a: number, b: number): void => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent[rootB] = rootA;
  };

  for (let i = 0; i < components.length; i++) {
    for (let j = i + 1; j < components.length; j++) {
      const a = components[i];
      const b = components[j];
      if (
        a.left - gap <= b.right
        && b.left - gap <= a.right
        && a.top - gap <= b.bottom
        && b.top - gap <= a.bottom
      ) {
        union(i, j);
      }
    }
  }

  const merged = new Map<number, Cluster>();
  for (let index = 0; index < components.length; index++) {
    const root = find(index);
    const component = components[index];
    const current = merged.get(root);
    if (!current) {
      merged.set(root, { ...component });
    } else {
      current.area += component.area;
      current.left = Math.min(current.left, component.left);
      current.top = Math.min(current.top, component.top);
      current.right = Math.max(current.right, component.right);
      current.bottom = Math.max(current.bottom, component.bottom);
    }
  }

  const clusters = [...merged.values()].sort((a, b) => b.area - a.area);
  return { foregroundCount, clusters };
}

function isValidBadgeCluster(cluster: Cluster, width: number, height: number): boolean {
  // Foreground blobs touching the analysis border are usually background
  // gradients or full-bleed artwork, not a compact badge on a wider canvas.
  if (cluster.left <= 0 || cluster.top <= 0 || cluster.right >= width || cluster.bottom >= height) {
    return false;
  }
  const boxWidth = cluster.right - cluster.left;
  const boxHeight = cluster.bottom - cluster.top;
  if (boxWidth <= 0 || boxHeight <= 0) return false;
  // Watermarks and logos can be wide, but achievement badges are compact.
  if (boxWidth > boxHeight * MAX_BADGE_ASPECT_RATIO) return false;
  if (boxWidth / width > MAX_BADGE_WIDTH_RATIO) return false;
  if (boxHeight / height > MAX_BADGE_HEIGHT_RATIO) return false;
  const boxAreaRatio = (boxWidth * boxHeight) / (width * height);
  if (boxAreaRatio > MAX_BADGE_BBOX_AREA_RATIO || boxAreaRatio < MIN_BADGE_BBOX_AREA_RATIO) return false;
  return cluster.area / (width * height) <= MAX_FOREGROUND_RATIO;
}

function intersectionOverUnion(a: Bounds, b: Bounds): number {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.right, b.right);
  const bottom = Math.min(a.bottom, b.bottom);
  if (right <= left || bottom <= top) return 0;
  const intersection = (right - left) * (bottom - top);
  const areaA = (a.right - a.left) * (a.bottom - a.top);
  const areaB = (b.right - b.left) * (b.bottom - b.top);
  return intersection / (areaA + areaB - intersection);
}

function isInsideCenterSquare(bounds: Bounds, width: number, height: number): boolean {
  const side = Math.min(width, height);
  const left = (width - side) / 2;
  const top = (height - side) / 2;
  return (
    bounds.left >= left
    && bounds.right <= left + side
    && bounds.top >= top
    && bounds.bottom <= top + side
  );
}

function looksLikeFullBleedArtwork(
  data: Buffer,
  width: number,
  height: number,
  channels: number,
): boolean {
  const pixelCount = width * height;
  const bins = new Uint32Array(4096);
  let unique = 0;
  for (let index = 0; index < pixelCount; index++) {
    const offset = index * channels;
    const key = ((data[offset] >> 4) << 8) | ((data[offset + 1] >> 4) << 4) | (data[offset + 2] >> 4);
    if (bins[key] === 0) unique++;
    bins[key]++;
  }
  if (unique < FULL_BLEED_MIN_UNIQUE_COLORS) return false;
  let entropy = 0;
  for (const count of bins) {
    if (count === 0) continue;
    const probability = count / pixelCount;
    entropy -= probability * Math.log2(probability);
  }
  return entropy >= FULL_BLEED_MIN_ENTROPY;
}

function detectForegroundBounds(
  data: Buffer,
  width: number,
  height: number,
  channels: number,
): Bounds | null {
  // Photo-like wallpapers fill the whole canvas with rich color variation.
  // Treat them like full-bleed artwork instead of cropping a highlight,
  // watermark or other internal detail as if it were an off-center badge.
  if (looksLikeFullBleedArtwork(data, width, height, channels)) return null;
  const diff = buildContrastMap(data, width, height, channels);
  const pixelCount = width * height;
  // Keep small disconnected pieces (icon wings, numerals, rays) eligible to
  // merge into the main badge instead of dropping them at higher thresholds.
  const minArea = Math.max(2, Math.round(MIN_COMPONENT_AREA_RATIO * pixelCount));
  const gap = Math.max(2, Math.round(CLUSTER_GAP_RATIO * Math.min(width, height)));

  // Fast path for a compact foreground object on a uniform/matte background.
  // This preserves soft-edged artwork (such as a shaded sphere) that loses
  // its outline at higher contrast thresholds.
  const lowest = extractClusters(diff, width, height, CONTRAST_THRESHOLDS[0], minArea, gap);
  if (lowest.foregroundCount / pixelCount > MAX_FOREGROUND_RATIO) {
    // Full-bleed artwork or a full-canvas card: keep the exact center crop
    // instead of letting high-contrast fragments drift away from center.
    return null;
  }
  if (lowest.clusters.length > 0) {
    const top = lowest.clusters[0];
    if (
      isValidBadgeCluster(top, width, height)
      && top.area / lowest.foregroundCount >= DOMINANT_CLUSTER_RATIO
    ) {
      // A detected foreground completely contained by the center square is
      // internal artwork detail, not an off-center badge that needs moving.
      return isInsideCenterSquare(top, width, height) ? null : top;
    }
  }

  const candidates: Candidate[] = [];
  for (let index = 1; index < CONTRAST_THRESHOLDS.length; index++) {
    const threshold = CONTRAST_THRESHOLDS[index];
    const { foregroundCount, clusters } = extractClusters(diff, width, height, threshold, minArea, gap);
    if (clusters.length === 0) continue;
    if (foregroundCount / pixelCount > MAX_FOREGROUND_RATIO) continue;
    const top = clusters[0];
    if (!isValidBadgeCluster(top, width, height)) continue;
    // At patterned-background thresholds the texture can briefly form a wide
    // connected blob with the icon; only compact clusters are stable badges.
    if ((top.right - top.left) / width > MAX_STABLE_BADGE_WIDTH_RATIO) continue;
    if (top.area / foregroundCount < DOMINANT_CLUSTER_RATIO) continue;
    candidates.push({ ...top, threshold });
  }

  // Follow the same object across thresholds and use the median bounds of its
  // stable group. Full-bleed illustrations produce only short-lived fragments
  // and are rejected by GROUP_STABILITY_MIN, falling back to a center crop.
  const groups: CandidateGroup[] = [];
  for (const candidate of candidates) {
    let bestGroup: CandidateGroup | null = null;
    let bestOverlap = 0;
    for (const group of groups) {
      const overlap = intersectionOverUnion(candidate, group.rep);
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestGroup = group;
      }
    }
    if (bestGroup && bestOverlap >= GROUP_IOU_MIN) {
      bestGroup.items.push(candidate);
      bestGroup.rep = {
        left: medianEdge(bestGroup.items.map((item) => item.left)),
        top: medianEdge(bestGroup.items.map((item) => item.top)),
        right: medianEdge(bestGroup.items.map((item) => item.right)),
        bottom: medianEdge(bestGroup.items.map((item) => item.bottom)),
      };
    } else {
      groups.push({ items: [candidate], rep: { ...candidate } });
    }
  }

  // The group with the largest total foreground area carries the most real
  // badge pixels. Smaller fragmented groups can persist over more thresholds
  // (for example when only the brightest half of an icon survives), so raw
  // threshold count is not a reliable primary signal.
  let bestGroup: CandidateGroup | null = null;
  let bestGroupArea = 0;
  for (const group of groups) {
    if (group.items.length < GROUP_STABILITY_MIN) continue;
    const groupArea = group.items.reduce((sum, item) => sum + item.area, 0);
    if (!bestGroup || groupArea > bestGroupArea) {
      bestGroup = group;
      bestGroupArea = groupArea;
    }
  }
  if (!bestGroup) return null;

  // Median bounds keep the badge centered while ignoring transient
  // low-contrast background fragments that can briefly attach to one side of
  // the stable group. Small disconnected pieces remain part of the merged
  // cluster mask so they are still included in the measured bounds.
  const bounds = {
    left: medianEdge(bestGroup.items.map((item) => item.left)),
    top: medianEdge(bestGroup.items.map((item) => item.top)),
    right: medianEdge(bestGroup.items.map((item) => item.right)),
    bottom: medianEdge(bestGroup.items.map((item) => item.bottom)),
  };
  const boxWidth = bounds.right - bounds.left;
  const boxHeight = bounds.bottom - bounds.top;
  if (boxWidth > boxHeight * MAX_BADGE_ASPECT_RATIO) return null;
  return isInsideCenterSquare(bounds, width, height) ? null : bounds;
}

function isUsefulAlphaBounds(bounds: Bounds, width: number, height: number): boolean {
  const boxWidth = bounds.right - bounds.left;
  const boxHeight = bounds.bottom - bounds.top;
  if (boxWidth <= 0 || boxHeight <= 0) return false;
  if (boxWidth / width >= FULL_CANVAS_RATIO && boxHeight / height >= FULL_CANVAS_RATIO) return false;
  return (boxWidth * boxHeight) / (width * height) >= MIN_BADGE_BBOX_AREA_RATIO;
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
 * are 1920x1080 PNGs where the badge can be placed off-center over a flat,
 * textured, or full-bleed background. Detect a compact foreground badge on a
 * small analysis copy; centered badges and full-bleed illustrations keep the
 * exact center square instead of Sharp's unpredictable attention crop.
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

    const alphaBounds = findAlphaBounds(data, width, height, channels);
    let bounds: Bounds | null = null;
    if (alphaBounds && isUsefulAlphaBounds(alphaBounds, width, height)) {
      bounds = alphaBounds;
    }
    if (!bounds) {
      bounds = detectForegroundBounds(data, width, height, channels);
    }

    if (bounds) {
      const scaleX = srcWidth / width;
      const scaleY = srcHeight / height;
      const centerX = ((bounds.left + bounds.right) / 2) * scaleX;
      const centerY = ((bounds.top + bounds.bottom) / 2) * scaleY;
      const maxSide = Math.max(1, Math.min(srcWidth, srcHeight));
      const isCentered = Math.abs(centerX - srcWidth / 2) <= maxSide * CENTER_SNAP_RATIO
        && Math.abs(centerY - srcHeight / 2) <= maxSide * CENTER_SNAP_RATIO;
      if (isCentered) {
        return { strategy: 'extract', region: centerSquareCrop(srcWidth, srcHeight) };
      }
      return {
        strategy: 'extract',
        region: cropAroundBounds(bounds, width, height, srcWidth, srcHeight),
      };
    }

    return { strategy: 'extract', region: centerSquareCrop(srcWidth, srcHeight) };
  } catch {
    return { strategy: 'extract', region: centerSquareCrop(srcWidth, srcHeight) };
  }
}
