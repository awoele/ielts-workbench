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
  {
    output: "owner-nature-046-clouded-peaks.webp",
    sourceSha256:
      "3097bcbc6fd414b0ec25d2393c9777f4277dc2b217ee321efc46fd8109b94bc3",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-046.jpg?generation=1779460888374257",
  },
  {
    output: "owner-nature-010-car-window-mountains.webp",
    sourceSha256:
      "739496434a36ee77e5ab0c20057e30d8f879d46db7733e7feb42cc1f9cdf74b3",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-010.jpg?generation=1779356566213047",
  },
  {
    output: "owner-nature-011-mirror-mountains.webp",
    sourceSha256:
      "2028f950c78fc8f481607ec6e8415f61894f80201ef70555e50c02d5a5f04e62",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-011.jpg?generation=1779356567386417",
  },
  {
    output: "owner-nature-012-pink-mountain-plain.webp",
    sourceSha256:
      "5294456e85ce4097fe85a320ab1663489bfaf183606c19eb4fc1dfec5d40acff",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-012.jpg?generation=1779356568311788",
  },
  {
    output: "owner-nature-016-pale-winter-shore.webp",
    sourceSha256:
      "b80acfe8b181fdaf4e94893baf851f14cc782ed23201674e591d7cdd43994f90",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-016.jpg?generation=1779356573367836",
  },
  {
    output: "owner-nature-045-mountain-shadow.webp",
    sourceSha256:
      "9f98fb0e24ee78160d2f651d17beef4aa7a8b888f58166e1981b4d5c2d9219fe",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-045.jpg?generation=1779460884920528",
  },
  {
    output: "owner-nature-055-garden-church.webp",
    sourceSha256:
      "830627cc7894e457d1b87ebd74f1d6a7bef20b754c9eb884f7097a0656a50158",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-055.jpg?generation=1779460903132866",
  },
  {
    output: "owner-nature-057-rainy-green-fields.webp",
    sourceSha256:
      "a252048714eb1ee4712362ed14271919d5fa62ba1fdb89772096986836e13fe4",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-057.jpg?generation=1779460902544214",
  },
  {
    output: "owner-nature-069-warm-clouded-peaks.webp",
    sourceSha256:
      "18655b884adc29d02286efc668bad3d971ec6c5af037fbf2a02f816652805894",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-069.jpg?generation=1779460916692188",
  },
  {
    output: "owner-nature-087-forest-backlight.webp",
    sourceSha256:
      "c30ad935e606153e47ceb63461be9655a28e7521d97e3dca9bae29a88afcd868",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-087.jpg?generation=1779460938453307",
  },
  {
    output: "owner-nature-088-lake-island.webp",
    sourceSha256:
      "0ad631c4170dda801db72c7b59238e3e73134667760db8e4422c403656769971",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-088.jpg?generation=1779460938922895",
  },
  {
    output: "owner-nature-091-misty-lake.webp",
    sourceSha256:
      "829e8e89fe66466567f5a4ced0cbb863de5233d41cc8a3cb6fef37be29981588",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-091.jpg?generation=1779460942883937",
  },
  {
    output: "owner-travel-059-forest-stream.webp",
    sourceSha256:
      "69d0a993521693a40059925bec8ed12a59b4dd2e77304b862010b775f357aa61",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-059.jpg?generation=1779461085734006",
  },
  {
    output: "owner-travel-060-mountain-through-trees.webp",
    sourceSha256:
      "b5f7e566acdc7d69b3b111ce1d4e0a88d5b7e613e486fb1fa69217434261c828",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-060.jpg?generation=1779461084773511",
  },
  {
    output: "owner-travel-075-aquarium-fish.webp",
    sourceSha256:
      "c7adb91e2e54cac0a8b02e301a64fe68bbe1140054d1e4b96b3244ab5eb0378e",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-075.jpg?generation=1779461100084824",
  },
  {
    output: "owner-travel-104-blue-coast.webp",
    sourceSha256:
      "a05b1d1126d197a330e216c418371d79acd93469ee27bd8ec96311adfbfab79d",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-104.jpg?generation=1779461126808388",
  },
  {
    output: "owner-travel-107-distant-shore.webp",
    sourceSha256:
      "ea3ca130767e5a2487a73e4b45cc842d2502d68f62999533d5bc644c7966c5b6",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-107.jpg?generation=1779461129373775",
  },
  {
    output: "owner-travel-109-wind-turbines-dusk.webp",
    sourceSha256:
      "f9cbeca25e5f410afd3be701e1368c3c185b7523c87089907745124218b61e48",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-109.jpg?generation=1779461130368230",
  },
  {
    output: "owner-travel-115-rock-silhouette.webp",
    sourceSha256:
      "6718d1d480ded2a2381e5fb7692638b197a1d7fdbf98fec8c736118212122c94",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-115.jpg?generation=1779461134723450",
  },
  {
    output: "owner-travel-140-wildflowers.webp",
    sourceSha256:
      "0b06674ddd15a3930b5f75d3153b289c5da541987fb1c3ca63cca5e143ee909c",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-140.jpg?generation=1782745939871595",
  },
  {
    output: "owner-travel-143-grazing-sheep.webp",
    sourceSha256:
      "dd66efae915bf5b7345364952e97ab04a02577b776bf87cff6d03af9d96c0907",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-143.jpg?generation=1782745964572182",
  },
  {
    output: "owner-street-049-night-stage.webp",
    sourceSha256:
      "300dccdab32e6376977747c81f4869f30da18d0dce992a0a2fb29f8664f58366",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/street/street-049.jpg?generation=1779461065105529",
  },
  {
    output: "owner-street-051-ferry-window.webp",
    sourceSha256:
      "a49dd978bd4b567a3d6aae64c699b6435c6c65395be32584077828ec80a5ff61",
    downloadUrl:
      "https://storage.googleapis.com/shane-photos/photos/street/street-051.jpg?generation=1779461066507327",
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

  let output;
  let selectedQuality = 79;
  for (const quality of [79, 72, 66, 60, 54]) {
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
