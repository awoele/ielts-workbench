import nature014MountainReflection from "../assets/photography/owner-nature-014-mountain-reflection.webp";
import nature020BlueLake from "../assets/photography/owner-nature-020-blue-lake.webp";
import night003StairLight from "../assets/photography/owner-night-003-stair-light.webp";
import portrait074ForestWalk from "../assets/photography/owner-portrait-074-forest-walk.webp";
import portrait155DoubleExposure from "../assets/photography/owner-portrait-155-double-exposure.webp";
import portrait156TreeShadow from "../assets/photography/owner-portrait-156-tree-shadow.webp";
import travel067SeasideWindow from "../assets/photography/owner-travel-067-seaside-window.webp";
import travel083WindowProfile from "../assets/photography/owner-travel-083-window-profile.webp";
import travel110Sunset from "../assets/photography/owner-travel-110-sunset.webp";
import travel117Waterfront from "../assets/photography/owner-travel-117-waterfront.webp";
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

const PRACTICE_SET_PHOTOS: Readonly<Record<string, StudyPhoto>> = {
  "original-reading-pocket-wetlands-v1": STUDY_PHOTOS.library,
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

const READING_PHOTOS = [
  STUDY_PHOTOS.reading,
  STUDY_PHOTOS.library,
  STUDY_PHOTOS.editorial,
  STUDY_PHOTOS.today,
  STUDY_PHOTOS.coast,
] as const;

function seededPhoto(seed: string, photos: readonly StudyPhoto[]): StudyPhoto {
  const index = [...seed].reduce(
    (sum, character) => sum + character.codePointAt(0)!,
    0,
  );
  return photos[index % photos.length]!;
}

export function photoForPracticeSet(
  setId: string,
  skill = "reading",
): StudyPhoto {
  const normalizedId = setId.replace(/^direct:/u, "");
  return (
    PRACTICE_SET_PHOTOS[normalizedId] ??
    (skill === "reading"
      ? seededPhoto(normalizedId, READING_PHOTOS)
      : undefined) ??
    SKILL_PHOTOS[skill] ??
    STUDY_PHOTOS.library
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
    (skills.includes("reading")
      ? seededPhoto(normalizedId, READING_PHOTOS)
      : photoForPracticeSkills(skills))
  );
}

export function photoForEditorialCard(seed: string): StudyPhoto {
  const photos = [
    STUDY_PHOTOS.editorial,
    STUDY_PHOTOS.library,
    STUDY_PHOTOS.today,
  ] as const;
  return seededPhoto(seed, photos);
}
