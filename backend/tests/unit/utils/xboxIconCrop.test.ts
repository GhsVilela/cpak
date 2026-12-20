import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { determineXboxIconCrop, type CropRegion } from '../../../src/utils/xboxIconCrop.js';

async function svgToPng(svg: string): Promise<Buffer> {
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function rawToPng(
  width: number,
  height: number,
  paint: (data: Buffer) => void,
): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 3);
  paint(data);
  return sharp(data, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

function expectRegionToContain(region: CropRegion, left: number, top: number, right: number, bottom: number): void {
  expect(region.left).toBeLessThanOrEqual(left);
  expect(region.left + region.width).toBeGreaterThanOrEqual(right);
  expect(region.top).toBeLessThanOrEqual(top);
  expect(region.top + region.height).toBeGreaterThanOrEqual(bottom);
}

describe('determineXboxIconCrop', () => {
  it('crops around a transparent-canvas badge positioned on the right', async () => {
    const png = await svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <rect x="1480" y="320" width="400" height="400" rx="64" fill="#e11d48"/>
      <circle cx="1680" cy="520" r="120" fill="#fde047"/>
    </svg>`);

    const decision = await determineXboxIconCrop(sharp, png, 1920, 1080);

    expect(decision.strategy).toBe('extract');
    expectRegionToContain(decision.region, 1480, 320, 1880, 720);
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
    expectRegionToContain(decision.region, 1420, 260, 1880, 780);
  });

  it('centers a compact badge on a noisy dark background', async () => {
    const png = await svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <rect width="1920" height="1080" fill="#090909"/>
      <g fill="#3a3a3a">
        <circle cx="120" cy="120" r="3"/><circle cx="1700" cy="180" r="2"/>
        <circle cx="300" cy="900" r="4"/><circle cx="1550" cy="950" r="3"/>
        <circle cx="980" cy="80" r="2"/><circle cx="80" cy="560" r="2"/>
      </g>
      <rect x="1220" y="400" width="420" height="420" rx="40" fill="none" stroke="#f8fafc" stroke-width="26"/>
      <circle cx="1430" cy="610" r="120" fill="#ef4444"/>
      <path d="M1340 660 L1430 500 L1520 660 Z" fill="#ffffff"/>
    </svg>`);

    const decision = await determineXboxIconCrop(sharp, png, 1920, 1080);

    expect(decision.strategy).toBe('extract');
    expectRegionToContain(decision.region, 1220, 400, 1640, 820);
    expect(decision.region.left + decision.region.width / 2).toBeGreaterThan(1380);
    expect(decision.region.left + decision.region.width / 2).toBeLessThan(1480);
  });

  it('centers a soft sphere badge on a solid opaque canvas', async () => {
    const png = await svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <rect width="1920" height="1080" fill="#000000"/>
      <circle cx="1350" cy="535" r="470" fill="#1b1f26"/>
      <circle cx="1350" cy="535" r="360" fill="#2f3640"/>
      <circle cx="1220" cy="640" r="120" fill="#6b7280"/>
      <circle cx="1580" cy="210" r="46" fill="#f8fafc"/>
      <circle cx="1555" cy="250" r="18" fill="#e2e8f0"/>
    </svg>`);

    const decision = await determineXboxIconCrop(sharp, png, 1920, 1080);

    expect(decision.strategy).toBe('extract');
    expectRegionToContain(decision.region, 880, 65, 1820, 1005);
    expect(Math.abs(decision.region.left + decision.region.width / 2 - 1350)).toBeLessThanOrEqual(24);
    expect(decision.region.width).toBeGreaterThanOrEqual(1000);
  });

  it('centers a compact badge on a full-bleed patterned background', async () => {
    const png = await svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <rect width="1920" height="1080" fill="#0b151e"/>
      <g stroke="#1d303d" stroke-width="12" fill="none">
        <path d="M0 0 L1920 1080 M0 360 L1560 1080 M360 0 L1920 900 M0 720 L840 1080 M720 0 L1920 720 M0 108 L1920 1188 M1080 0 L0 1080 M1560 0 L0 960 M1920 180 L360 1080 M1200 0 L0 720 M1920 540 L840 1080 M480 0 L0 360"/>
        <rect x="240" y="120" width="420" height="300" transform="rotate(18 450 270)"/>
        <rect x="1080" y="220" width="460" height="280" transform="rotate(-16 1310 360)"/>
        <rect x="180" y="640" width="380" height="260" transform="rotate(14 370 770)"/>
        <rect x="960" y="700" width="360" height="260" transform="rotate(-12 1140 830)"/>
      </g>
      <g fill="#f8fafc">
        <path d="M1368 954 L1520 540 L1560 552 L1430 940 Z"/>
        <path d="M1450 830 L1720 640 L1794 720 L1500 920 Z"/>
        <path d="M1660 804 L1794 900 L1740 954 L1644 858 Z"/>
      </g>
      <path d="M1500 820 L1690 800 L1680 890 L1510 910 Z" fill="#475569"/>
      <rect x="1570" y="600" width="220" height="90" fill="#ff6b2c"/>
    </svg>`);

    const decision = await determineXboxIconCrop(sharp, png, 1920, 1080);

    expect(decision.strategy).toBe('extract');
    expectRegionToContain(decision.region, 1368, 540, 1794, 954);
    expect(decision.region.width).toBeLessThan(800);
    expect(Math.abs(decision.region.left + decision.region.width / 2 - 1581)).toBeLessThanOrEqual(45);
    expect(Math.abs(decision.region.top + decision.region.height / 2 - 747)).toBeLessThanOrEqual(45);
  });

  it('centers a detailed icon with separated bright pieces on a patterned background', async () => {
    const png = await svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <rect width="1920" height="1080" fill="#0b151e"/>
      <g stroke="#1d303d" stroke-width="12" fill="none">
        <path d="M0 0 L1920 1080 M0 360 L1560 1080 M360 0 L1920 900 M0 720 L840 1080 M720 0 L1920 720 M0 108 L1920 1188 M1080 0 L0 1080 M1560 0 L0 960 M1920 180 L360 1080 M1200 0 L0 720 M1920 540 L840 1080 M480 0 L0 360"/>
        <rect x="240" y="120" width="420" height="300" transform="rotate(18 450 270)"/>
        <rect x="1080" y="220" width="460" height="280" transform="rotate(-16 1310 360)"/>
        <rect x="180" y="640" width="380" height="260" transform="rotate(14 370 770)"/>
        <rect x="960" y="700" width="360" height="260" transform="rotate(-12 1140 830)"/>
      </g>
      <g fill="#f8fafc">
        <path d="M1368 540 L1510 540 L1566 760 L1450 870 L1380 810 Z"/>
        <rect x="1400" y="610" width="110" height="190" fill="#0b151e"/>
        <path d="M1616 548 L1794 620 L1768 690 L1592 618 Z"/>
        <path d="M1628 744 L1790 760 L1780 900 L1618 884 Z"/>
      </g>
      <path d="M1450 884 L1558 960 L1630 928 L1520 862 Z" fill="#cbd5e1" opacity="0.42"/>
    </svg>`);

    const decision = await determineXboxIconCrop(sharp, png, 1920, 1080);

    expect(decision.strategy).toBe('extract');
    expectRegionToContain(decision.region, 1368, 540, 1794, 960);
    expect(decision.region.width).toBeLessThan(800);
    expect(Math.abs(decision.region.left + decision.region.width / 2 - 1584)).toBeLessThanOrEqual(55);
    expect(Math.abs(decision.region.top + decision.region.height / 2 - 744)).toBeLessThanOrEqual(55);
  });

  it('keeps a centered card on textured paper on the exact center square', async () => {
    const png = await svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <defs>
        <linearGradient id="paper" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#6c5a48"/>
          <stop offset="0.5" stop-color="#9a8468"/>
          <stop offset="1" stop-color="#6c5a48"/>
        </linearGradient>
      </defs>
      <rect width="1920" height="1080" fill="url(#paper)"/>
      <g fill="#7d6952" opacity="0.35">
        <circle cx="180" cy="160" r="120"/><circle cx="1760" cy="920" r="150"/>
        <circle cx="900" cy="40" r="90"/><circle cx="240" cy="700" r="70"/>
      </g>
      <rect x="512" y="98" width="896" height="884" transform="rotate(2 960 540)" fill="#f7eedc"/>
      <rect x="572" y="158" width="776" height="764" transform="rotate(2 960 540)" fill="#334b60"/>
      <circle cx="900" cy="430" r="150" fill="#d9c7a4"/>
      <path d="M700 760 L900 500 L1130 760 Z" fill="#1f2937"/>
    </svg>`);

    const decision = await determineXboxIconCrop(sharp, png, 1920, 1080);

    expect(decision.strategy).toBe('extract');
    expect(decision.region).toEqual({ left: 420, top: 0, width: 1080, height: 1080 });
  });

  it('keeps a full-bleed illustration on the exact center square', async () => {
    const png = await svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <rect width="1920" height="1080" fill="#0c0c0c"/>
      <rect x="54" y="48" width="1812" height="984" rx="46" fill="#c7d8a4"/>
      <circle cx="520" cy="300" r="190" fill="#f59e0b" opacity="0.8"/>
      <path d="M700 1020 C700 520 940 320 1220 380 C1480 430 1400 820 1160 780 C1020 760 1100 560 1220 560 C1330 560 1350 760 1180 900 L1300 1020 Z" fill="#18181b"/>
      <g fill="#fef3c7">
        <path d="M1440 250 L1500 360 L1600 320 L1530 410 L1620 500 L1490 470 L1420 540 L1400 430 L1300 380 L1390 340 Z"/>
        <circle cx="300" cy="760" r="70"/><circle cx="1680" cy="820" r="42"/>
      </g>
      <path d="M1100 720 C1180 800 1320 860 1500 880" stroke="#ffffff" stroke-width="22" fill="none"/>
    </svg>`);

    const decision = await determineXboxIconCrop(sharp, png, 1920, 1080);

    expect(decision.strategy).toBe('extract');
    expect(decision.region).toEqual({ left: 420, top: 0, width: 1080, height: 1080 });
  });

  it('falls back to the center square for non-uniform full-bleed artwork', async () => {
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

    expect(decision.strategy).toBe('extract');
    expect(decision.region).toEqual({ left: 420, top: 0, width: 1080, height: 1080 });
  });

  it('keeps the center square when a compact bright detail sits inside poster artwork', async () => {
    const png = await svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <rect width="1920" height="1080" fill="#27221b"/>
      <rect x="0" y="600" width="1920" height="480" fill="#4a4133"/>
      <g fill="#3a3428">
        <circle cx="240" cy="240" r="150"/><circle cx="1660" cy="340" r="180"/>
        <rect x="520" y="120" width="300" height="220" transform="rotate(14 670 230)"/>
      </g>
      <rect x="1120" y="700" width="140" height="90" fill="#ffffff"/>
      <path d="M1040 790 L1260 790 L1220 830 L1080 830 Z" fill="#e2e8f0"/>
    </svg>`);

    const decision = await determineXboxIconCrop(sharp, png, 1920, 1080);

    expect(decision.strategy).toBe('extract');
    expect(decision.region).toEqual({ left: 420, top: 0, width: 1080, height: 1080 });
  });

  it('keeps the center square when a foreground gradient blob touches the canvas border', async () => {
    const png = await svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <rect width="1920" height="1080" fill="#140f0d"/>
      <path d="M0 120 L1150 120 L1150 860 L0 860 Z" fill="#3a2c16"/>
      <circle cx="960" cy="540" r="230" fill="none" stroke="#9fffe0" stroke-width="30"/>
      <path d="M960 400 L1060 700 L960 640 L860 700 Z" fill="none" stroke="#d8fff2" stroke-width="20"/>
    </svg>`);

    const decision = await determineXboxIconCrop(sharp, png, 1920, 1080);

    expect(decision.strategy).toBe('extract');
    expect(decision.region).toEqual({ left: 420, top: 0, width: 1080, height: 1080 });
  });

  it('keeps the center square for colorful full-bleed wallpapers with an off-center bright detail', async () => {
    const png = await rawToPng(320, 180, (data) => {
      for (let index = 0; index < data.length; index += 3) {
        data[index] = 30;
        data[index + 1] = 28;
        data[index + 2] = 26;
      }
      let seed = 12345;
      const random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let y = 35; y < 150; y++) {
        for (let x = 25; x < 205; x++) {
          const offset = (y * 320 + x) * 3;
          data[offset] = Math.floor(random() * 256);
          data[offset + 1] = Math.floor(random() * 256);
          data[offset + 2] = Math.floor(random() * 256);
        }
      }
      for (let y = 25; y < 48; y++) {
        for (let x = 282; x < 307; x++) {
          const offset = (y * 320 + x) * 3;
          data[offset] = 255;
          data[offset + 1] = 250;
          data[offset + 2] = 240;
        }
      }
    });

    const decision = await determineXboxIconCrop(sharp, png, 320, 180);

    expect(decision.strategy).toBe('extract');
    expect(decision.region).toEqual({ left: 70, top: 0, width: 180, height: 180 });
  });

  it('keeps the center square when a dark full-bleed scene has an off-center wide watermark', async () => {
    const png = await rawToPng(320, 180, (data) => {
      for (let y = 0; y < 180; y++) {
        for (let x = 0; x < 320; x++) {
          const offset = (y * 320 + x) * 3;
          data[offset] = 22 + Math.floor((x / 320) * 10);
          data[offset + 1] = 24 + Math.floor((y / 180) * 8);
          data[offset + 2] = 28;
        }
      }
      for (let y = 157; y < 173; y++) {
        for (let x = 12; x < 84; x++) {
          const offset = (y * 320 + x) * 3;
          data[offset] = 220;
          data[offset + 1] = 40;
          data[offset + 2] = 30;
        }
      }
    });

    const decision = await determineXboxIconCrop(sharp, png, 320, 180);

    expect(decision.strategy).toBe('extract');
    expect(decision.region).toEqual({ left: 70, top: 0, width: 180, height: 180 });
  });

  it('centers a badge while keeping its small disconnected pieces', async () => {
    const png = await svgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
      <rect width="1920" height="1080" fill="#0b151e"/>
      <g stroke="#1d303d" stroke-width="12" fill="none">
        <path d="M0 0 L1920 1080 M0 360 L1560 1080 M360 0 L1920 900 M0 720 L840 1080 M720 0 L1920 720 M0 108 L1920 1188 M1080 0 L0 1080 M1560 0 L0 960 M1920 180 L360 1080 M1200 0 L0 720 M1920 540 L840 1080 M480 0 L0 360"/>
      </g>
      <rect x="1340" y="650" width="90" height="90" fill="#2c3f4e"/>
      <g fill="#f8fafc">
        <path d="M1480 520 L1670 520 L1720 700 L1560 820 L1430 720 Z"/>
        <rect x="1500" y="590" width="70" height="180" fill="#0b151e"/>
        <rect x="1740" y="730" width="22" height="90"/>
        <rect x="1490" y="840" width="45" height="32"/>
        <rect x="1555" y="840" width="45" height="32"/>
        <rect x="1620" y="840" width="45" height="32"/>
      </g>
    </svg>`);

    const decision = await determineXboxIconCrop(sharp, png, 1920, 1080);

    expect(decision.strategy).toBe('extract');
    expectRegionToContain(decision.region, 1430, 520, 1762, 872);
    expect(Math.abs(decision.region.left + decision.region.width / 2 - 1596)).toBeLessThanOrEqual(15);
    expect(Math.abs(decision.region.top + decision.region.height / 2 - 696)).toBeLessThanOrEqual(15);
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
    expect(decision.region).toEqual({ left: 0, top: 0, width: 64, height: 64 });
  });
});
