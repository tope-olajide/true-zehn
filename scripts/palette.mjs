// Converts the TrueZehn palette (docs/ui-ux-spec.md §3.1) to OKLCH and checks WCAG contrast.
// Run: node scripts/palette.mjs
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
}
function oklch(hex) {
  const [r, g, b] = hexToRgb(hex).map(toLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, B);
  let H = (Math.atan2(B, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return `oklch(${L.toFixed(3)} ${C.toFixed(3)} ${C < 0.002 ? 0 : H.toFixed(1)})`;
}
const lum = (hex) => {
  const [r, g, b] = hexToRgb(hex).map(toLin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return ((x + 0.05) / (y + 0.05)).toFixed(2);
};

const palette = process.argv[2] === "light" ? JSON.parse(process.argv[3]) : {
  background: "#0D1420", sidebar: "#111B2A", card: "#172334", raised: "#1D2B3E",
  foreground: "#EDF2F8", muted: "#9AA9BB", border: "#2A394D",
  primary: "#8193FF", success: "#43B8A8", attention: "#E3B15F", destructive: "#E16C6C",
};
for (const [k, v] of Object.entries(palette)) console.log(`${k.padEnd(12)} ${v} -> ${oklch(v)}`);
const pairs = [
  ["foreground", "background"], ["foreground", "card"], ["muted", "background"], ["muted", "card"],
  ["primary", "background"], ["primary", "card"], ["success", "card"], ["attention", "card"], ["destructive", "card"],
  ["background", "primary"],
];
console.log("\ncontrast (AA text >= 4.5)");
for (const [a, b] of pairs) if (palette[a] && palette[b]) console.log(`${a} on ${b}: ${contrast(palette[a], palette[b])}`);
