import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputDirectory = resolve(root, "src/client/assets/photography");

const photos = [
  {
    output: "unsplash-01-misty-peaks.webp",
    downloadUrl: "https://images.unsplash.com/photo-1753010835776-3fd4bf38ef3c?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-02-dark-dunes.webp",
    downloadUrl: "https://images.unsplash.com/photo-1772289093105-b82221c0e13e?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-03-blue-mist-lake.webp",
    downloadUrl: "https://images.unsplash.com/photo-1561765781-f7de2b8c56a5?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-04-faroe-coast.webp",
    downloadUrl: "https://images.unsplash.com/photo-1774787475007-78c3a12ff739?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-05-storm-island.webp",
    downloadUrl: "https://images.unsplash.com/photo-1750688649605-db55a2941742?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-06-red-mountains.webp",
    downloadUrl: "https://images.unsplash.com/photo-1477346611705-65d1883cee1e?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-07-muted-rocky-coast.webp",
    downloadUrl: "https://images.unsplash.com/photo-1768066578241-bbe27f09490e?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-08-silver-coast.webp",
    downloadUrl: "https://images.unsplash.com/photo-1772411650997-ee9db46c4a27?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-09-autumn-road.webp",
    downloadUrl: "https://images.unsplash.com/photo-1760907339681-cf07eb932797?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-10-shadow-building.webp",
    downloadUrl: "https://images.unsplash.com/photo-1741447419544-f760c35742d4?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-11-white-stairwell.webp",
    downloadUrl: "https://images.unsplash.com/photo-1551188904-508a9d7c6214?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-12-concrete-windows.webp",
    downloadUrl: "https://images.unsplash.com/photo-1493043860013-5f834be35304?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-13-sunlit-lobby.webp",
    downloadUrl: "https://images.unsplash.com/photo-1737256357972-ffc8235b5d04?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-14-industrial-room.webp",
    downloadUrl: "https://images.unsplash.com/photo-1761034278174-bf8d69530182?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-15-brutalist-room.webp",
    downloadUrl: "https://images.unsplash.com/photo-1774021797263-81fc153bb55d?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-16-white-interior.webp",
    downloadUrl: "https://images.unsplash.com/photo-1771678040857-51d00a11be7a?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-17-foggy-night-street.webp",
    downloadUrl: "https://images.unsplash.com/photo-1714808172234-7badc2c1b0cd?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-18-window-light.webp",
    downloadUrl: "https://images.unsplash.com/photo-1772510485623-4c2e507f58d7?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-19-film-light-leak.webp",
    downloadUrl: "https://images.unsplash.com/photo-1778961420034-7f437e0a3b0b?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-20-lonely-tower.webp",
    downloadUrl: "https://images.unsplash.com/photo-1745564827925-1b04e4901fd0?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-21-horizontal-light.webp",
    downloadUrl: "https://images.unsplash.com/photo-1762985304956-a188daf0dec5?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-22-mountain-plane.webp",
    downloadUrl: "https://images.unsplash.com/photo-1631781333591-fa0b292500f2?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-23-field-house.webp",
    downloadUrl: "https://images.unsplash.com/photo-1634906114442-6c1c9dee543b?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
  {
    output: "unsplash-24-beach-fence.webp",
    downloadUrl: "https://images.unsplash.com/photo-1642174811377-c17ec308626f?auto=format&fit=max&fm=jpg&q=86&w=2400",
  },
];

const MAX_BYTES = 350 * 1024;
const USER_AGENT =
  "IELTS-Workbench-unsplash-photo-pack/1.0 (private study site; source ledger in repository)";

async function download(url) {
  const response = await fetch(url, {
    headers: {
      accept: "image/jpeg",
      "user-agent": USER_AGENT,
    },
  });

  if (!response.ok) {
    throw new Error(`Download failed (${response.status}) for ${url}`);
  }

  return Buffer.from(await response.arrayBuffer());
}

await mkdir(outputDirectory, { recursive: true });

for (const photo of photos) {
  const source = await download(photo.downloadUrl);
  const sourceSha256 = createHash("sha256").update(source).digest("hex");

  let output;
  let selectedQuality = 78;
  for (const quality of [78, 72, 66, 60, 54]) {
    output = await sharp(source)
      .rotate()
      .resize({
        width: 1600,
        height: 1600,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality, smartSubsample: true })
      .toBuffer();
    if (output.byteLength < MAX_BYTES) {
      selectedQuality = quality;
      break;
    }
  }

  if (output === undefined || output.byteLength >= MAX_BYTES) {
    throw new Error(
      `${photo.output} is ${output?.byteLength ?? 0} bytes; expected less than ${MAX_BYTES}`,
    );
  }

  await writeFile(resolve(outputDirectory, photo.output), output);
  process.stdout.write(
    `${photo.output}\t${output.byteLength} bytes\tquality ${selectedQuality}\tsource sha256 ${sourceSha256}\n`,
  );
}
