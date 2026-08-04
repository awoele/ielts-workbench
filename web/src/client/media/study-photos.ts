import editorialNightCity from "../assets/photography/editorial-night-city.webp";
import libraryArchitecture from "../assets/photography/library-architecture.webp";
import loginRoad from "../assets/photography/login-road.webp";
import readingCoast from "../assets/photography/reading-coast.webp";
import skillListening from "../assets/photography/skill-listening.webp";
import skillReading from "../assets/photography/skill-reading.webp";
import skillSpeaking from "../assets/photography/skill-speaking.webp";
import skillWriting from "../assets/photography/skill-writing.webp";
import todayFocus from "../assets/photography/today-focus.webp";
import vocabularyNotebook from "../assets/photography/vocabulary-notebook.webp";
import type { MediaFrameProps } from "../components/MediaFrame";

export type StudyPhoto = Pick<
  MediaFrameProps,
  "src" | "alt" | "focalPoint"
>;

export const STUDY_PHOTOS = {
  today: {
    src: todayFocus,
    alt: "",
    focalPoint: "50% 52%",
  },
  login: {
    src: loginRoad,
    alt: "",
    focalPoint: "64% 54%",
  },
  listening: {
    src: skillListening,
    alt: "",
    focalPoint: "50% 46%",
  },
  reading: {
    src: skillReading,
    alt: "",
    focalPoint: "50% 50%",
  },
  writing: {
    src: skillWriting,
    alt: "",
    focalPoint: "65% 36%",
  },
  speaking: {
    src: skillSpeaking,
    alt: "",
    focalPoint: "54% 48%",
  },
  coast: {
    src: readingCoast,
    alt: "",
    focalPoint: "58% 52%",
  },
  library: {
    src: libraryArchitecture,
    alt: "",
    focalPoint: "50% 44%",
  },
  editorial: {
    src: editorialNightCity,
    alt: "",
    focalPoint: "52% 50%",
  },
  vocabulary: {
    src: vocabularyNotebook,
    alt: "",
    focalPoint: "60% 48%",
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

function seededPhoto(
  seed: string,
  photos: readonly StudyPhoto[],
): StudyPhoto {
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

export function photoForPracticeSkills(
  skills: readonly string[],
): StudyPhoto {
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
