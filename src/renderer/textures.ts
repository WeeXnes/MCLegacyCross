const DARK_NEWS_PALETTE: [number, number, number][] = [
  [28, 28, 28], // #1C1C1C
  [22, 22, 22], // #161616
  [35, 35, 35], // #232323
  [16, 16, 16], // #101010
  [42, 42, 42], // #2A2A2A
];

const DARK_NEWS_PATTERN: number[][] = [
  [0, 1, 0, 2, 0, 0, 3, 0, 1, 0, 2, 0, 0, 1, 0, 0],
  [1, 2, 1, 0, 4, 0, 1, 2, 0, 4, 0, 1, 2, 0, 3, 0],
  [0, 1, 0, 3, 0, 1, 0, 0, 2, 0, 1, 0, 0, 4, 0, 1],
  [2, 0, 4, 0, 1, 0, 3, 1, 0, 3, 0, 3, 1, 0, 2, 0],
  [0, 3, 0, 1, 0, 2, 0, 0, 1, 0, 2, 0, 0, 3, 0, 1],
  [1, 0, 2, 0, 3, 0, 1, 4, 0, 3, 0, 1, 4, 0, 1, 0],
  [0, 4, 0, 1, 0, 3, 0, 1, 2, 0, 3, 0, 1, 2, 0, 3],
  [2, 0, 1, 0, 2, 0, 4, 0, 1, 0, 0, 4, 0, 1, 3, 0],
  [0, 1, 0, 3, 0, 1, 0, 2, 0, 1, 2, 0, 3, 0, 1, 0],
  [3, 0, 2, 0, 4, 0, 1, 0, 3, 0, 0, 1, 0, 2, 0, 4],
  [0, 4, 0, 1, 0, 3, 0, 3, 0, 3, 1, 0, 4, 0, 1, 0],
  [1, 0, 3, 0, 2, 0, 1, 0, 2, 0, 0, 3, 0, 3, 0, 2],
  [0, 2, 0, 3, 0, 4, 0, 1, 0, 4, 1, 0, 2, 0, 3, 0],
  [4, 0, 1, 0, 3, 0, 2, 0, 3, 0, 0, 3, 0, 1, 0, 1],
  [0, 3, 0, 2, 0, 1, 0, 4, 0, 1, 2, 0, 4, 0, 3, 0],
  [1, 0, 3, 0, 1, 0, 3, 0, 1, 0, 0, 1, 0, 3, 0, 0],
];

const DIRT_PALETTE: [number, number, number][] = [
  [134, 96, 67],  // #866043
  [87, 61, 38],   // #573D26
  [110, 78, 53],  // #6E4E35
  [150, 108, 74], // #966C4A
  [168, 121, 84], // #A87954
  [70, 48, 30],   // #46301E
];

const DIRT_PATTERN: number[][] = [
  [0, 1, 0, 2, 0, 0, 3, 0, 1, 0, 2, 0, 0, 1, 0, 0],
  [1, 2, 1, 0, 4, 0, 1, 2, 0, 4, 0, 1, 2, 0, 3, 0],
  [0, 1, 0, 3, 0, 1, 0, 0, 2, 0, 1, 0, 0, 4, 0, 1],
  [2, 0, 4, 0, 1, 0, 5, 1, 0, 3, 0, 5, 1, 0, 2, 0],
  [0, 3, 0, 1, 0, 2, 0, 0, 1, 0, 2, 0, 0, 3, 0, 1],
  [1, 0, 2, 0, 5, 0, 1, 4, 0, 5, 0, 1, 4, 0, 1, 0],
  [0, 4, 0, 1, 0, 3, 0, 1, 2, 0, 3, 0, 1, 2, 0, 5],
  [2, 0, 1, 0, 2, 0, 4, 0, 1, 0, 0, 4, 0, 1, 3, 0],
  [0, 1, 0, 5, 0, 1, 0, 2, 0, 1, 2, 0, 5, 0, 1, 0],
  [3, 0, 2, 0, 4, 0, 1, 0, 5, 0, 0, 1, 0, 2, 0, 4],
  [0, 4, 0, 1, 0, 3, 0, 5, 0, 3, 1, 0, 4, 0, 1, 0],
  [1, 0, 5, 0, 2, 0, 1, 0, 2, 0, 0, 3, 0, 5, 0, 2],
  [0, 2, 0, 3, 0, 4, 0, 1, 0, 4, 1, 0, 2, 0, 3, 0],
  [4, 0, 1, 0, 5, 0, 2, 0, 3, 0, 0, 5, 0, 1, 0, 1],
  [0, 5, 0, 2, 0, 1, 0, 4, 0, 1, 2, 0, 4, 0, 5, 0],
  [1, 0, 3, 0, 1, 0, 3, 0, 1, 0, 0, 1, 0, 3, 0, 0],
];

function renderPatternToDataURL(
  pattern: number[][],
  palette: [number, number, number][],
  scale: number
): string {
  if (typeof document === 'undefined') return '';
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size * scale;
  canvas.height = size * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b] = palette[pattern[y][x]];
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  return canvas.toDataURL('image/png');
}

let cachedDarkNewsUrl: string | null = null;
let cachedDirtUrl: string | null = null;

export function getDarkNewsTextureUrl(): string {
  if (!cachedDarkNewsUrl) {
    cachedDarkNewsUrl = renderPatternToDataURL(DARK_NEWS_PATTERN, DARK_NEWS_PALETTE, 2);
  }
  return cachedDarkNewsUrl;
}

export function getDirtIconUrl(): string {
  if (!cachedDirtUrl) {
    cachedDirtUrl = renderPatternToDataURL(DIRT_PATTERN, DIRT_PALETTE, 1);
  }
  return cachedDirtUrl;
}
