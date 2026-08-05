import nature014MountainReflection from "../assets/photography/owner-nature-014-mountain-reflection.webp";
import nature010CarWindowMountains from "../assets/photography/owner-nature-010-car-window-mountains.webp";
import nature011MirrorMountains from "../assets/photography/owner-nature-011-mirror-mountains.webp";
import nature012PinkMountainPlain from "../assets/photography/owner-nature-012-pink-mountain-plain.webp";
import nature016PaleWinterShore from "../assets/photography/owner-nature-016-pale-winter-shore.webp";
import nature020BlueLake from "../assets/photography/owner-nature-020-blue-lake.webp";
import nature045MountainShadow from "../assets/photography/owner-nature-045-mountain-shadow.webp";
import nature046CloudedPeaks from "../assets/photography/owner-nature-046-clouded-peaks.webp";
import nature055GardenChurch from "../assets/photography/owner-nature-055-garden-church.webp";
import nature057RainyGreenFields from "../assets/photography/owner-nature-057-rainy-green-fields.webp";
import nature069WarmCloudedPeaks from "../assets/photography/owner-nature-069-warm-clouded-peaks.webp";
import nature087ForestBacklight from "../assets/photography/owner-nature-087-forest-backlight.webp";
import nature088LakeIsland from "../assets/photography/owner-nature-088-lake-island.webp";
import nature091MistyLake from "../assets/photography/owner-nature-091-misty-lake.webp";
import night003StairLight from "../assets/photography/owner-night-003-stair-light.webp";
import portrait074ForestWalk from "../assets/photography/owner-portrait-074-forest-walk.webp";
import portrait155DoubleExposure from "../assets/photography/owner-portrait-155-double-exposure.webp";
import portrait156TreeShadow from "../assets/photography/owner-portrait-156-tree-shadow.webp";
import street049NightStage from "../assets/photography/owner-street-049-night-stage.webp";
import street051FerryWindow from "../assets/photography/owner-street-051-ferry-window.webp";
import travel059ForestStream from "../assets/photography/owner-travel-059-forest-stream.webp";
import travel060MountainThroughTrees from "../assets/photography/owner-travel-060-mountain-through-trees.webp";
import travel067SeasideWindow from "../assets/photography/owner-travel-067-seaside-window.webp";
import travel075AquariumFish from "../assets/photography/owner-travel-075-aquarium-fish.webp";
import travel083WindowProfile from "../assets/photography/owner-travel-083-window-profile.webp";
import travel104BlueCoast from "../assets/photography/owner-travel-104-blue-coast.webp";
import travel107DistantShore from "../assets/photography/owner-travel-107-distant-shore.webp";
import travel109WindTurbinesDusk from "../assets/photography/owner-travel-109-wind-turbines-dusk.webp";
import travel110Sunset from "../assets/photography/owner-travel-110-sunset.webp";
import travel115RockSilhouette from "../assets/photography/owner-travel-115-rock-silhouette.webp";
import travel117Waterfront from "../assets/photography/owner-travel-117-waterfront.webp";
import travel140Wildflowers from "../assets/photography/owner-travel-140-wildflowers.webp";
import travel143GrazingSheep from "../assets/photography/owner-travel-143-grazing-sheep.webp";
import type { MediaFrameProps } from "../components/MediaFrame";

export interface StudyPhoto
  extends Pick<MediaFrameProps, "src" | "alt" | "focalPoint"> {
  credit: string;
  sourceUrl: string;
  license: "User-owned; authorized for IELTS Workbench on 2026-08-05";
}

const OWNER_CREDIT = "awoelexuan.com — user-owned photography";
const OWNER_AUTHORIZATION =
  "User-owned; authorized for IELTS Workbench on 2026-08-05";

function ownerPhoto(
  src: string,
  sourcePath: string,
  alt: string,
  focalPoint = "50% 50%",
): StudyPhoto {
  return {
    src,
    alt,
    focalPoint,
    credit: OWNER_CREDIT,
    sourceUrl: `https://storage.googleapis.com/shane-photos/photos/${sourcePath}`,
    license: OWNER_AUTHORIZATION,
  };
}

export const STUDY_PHOTOS = {
  today: {
    src: travel110Sunset,
    alt: "A person flying a drone beside wind turbines under an orange seaside sunset",
    focalPoint: "44% 48%",
    credit: OWNER_CREDIT,
    sourceUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-110.jpg",
    license: OWNER_AUTHORIZATION,
  },
  login: {
    src: nature020BlueLake,
    alt: "A pale blue lake mirroring a distant snow-covered mountain range",
    focalPoint: "50% 54%",
    credit: OWNER_CREDIT,
    sourceUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-020.jpg",
    license: OWNER_AUTHORIZATION,
  },
  listening: {
    src: travel083WindowProfile,
    alt: "A passenger profile silhouetted against snowy mountains through a car window",
    focalPoint: "54% 50%",
    credit: OWNER_CREDIT,
    sourceUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-083.jpg",
    license: OWNER_AUTHORIZATION,
  },
  reading: {
    src: travel067SeasideWindow,
    alt: "A woman in an orange cap framed by an open car window beside the sea",
    focalPoint: "56% 54%",
    credit: OWNER_CREDIT,
    sourceUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-067.jpg",
    license: OWNER_AUTHORIZATION,
  },
  writing: {
    src: portrait155DoubleExposure,
    alt: "A woman's face double-exposed with bare branches and a building",
    focalPoint: "58% 48%",
    credit: OWNER_CREDIT,
    sourceUrl:
      "https://storage.googleapis.com/shane-photos/photos/portrait/portrait-155.jpg",
    license: OWNER_AUTHORIZATION,
  },
  speaking: {
    src: portrait074ForestWalk,
    alt: "Two women walking hand in hand along a railway through dense green foliage",
    focalPoint: "50% 50%",
    credit: OWNER_CREDIT,
    sourceUrl:
      "https://storage.googleapis.com/shane-photos/photos/portrait/portrait-074.jpg",
    license: OWNER_AUTHORIZATION,
  },
  coast: {
    src: nature014MountainReflection,
    alt: "Snow-covered mountains glowing pink above their reflection in a calm lake",
    focalPoint: "50% 52%",
    credit: OWNER_CREDIT,
    sourceUrl:
      "https://storage.googleapis.com/shane-photos/photos/nature/nature-014.jpg",
    license: OWNER_AUTHORIZATION,
  },
  library: {
    src: night003StairLight,
    alt: "Blue and violet lights tracing a metal staircase at night",
    focalPoint: "52% 50%",
    credit: OWNER_CREDIT,
    sourceUrl:
      "https://storage.googleapis.com/shane-photos/photos/night/night-003.jpg",
    license: OWNER_AUTHORIZATION,
  },
  editorial: {
    src: travel117Waterfront,
    alt: "People seated beneath white umbrellas looking toward figures by the water",
    focalPoint: "50% 55%",
    credit: OWNER_CREDIT,
    sourceUrl:
      "https://storage.googleapis.com/shane-photos/photos/travel/travel-117.jpg",
    license: OWNER_AUTHORIZATION,
  },
  vocabulary: {
    src: portrait156TreeShadow,
    alt: "A portrait layered with tree shadows in a pale double exposure",
    focalPoint: "52% 44%",
    credit: OWNER_CREDIT,
    sourceUrl:
      "https://storage.googleapis.com/shane-photos/photos/portrait/portrait-156.jpg",
    license: OWNER_AUTHORIZATION,
  },
} satisfies Record<string, StudyPhoto>;

const CURATED_CARD_PHOTOS = [
  ownerPhoto(
    nature010CarWindowMountains,
    "nature/nature-010.jpg",
    "Snow-covered mountains framed by a car window",
  ),
  ownerPhoto(
    nature011MirrorMountains,
    "nature/nature-011.jpg",
    "Pink winter mountains reflected in a car mirror",
  ),
  ownerPhoto(
    nature012PinkMountainPlain,
    "nature/nature-012.jpg",
    "A pink mountain range rising above a wide winter plain",
  ),
  ownerPhoto(
    nature016PaleWinterShore,
    "nature/nature-016.jpg",
    "A pale winter shoreline fading into blue haze",
  ),
  ownerPhoto(
    nature045MountainShadow,
    "nature/nature-045.jpg",
    "A mountain ridge emerging from deep blue shadow",
  ),
  ownerPhoto(
    nature046CloudedPeaks,
    "nature/nature-046.jpg",
    "Clouds moving across snow-covered mountain peaks",
  ),
  ownerPhoto(
    nature055GardenChurch,
    "nature/nature-055.jpg",
    "A small white church beyond a curved garden path",
    "55% 50%",
  ),
  ownerPhoto(
    nature057RainyGreenFields,
    "nature/nature-057.jpg",
    "Green fields and a distant hill seen through a rain-dark window",
  ),
  ownerPhoto(
    nature069WarmCloudedPeaks,
    "nature/nature-069.jpg",
    "Warm clouds gathering around a snow-covered mountain ridge",
  ),
  ownerPhoto(
    nature087ForestBacklight,
    "nature/nature-087.jpg",
    "Sunlight filtering through a quiet forest",
  ),
  ownerPhoto(
    nature088LakeIsland,
    "nature/nature-088.jpg",
    "A small wooded island resting in a blue lake",
  ),
  ownerPhoto(
    nature091MistyLake,
    "nature/nature-091.jpg",
    "A misty lake and distant islands in muted blue",
  ),
  ownerPhoto(
    travel059ForestStream,
    "travel/travel-059.jpg",
    "A bright forest stream running over mossy stones",
  ),
  ownerPhoto(
    travel060MountainThroughTrees,
    "travel/travel-060.jpg",
    "A snow-covered mountain framed by tall tree trunks",
  ),
  ownerPhoto(
    travel075AquariumFish,
    "travel/travel-075.jpg",
    "A red-finned fish moving through a dark aquarium",
  ),
  ownerPhoto(
    travel104BlueCoast,
    "travel/travel-104.jpg",
    "A sunlit headland above a deep blue coast",
  ),
  ownerPhoto(
    travel107DistantShore,
    "travel/travel-107.jpg",
    "A distant shoreline beneath a pale evening sky",
  ),
  ownerPhoto(
    travel109WindTurbinesDusk,
    "travel/travel-109.jpg",
    "Offshore wind turbines in a soft pink dusk",
  ),
  ownerPhoto(
    travel115RockSilhouette,
    "travel/travel-115.jpg",
    "A figure silhouetted on rocks against a pastel sky",
  ),
  ownerPhoto(
    travel140Wildflowers,
    "travel/travel-140.jpg",
    "Orange wildflowers glowing against a green background",
  ),
  ownerPhoto(
    travel143GrazingSheep,
    "travel/travel-143.jpg",
    "Sheep grazing in a sunlit woodland clearing",
  ),
  ownerPhoto(
    street049NightStage,
    "street/street-049.jpg",
    "A night performance glowing above a gathered crowd",
  ),
  ownerPhoto(
    street051FerryWindow,
    "street/street-051.jpg",
    "A white ferry seen through a softly tinted window",
  ),
] as const;

export const CARD_PHOTOS = [
  STUDY_PHOTOS.today,
  STUDY_PHOTOS.login,
  STUDY_PHOTOS.listening,
  STUDY_PHOTOS.reading,
  STUDY_PHOTOS.writing,
  STUDY_PHOTOS.speaking,
  STUDY_PHOTOS.coast,
  STUDY_PHOTOS.editorial,
  STUDY_PHOTOS.vocabulary,
  ...CURATED_CARD_PHOTOS,
] as const satisfies readonly StudyPhoto[];

const PRACTICE_SET_PHOTOS: Readonly<Record<string, StudyPhoto>> = {
  "original-reading-pocket-wetlands-v1": STUDY_PHOTOS.login,
  "original-reading-adaptive-lighting-v1": STUDY_PHOTOS.today,
  "original-reading-ancient-pigments-v1": STUDY_PHOTOS.editorial,
  "original-reading-coastal-drones-v1": STUDY_PHOTOS.coast,
};

const SKILL_PHOTOS: Readonly<Record<string, StudyPhoto>> = {
  listening: STUDY_PHOTOS.listening,
  reading: STUDY_PHOTOS.reading,
  writing: STUDY_PHOTOS.writing,
  speaking: STUDY_PHOTOS.speaking,
};

function seededPhoto(seed: string, photos: readonly StudyPhoto[]): StudyPhoto {
  let hash = 2_166_136_261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return photos[(hash >>> 0) % photos.length]!;
}

export function photoForCardIndex(index: number, offset = 0): StudyPhoto {
  const normalizedIndex =
    ((index + offset) % CARD_PHOTOS.length + CARD_PHOTOS.length) %
    CARD_PHOTOS.length;
  return CARD_PHOTOS[normalizedIndex]!;
}

export function photoForPracticeSet(
  setId: string,
  skill = "reading",
): StudyPhoto {
  const normalizedId = setId.replace(/^direct:/u, "");
  return (
    PRACTICE_SET_PHOTOS[normalizedId] ??
    seededPhoto(`${skill}:${normalizedId}`, CARD_PHOTOS)
  );
}

export function photoForPracticeSkills(skills: readonly string[]): StudyPhoto {
  for (const skill of skills) {
    const photo = SKILL_PHOTOS[skill];
    if (photo) return photo;
  }
  return STUDY_PHOTOS.library;
}

export function photoForPracticeItem(
  contentId: string,
  skills: readonly string[],
): StudyPhoto {
  const normalizedId = contentId.replace(/^direct:/u, "");
  return (
    PRACTICE_SET_PHOTOS[normalizedId] ??
    seededPhoto(`${skills.join("+")}:${normalizedId}`, CARD_PHOTOS)
  );
}

export function photoForEditorialCard(seed: string): StudyPhoto {
  return seededPhoto(`editorial:${seed}`, CARD_PHOTOS);
}
