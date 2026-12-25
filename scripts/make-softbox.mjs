// Draws the home page's lighting figure in code (SVG) and rasterizes it with
// the site's own sharp: a softbox casting its key light onto a seamless
// backdrop. Palette keeps to the site's tokens: petrol ground, brass rim,
// warm diffuser. No text in the image.
import { mkdirSync } from "node:fs";
import sharp from "sharp";

const W = 1200;
const H = 900;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 1200 900">
  <defs>
    <radialGradient id="pool" cx="50%" cy="44%" r="60%">
      <stop offset="0" stop-color="#F7E7C2" stop-opacity="0.92"/>
      <stop offset="0.45" stop-color="#D9A967" stop-opacity="0.34"/>
      <stop offset="1" stop-color="#D9A967" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="sweep" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1B4C58"/>
      <stop offset="1" stop-color="#123843"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="#0E2A31"/>
  <path d="M140 110 H1060 Q1110 110 1110 160 V520 Q1110 700 930 710 H270 Q90 700 90 520 V160 Q90 110 140 110 Z" fill="url(#sweep)"/>
  <rect x="90" y="710" width="1020" height="50" fill="#0B2229"/>
  <ellipse cx="620" cy="420" rx="430" ry="320" fill="url(#pool)"/>
  <g transform="rotate(-22 330 210)">
    <rect x="210" y="140" width="240" height="170" rx="12" fill="#163E49" stroke="#E5B45B" stroke-width="7"/>
    <rect x="228" y="158" width="204" height="134" rx="7" fill="#F2D9AC"/>
    <rect x="210" y="140" width="30" height="170" rx="12" fill="#0E2A31" opacity="0.5"/>
  </g>
  <rect x="323" y="330" width="14" height="330" rx="7" fill="#1B4C58"/>
  <path d="M330 660 L266 736 M330 660 L394 736 M330 660 V742" stroke="#1B4C58" stroke-width="15" stroke-linecap="round"/>
</svg>`;

mkdirSync("public/images", { recursive: true });
await sharp(Buffer.from(svg)).png().toFile("public/images/studio-softbox.png");
console.log("wrote public/images/studio-softbox.png");
