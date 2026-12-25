// Regenerates the two raster icons every page's head asks for from the one
// SVG source (app/icon.svg): the apple-touch-icon Next links in the head and
// the /favicon.ico browsers request when nothing better exists.
import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";

const svg = readFileSync("app/icon.svg");
const DARK = "#0e2a31";

const apple = await sharp(svg, { density: 300 })
  .resize(180, 180)
  .flatten({ background: DARK })
  .png()
  .toBuffer();
writeFileSync("public/apple-touch-icon.png", apple);

const png32 = await sharp(svg, { density: 300 })
  .resize(32, 32)
  .flatten({ background: DARK })
  .png()
  .toBuffer();
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(1, 4);
const entry = Buffer.alloc(16);
entry[0] = 32;
entry[1] = 32;
entry[2] = 0;
entry[3] = 0;
entry.writeUInt16LE(1, 4);
entry.writeUInt16LE(32, 6);
entry.writeUInt32LE(png32.length, 8);
entry.writeUInt32LE(22, 12);
writeFileSync("public/favicon.ico", Buffer.concat([header, entry, png32]));

console.log("favicon.ico", png32.length, "bytes; apple-touch-icon.png", apple.length, "bytes");
