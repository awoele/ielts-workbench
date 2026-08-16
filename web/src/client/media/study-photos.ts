import mistyPeaks from "../assets/photography/unsplash-01-misty-peaks.webp";
import darkDunes from "../assets/photography/unsplash-02-dark-dunes.webp";
import blueMistLake from "../assets/photography/unsplash-03-blue-mist-lake.webp";
import faroeCoast from "../assets/photography/unsplash-04-faroe-coast.webp";
import stormIsland from "../assets/photography/unsplash-05-storm-island.webp";
import redMountains from "../assets/photography/unsplash-06-red-mountains.webp";
import mutedRockyCoast from "../assets/photography/unsplash-07-muted-rocky-coast.webp";
import silverCoast from "../assets/photography/unsplash-08-silver-coast.webp";
import autumnRoad from "../assets/photography/unsplash-09-autumn-road.webp";
import shadowBuilding from "../assets/photography/unsplash-10-shadow-building.webp";
import whiteStairwell from "../assets/photography/unsplash-11-white-stairwell.webp";
import concreteWindows from "../assets/photography/unsplash-12-concrete-windows.webp";
import sunlitLobby from "../assets/photography/unsplash-13-sunlit-lobby.webp";
import industrialRoom from "../assets/photography/unsplash-14-industrial-room.webp";
import brutalistRoom from "../assets/photography/unsplash-15-brutalist-room.webp";
import whiteInterior from "../assets/photography/unsplash-16-white-interior.webp";
import foggyNightStreet from "../assets/photography/unsplash-17-foggy-night-street.webp";
import windowLight from "../assets/photography/unsplash-18-window-light.webp";
import filmLightLeak from "../assets/photography/unsplash-19-film-light-leak.webp";
import lonelyTower from "../assets/photography/unsplash-20-lonely-tower.webp";
import horizontalLight from "../assets/photography/unsplash-21-horizontal-light.webp";
import mountainPlane from "../assets/photography/unsplash-22-mountain-plane.webp";
import fieldHouse from "../assets/photography/unsplash-23-field-house.webp";
import beachFence from "../assets/photography/unsplash-24-beach-fence.webp";
import type { MediaFrameProps } from "../components/MediaFrame";

export interface StudyPhoto
  extends Pick<MediaFrameProps, "src" | "alt" | "focalPoint"> {
  credit: string;
  sourceUrl: string;
  license: "Unsplash License";
}

function unsplashPhoto(
  src: string,
  photoId: string,
  photographer: string,
  alt: string,
  focalPoint = "50% 50%",
): StudyPhoto {
  return {
    src,
    alt,
    focalPoint,
    credit: `Photo by ${photographer} on Unsplash`,
    sourceUrl: `https://unsplash.com/photos/${photoId}`,
    license: "Unsplash License",
  };
}

const PHOTO_MISTY_PEAKS = unsplashPhoto(
  mistyPeaks,
  "t4tn3SLE1z4",
  "Jonas Degener",
  "Dark mountain spires emerging through pale mist",
  "50% 45%",
);
const PHOTO_DARK_DUNES = unsplashPhoto(
  darkDunes,
  "gY-EB9J1UPU",
  "NIR HIMI",
  "Layered black desert dunes beneath a hazy grey sky",
  "50% 56%",
);
const PHOTO_BLUE_MIST_LAKE = unsplashPhoto(
  blueMistLake,
  "hrHsSoY4lWY",
  "Rajesh Kavasseri",
  "A blue mountain lake disappearing into soft mist",
);
const PHOTO_FAROE_COAST = unsplashPhoto(
  faroeCoast,
  "q0G3l6uCfPw",
  "Evelin Magnus",
  "A rocky grey coast below a cloud-covered ochre mountain",
  "50% 46%",
);
const PHOTO_STORM_ISLAND = unsplashPhoto(
  stormIsland,
  "30ToFcp4c3o",
  "Jonas Degener",
  "A distant island across a dark sea under storm clouds",
  "50% 45%",
);
const PHOTO_RED_MOUNTAINS = unsplashPhoto(
  redMountains,
  "JgOeRuGD_Y4",
  "JOHN TOWNER",
  "Deep red evening light cutting across a mountain range",
  "50% 42%",
);
const PHOTO_MUTED_ROCKY_COAST = unsplashPhoto(
  mutedRockyCoast,
  "bJBugcbRXrE",
  "Ronan Furuta",
  "A muted rocky coastline beside a calm silver sea",
  "50% 48%",
);
const PHOTO_SILVER_COAST = unsplashPhoto(
  silverCoast,
  "2Qjj6Q72XcI",
  "Jackie Alexander",
  "Silver ocean light washing over a rocky Tasmanian coast",
  "52% 48%",
);
const PHOTO_AUTUMN_ROAD = unsplashPhoto(
  autumnRoad,
  "9BJJ3Azb52g",
  "Mikhail Mamaev",
  "A curved road winding through a dark amber autumn forest",
  "50% 58%",
);
const PHOTO_SHADOW_BUILDING = unsplashPhoto(
  shadowBuilding,
  "PbPOTwPjoLc",
  "Cai Fang",
  "A minimalist concrete building divided by strong black shadows",
  "48% 50%",
);
const PHOTO_WHITE_STAIRWELL = unsplashPhoto(
  whiteStairwell,
  "_sEPtlrWtQs",
  "Randy Laybourne",
  "A white stairwell patterned with long diagonal shadows",
  "52% 48%",
);
const PHOTO_CONCRETE_WINDOWS = unsplashPhoto(
  concreteWindows,
  "MIByvZAgdX8",
  "Jeffrey Glos",
  "Horizontal windows crossing a concrete facade in half-shadow",
  "50% 48%",
);
const PHOTO_SUNLIT_LOBBY = unsplashPhoto(
  sunlitLobby,
  "sKrn906e7rI",
  "Declan Sun",
  "Warm columns and plants inside a quiet glass lobby",
  "54% 50%",
);
const PHOTO_INDUSTRIAL_ROOM = unsplashPhoto(
  industrialRoom,
  "fic8jWu7XqA",
  "Kristian Gonzalez",
  "Window light entering an empty weathered industrial room",
  "56% 52%",
);
const PHOTO_BRUTALIST_ROOM = unsplashPhoto(
  brutalistRoom,
  "o4yUqya3HaI",
  "Julia Taubitz",
  "An empty monochrome room lit by fluorescent tubes and a wide window",
  "50% 46%",
);
const PHOTO_WHITE_INTERIOR = unsplashPhoto(
  whiteInterior,
  "0-ypHJxt1-w",
  "Declan Sun",
  "A bright modern interior with white columns and large windows",
  "50% 52%",
);
const PHOTO_FOGGY_NIGHT_STREET = unsplashPhoto(
  foggyNightStreet,
  "rVUz2LI8OkQ",
  "Urvish Oza",
  "A rain-softened city street glowing through blue night fog",
  "50% 52%",
);
const PHOTO_WINDOW_LIGHT = unsplashPhoto(
  windowLight,
  "L7sLEwuORcg",
  "F aint",
  "A single chair and narrow beam of sunlight in an empty room",
  "56% 50%",
);
const PHOTO_FILM_LIGHT_LEAK = unsplashPhoto(
  filmLightLeak,
  "n9UcAuxs-Xg",
  "Linus Belanger",
  "A dark red and amber film light leak fading into white",
  "48% 50%",
);
const PHOTO_LONELY_TOWER = unsplashPhoto(
  lonelyTower,
  "X3dwlVbWqZg",
  "Chris Weiher",
  "A solitary red tower against a pale green film sky",
  "54% 45%",
);
const PHOTO_HORIZONTAL_LIGHT = unsplashPhoto(
  horizontalLight,
  "Ro1LWK3yaA8",
  "Linus L",
  "Abstract blue-white horizontal light reflected on a dark surface",
);
const PHOTO_MOUNTAIN_PLANE = unsplashPhoto(
  mountainPlane,
  "x5SaLNPcfVY",
  "Foad Roshan",
  "A tiny aircraft crossing a pale sky above a snow-covered mountain",
  "50% 44%",
);
const PHOTO_FIELD_HOUSE = unsplashPhoto(
  fieldHouse,
  "vVM7ZRq5lI0",
  "Jade Stephens",
  "A distant house in a muted green field beneath pale mountains",
  "50% 54%",
);
const PHOTO_BEACH_FENCE = unsplashPhoto(
  beachFence,
  "PABUyNob9Pk",
  "Amador Ramos",
  "A simple wooden fence crossing quiet sand dunes under a blue sky",
  "50% 56%",
);

export const CARD_PHOTOS = [
  PHOTO_FOGGY_NIGHT_STREET,
  PHOTO_MISTY_PEAKS,
  PHOTO_HORIZONTAL_LIGHT,
  PHOTO_RED_MOUNTAINS,
  PHOTO_INDUSTRIAL_ROOM,
  PHOTO_WINDOW_LIGHT,
  PHOTO_FAROE_COAST,
  PHOTO_WHITE_INTERIOR,
  PHOTO_AUTUMN_ROAD,
  PHOTO_DARK_DUNES,
  PHOTO_BLUE_MIST_LAKE,
  PHOTO_STORM_ISLAND,
  PHOTO_MUTED_ROCKY_COAST,
  PHOTO_SILVER_COAST,
  PHOTO_SHADOW_BUILDING,
  PHOTO_WHITE_STAIRWELL,
  PHOTO_CONCRETE_WINDOWS,
  PHOTO_SUNLIT_LOBBY,
  PHOTO_BRUTALIST_ROOM,
  PHOTO_FILM_LIGHT_LEAK,
  PHOTO_LONELY_TOWER,
  PHOTO_MOUNTAIN_PLANE,
  PHOTO_FIELD_HOUSE,
  PHOTO_BEACH_FENCE,
] as const satisfies readonly StudyPhoto[];

export const STUDY_PHOTOS = {
  today: PHOTO_FOGGY_NIGHT_STREET,
  login: PHOTO_MISTY_PEAKS,
  listening: PHOTO_HORIZONTAL_LIGHT,
  reading: PHOTO_RED_MOUNTAINS,
  writing: PHOTO_INDUSTRIAL_ROOM,
  speaking: PHOTO_WINDOW_LIGHT,
  coast: PHOTO_FAROE_COAST,
  library: PHOTO_WHITE_INTERIOR,
  editorial: PHOTO_AUTUMN_ROAD,
  vocabulary: PHOTO_FILM_LIGHT_LEAK,
} satisfies Record<string, StudyPhoto>;

const PRACTICE_SET_PHOTOS: Readonly<Record<string, StudyPhoto>> = {
  "original-reading-pocket-wetlands-v1": PHOTO_BLUE_MIST_LAKE,
  "original-reading-adaptive-lighting-v1": PHOTO_HORIZONTAL_LIGHT,
  "original-reading-ancient-pigments-v1": PHOTO_RED_MOUNTAINS,
  "original-reading-coastal-drones-v1": PHOTO_FAROE_COAST,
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
