// Draws the Taara star as an SVG: `node scripts/make-icons.mjs`. The PNG files are screenshots of these at each size.
import { writeFileSync } from 'node:fs';

const star = (R) => {
  const round = R * 0.13, r = R - round, pts = [];
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5, d = i % 2 ? r * 0.52 : r;
    pts.push(`${(512 + Math.sin(a) * d).toFixed(1)},${(512 + R * 0.05 - Math.cos(a) * d).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="url(#s)" stroke="url(#s)" stroke-width="${(round * 2).toFixed(1)}" stroke-linejoin="round"/>`;
};
const icon = (R, { bg = true, corner = 0 } = {}) => {
  const rx = R * 1.24, ry = R * 0.3, y = 512 + R * 0.05;
  const arc = (sweep) => `<path d="M${512 - rx} ${y}A${rx} ${ry} 0 0 ${sweep} ${512 + rx} ${y}" fill="none" stroke="#FFE9B8" stroke-width="${R * 0.035}" stroke-linecap="round"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs>
<radialGradient id="s" gradientUnits="userSpaceOnUse" cx="512" cy="${y}" r="${R}"><stop offset="0" stop-color="#FFE9B8"/><stop offset=".42" stop-color="#FFA62B"/><stop offset=".92" stop-color="#FF2E7E"/></radialGradient>
<radialGradient id="b" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#2A2D6B"/><stop offset="1" stop-color="#0A0B1C"/></radialGradient></defs>
${bg ? `<rect width="1024" height="1024" rx="${corner}" fill="url(#b)"/>` : ''}
<g transform="rotate(-20 512 ${y})">${arc(1)}</g>${star(R)}<g transform="rotate(-20 512 ${y})">${arc(0)}<circle cx="${512 + rx * 0.5}" cy="${y + ry * 0.866}" r="${R * 0.085}" fill="#FFF6E8"/></g></svg>`;
};
const out = (path, svg) => writeFileSync(new URL(`../${path}`, import.meta.url), svg);
out('public/icon.svg', icon(350, { corner: 230 }));
out('assets/icon-full.svg', icon(345));
out('assets/icon-safe.svg', icon(255));
out('assets/icon-front.svg', icon(255, { bg: false }));
