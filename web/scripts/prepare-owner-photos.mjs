import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputDirectory = resolve(root, "src/client/assets/photography");

const ownerPhotos = [
  {
    output: "owner-travel-110-sunset.webp",
    sourceSha256:
      "3e1fd0a2797a1ce4093883087a0d81e2f34796cb6690d8dc67fe4851884657b4",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-110.jpg?generation=1779461131426497",
  },
  {
    output: "owner-travel-083-window-profile.webp",
    sourceSha256:
      "bb94be456f0a2d0350d852bce86f32eebd290d16c8598e3570840b14bf2b0d39",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-083.jpg?generation=1779461108860274",
  },
  {
    output: "owner-travel-067-seaside-window.webp",
    sourceSha256:
      "47d1b3e23e2107e19f6df05cd04c6840f01099e7f65cafef1d3938652abf1ee9",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-067.jpg?generation=1779461092125719",
  },
  {
    output: "owner-portrait-155-double-exposure.webp",
    sourceSha256:
      "ede75540e2b68ace560a8b6730994a6ea5d903c6a6df4c8c59928b835ae93608",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/portrait/portrait-155.jpg?generation=1782315663482672",
  },
  {
    output: "owner-portrait-074-forest-walk.webp",
    sourceSha256:
      "67374d748743e1952c3f00915265b56ae497b5d16ce7125883ff4a901e15ba79",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/portrait/portrait-074.jpg?generation=1779460952576189",
  },
  {
    output: "owner-nature-014-mountain-reflection.webp",
    sourceSha256:
      "a8083dc364a85ea61a8348d6e390a0b111fd5a2f28cbb02a75b8b050ea86b268",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-014.jpg?generation=1779356570396534",
  },
  {
    output: "owner-night-003-stair-light.webp",
    sourceSha256:
      "3678e6baed0e915d54772b6b23f69ed0c97599e8e79787bd10e0aeb7fc50df01",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/night/night-003.jpg?generation=1779356541285265",
  },
  {
    output: "owner-travel-117-waterfront.webp",
    sourceSha256:
      "d48e980032b4b54c43c23b7faa72d541e97430382b39d6b2b2e8db37170f7bb7",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-117.jpg?generation=1779461137117194",
  },
  {
    output: "owner-portrait-156-tree-shadow.webp",
    sourceSha256:
      "76bbb024dc500cc2a4b40b1f2f85fbe0c92bb741b62b54be3db71a80f8f5b96c",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/portrait/portrait-156.jpg?generation=1782315669229564",
  },
  {
    output: "owner-nature-020-blue-lake.webp",
    sourceSha256:
      "65290f54ee8588901de4f7292128a2de86c714d14afaae3dc1a0f789e5f6def4",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-020.jpg?generation=1779356576669329",
  },
];

const MAX_BYTES = 350 * 1024;
const USER_AGENT =
  "IELTS-Workbench-owner-photo-pack/1.0 (user-authorized awoelexuan.com assets)";

async function download(url) {
  const response = await fetch(url, {
    headers: { "user-agent": USER_AGENT },
  });

  if (!response.ok) {
    throw new Error(`Download failed (${response.status}) for ${url}`);
  }

  return Buffer.from(await response.arrayBuffer());
}

await mkdir(outputDirectory, { recursive: true });

for (const photo of ownerPhotos) {
  const source = await download(photo.downloadUrl);
  const sourceSha256 = createHash("sha256").update(source).digest("hex");
  if (sourceSha256 !== photo.sourceSha256) {
    throw new Error(
      `${photo.output} source changed: expected ${photo.sourceSha256}, received ${sourceSha256}`,
    );
  }

  const output = await sharp(source)
    .rotate()
    .resize({
      width: 1600,
      height: 1600,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 79, smartSubsample: true })
    .toBuffer();

  if (output.byteLength >= MAX_BYTES) {
    throw new Error(
      `${photo.output} is ${output.byteLength} bytes; expected less than ${MAX_BYTES}`,
    );
  }

  await writeFile(resolve(outputDirectory, photo.output), output);
  process.stdout.write(
    `${photo.output}\t${output.byteLength} bytes\tsource sha256 ${sourceSha256}\n`,
  );
}
