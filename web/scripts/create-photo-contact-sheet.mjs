import { mkdir, readdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const directory = resolve(root, "src/client/assets/photography");
const output = resolve(root, ".tmp/unsplash-contact-sheet.jpg");
await mkdir(dirname(output), { recursive: true });
const files = (await readdir(directory))
  .filter((file) => file.startsWith("unsplash-") && file.endsWith(".webp"))
  .sort();

const columnWidth = 620;
const imageHeight = 330;
const labelHeight = 44;
const gap = 20;
const columns = 3;
const rows = Math.ceil(files.length / columns);
const width = columns * columnWidth + (columns + 1) * gap;
const height = rows * (imageHeight + labelHeight) + (rows + 1) * gap;
const composites = [];

for (const [index, file] of files.entries()) {
  const column = index % columns;
  const row = Math.floor(index / columns);
  const left = gap + column * (columnWidth + gap);
  const top = gap + row * (imageHeight + labelHeight + gap);
  const image = await sharp(resolve(directory, file))
    .resize(columnWidth, imageHeight, { fit: "cover" })
    .jpeg({ quality: 88 })
    .toBuffer();
  const label = Buffer.from(
    `<svg width="${columnWidth}" height="${labelHeight}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#fff"/><text x="12" y="29" font-family="Arial, sans-serif" font-size="18" fill="#111">${file.replace("unsplash-", "").replace(".webp", "")}</text></svg>`,
  );
  composites.push({ input: image, left, top });
  composites.push({ input: label, left, top: top + imageHeight });
}

await sharp({
  create: {
    width,
    height,
    channels: 3,
    background: "#f1f1ee",
  },
})
  .composite(composites)
  .jpeg({ quality: 88 })
  .toFile(output);

process.stdout.write(`${output}\n`);
