/**
 * Artificial sky brightness at a spot, from the World Atlas of Artificial Night Sky Brightness
 * (Falchi et al. 2016, GFZ Data Services, doi 10.5880/gfz.1.4.2016.001, CC BY-NC 4.0; Heavenward is free).
 *
 * The atlas data has been requested from its authors (10 Dec 2026) and is not in the app yet. Until it is,
 * DARKNESS_DATA_READY stays false, lookupArtificial returns null, and the screen shows nothing: a class is
 * never guessed. When the sampled grid ships, set the flag and fill in lookupArtificial.
 */
export const DARKNESS_DATA_READY = false;

export const DARKNESS_SOURCE = {
  name: "World Atlas of Artificial Night Sky Brightness",
  credit: "Falchi et al. (2016), GFZ Data Services",
  doi: "10.5880/gfz.1.4.2016.001",
  licence: "CC BY-NC 4.0",
} as const;

/** Artificial zenith radiance in mcd/m2 at the spot, or null when there is no data (never a guess). */
export type DarknessLookup = (lat: number, lon: number) => Promise<number | null>;

export const lookupArtificial: DarknessLookup = async () => {
  if (!DARKNESS_DATA_READY) return null;
  return null; // replaced when the sampled atlas grid is added
};
