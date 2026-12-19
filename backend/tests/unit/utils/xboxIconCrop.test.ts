import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { determineXboxIconCrop } from '../../../src/utils/xboxIconCrop.js';

async function svgToPng(svg: string): Promise<Buffer> {
  return sharp(Buffer.from(svg)).png().toBuffer();
}

describe('determineXboxIconCrop', () => {
  it('crops around a transparent-canvas badge positioned on the right', async () => {
    const png = await svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <rect x="1480" y="320" width="400" height="400" rx="64" fill="#e11d48"/>
      <circle cx="1680" cy="520" r="120" fill="#fde047"/>
    </svg>`);

    const decision = await determineXboxIconCrop(sharp, png, 1920, 1080);

    expect(decision.strategy).toBe('extract');
    if (decision.strategy !== 'extract') return;
    expect(decision.region.left).toBeLessThanOrEqual(1480);
    expect(decision.region.left + decision.region.width).toBeGreaterThanOrEqual(1880);
    expect(decision.region.top).toBeLessThanOrEqual(320);
    expect(decision.region.top + decision.region.height).toBeGreaterThanOrEqual(720);
    expect(decision.region.width).toBe(decision.region.height);
  });

  it('crops around an off-center badge on a solid opaque background', async () => {
    const png = await svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <rect width="1920" height="1080" fill="#0f172a"/>
      <rect x="1420" y="260" width="460" height="520" rx="48" fill="#22c55e"/>
      <path d="M1500 480 L1650 650 L1800 420" stroke="#ffffff" stroke-width="50" fill="none"/>
    </svg>`);

    const decision = await determineXboxIconCrop(sharp, png, 1920, 1080);

    expect(decision.strategy).toBe('extract');
    if (decision.strategy !== 'extract') return;
    expect(decision.region.left).toBeLessThanOrEqual(1420);
    expect(decision.region.left + decision.region.width).toBeGreaterThanOrEqual(1880);
    expect(decision.region.top).toBeLessThanOrEqual(260);
    expect(decision.region.top + decision.region.height).toBeGreaterThanOrEqual(780);
  });

  it('keeps a centered badge fully inside the crop with padding', async () => {
    const png = await svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <rect x="760" y="300" width="400" height="400" rx="64" fill="#38bdf8"/>
    </svg>`);

    const decision = await determineXboxIconCrop(sharp, png, 1920, 1080);

    expect(decision.strategy).toBe('extract');
    if (decision.strategy !== 'extract') return;
    expect(decision.region.left).toBeLessThanOrEqual(760);
    expect(decision.region.left + decision.region.width).toBeGreaterThanOrEqual(1160);
    expect(decision.region.top).toBeLessThanOrEqual(300);
    expect(decision.region.top + decision.region.height).toBeGreaterThanOrEqual(700);
  });

  it('falls back to attention cropping for non-uniform full-bleed artwork', async () => {
    const png = await svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#020617"/>
          <stop offset="0.5" stop-color="#7c3aed"/>
          <stop offset="1" stop-color="#f97316"/>
        </linearGradient>
      </defs>
      <rect width="1920" height="1080" fill="url(#g)"/>
      <circle cx="300" cy="200" r="260" fill="#22d3ee"/>
      <circle cx="1650" cy="880" r="320" fill="#f43f5e"/>
      <path d="M200 950 L900 120 L1700 850 Z" fill="#facc15"/>
    </svg>`);

    const decision = await determineXboxIconCrop(sharp, png, 1920, 1080);

    expect(decision.strategy).toBe('attention');
  });

  it('keeps near-square Xbox 360 icons on the existing full-square crop', async () => {
    const png = await sharp({
      create: {
        width: 64,
        height: 64,
        channels: 4,
        background: { r: 20, g: 40, b: 80, alpha: 1 },
      },
    }).png().toBuffer();

    const decision = await determineXboxIconCrop(sharp, png, 64, 64);

    expect(decision.strategy).toBe('extract');
    if (decision.strategy !== 'extract') return;
    expect(decision.region).toEqual({ left: 0, top: 0, width: 64, height: 64 });
  });
});
