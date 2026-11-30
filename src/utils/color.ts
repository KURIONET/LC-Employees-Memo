export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

/**
 * HEX (#RRGGBB / #RGB) または RGB表記 (rgb(r,g,b) / RGB(r,g,b) / r,g,b) を { r, g, b } に変換
 */
export function parseColorToRgb(color: string | undefined | null): RgbColor | null {
  if (!color) return null;
  const s = color.trim();
  if (!s) return null;

  const hex6 = s.match(/^#?([0-9a-fA-F]{6})$/);
  if (hex6) {
    const v = hex6[1];
    return {
      r: parseInt(v.slice(0, 2), 16),
      g: parseInt(v.slice(2, 4), 16),
      b: parseInt(v.slice(4, 6), 16),
    };
  }

  const hex3 = s.match(/^#?([0-9a-fA-F]{3})$/);
  if (hex3) {
    const v = hex3[1];
    return {
      r: parseInt(v[0] + v[0], 16),
      g: parseInt(v[1] + v[1], 16),
      b: parseInt(v[2] + v[2], 16),
    };
  }

  const rgbMatch = s.match(/^rgb\s*\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i);
  if (rgbMatch) {
    return {
      r: clampByte(Number(rgbMatch[1])),
      g: clampByte(Number(rgbMatch[2])),
      b: clampByte(Number(rgbMatch[3])),
    };
  }

  const csvMatch = s.match(/^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/);
  if (csvMatch) {
    return {
      r: clampByte(Number(csvMatch[1])),
      g: clampByte(Number(csvMatch[2])),
      b: clampByte(Number(csvMatch[3])),
    };
  }

  return null;
}

export function rgbToHexColor(r: number, g: number, b: number): string {
  const rb = clampByte(r).toString(16).padStart(2, '0');
  const gb = clampByte(g).toString(16).padStart(2, '0');
  const bb = clampByte(b).toString(16).padStart(2, '0');
  return `#${rb}${gb}${bb}`;
}

export function formatColorAsRgb(color: string | undefined | null): string {
  const rgb = parseColorToRgb(color);
  if (!rgb) return (color ?? '').trim();
  return `RGB(${rgb.r}, ${rgb.g}, ${rgb.b})`;
}

export function toPickerHexColor(color: string | undefined | null, fallback = '#3b82f6'): string {
  const rgb = parseColorToRgb(color);
  if (!rgb) return fallback;
  return rgbToHexColor(rgb.r, rgb.g, rgb.b);
}
