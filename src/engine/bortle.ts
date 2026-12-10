/**
 * Dark-sky class (Bortle scale) for a spot.
 *
 * The class table below is the published Bortle scale (J. Bortle, Sky & Telescope, 2001) with the sky
 * brightness and naked-eye limit columns as printed at handprint.com/ASTRO/bortle.html (the table
 * lightpollutionmap.info points to for its class), and the visibility notes paraphrased from
 * en.wikipedia.org/wiki/Bortle_scale. Nothing here is guessed: a class is only ever worked out from a
 * measured/modelled artificial sky brightness, and the caller says "estimated" with the data source.
 *
 * Conversion (lightpollutionmap.info FAQ 31, natural sky taken as 22.00 mag/arcsec2 = 0.171168465 mcd/m2):
 *   total = artificial + 0.171168465 (mcd/m2)
 *   SQM   = log10(total / 108000000) / -0.4      (total in mcd/m2 as the site writes it)
 */

export const NATURAL_MCD_M2 = 0.171168465;

export interface BortleClass {
  /** 1..9 */
  readonly n: number;
  readonly name: string;
  /** Sky brightness range in mag/arcsec2 as printed (dark end first). null where the source prints none. */
  readonly sqm: string | null;
  /** Naked-eye limiting magnitude as printed. */
  readonly nelm: string;
  /** What you can see, in plain words. */
  readonly sees: string;
}

export const BORTLE_CLASSES: readonly BortleClass[] = [
  { n: 1, name: "Excellent dark sky", sqm: "21.99 to 22.00", nelm: "7.5 or better", sees: "The zodiacal light shows colour, the Gegenschein and airglow are easy, and the Milky Way casts shadows." },
  { n: 2, name: "Typical truly dark sky", sqm: "21.89 to 21.99", nelm: "7.0 to 7.5", sees: "The zodiacal light looks yellowish, airglow is faint near the horizon, and the summer Milky Way is full of structure." },
  { n: 3, name: "Rural sky", sqm: "21.69 to 21.89", nelm: "6.5 to 7.0", sees: "The zodiacal light is striking in spring and autumn, the summer Milky Way is still complex, and a little light shows at the horizon." },
  { n: 4, name: "Rural to suburban transition", sqm: "20.49 to 21.69", nelm: "6.0 to 6.5", sees: "Light domes show in several directions. The Milky Way is impressive but loses its fine detail." },
  { n: 5, name: "Suburban sky", sqm: "19.50 to 20.49", nelm: "5.5 to 6.0", sees: "Only hints of the zodiacal light on the best nights. The Milky Way is washed out overhead and gone near the horizon." },
  { n: 6, name: "Bright suburban sky", sqm: "18.94 to 19.50", nelm: "5.0 to 5.5", sees: "No zodiacal light. The Milky Way shows only near the top of the sky. Clouds look bright." },
  { n: 7, name: "Suburban to urban transition", sqm: "18.38 to 18.94", nelm: "4.5 to 5.0", sees: "The Milky Way is nearly or totally invisible and the whole sky looks light grey." },
  { n: 8, name: "City sky", sqm: "below 18.38", nelm: "4.0 to 4.5", sees: "The sky glows grey or orange. Familiar constellations are weak, and only the brighter stars show." },
  { n: 9, name: "Inner-city sky", sqm: null, nelm: "4.0 or worse", sees: "Most constellations are lost. Only the Moon, planets, bright satellites and a few star clusters are easy." },
];

/** Total sky brightness (mag/arcsec2) from the atlas's artificial zenith radiance in mcd/m2. */
export function sqmFromArtificial(artificialMcdM2: number): number {
  if (!Number.isFinite(artificialMcdM2) || artificialMcdM2 < 0) throw new RangeError("artificial radiance must be >= 0");
  const total = artificialMcdM2 + NATURAL_MCD_M2;
  return Math.log10(total / 108000000) / -0.4;
}

/**
 * Bortle class from sky brightness. Classes 1 to 7 follow the printed ranges. Below 18.38 the table
 * prints no sky-brightness figure to tell class 8 from 9 (the sources separate them by naked-eye
 * limit only), so this returns 8 with `orWorse` set and the caller shows "8 or 9", never a guess.
 */
export function bortleFromSqm(sqm: number): { n: number; orWorse: boolean } {
  if (!Number.isFinite(sqm)) throw new RangeError("sqm must be a number");
  if (sqm >= 21.99) return { n: 1, orWorse: false };
  if (sqm >= 21.89) return { n: 2, orWorse: false };
  if (sqm >= 21.69) return { n: 3, orWorse: false };
  if (sqm >= 20.49) return { n: 4, orWorse: false };
  if (sqm >= 19.5) return { n: 5, orWorse: false };
  if (sqm >= 18.94) return { n: 6, orWorse: false };
  if (sqm >= 18.38) return { n: 7, orWorse: false };
  return { n: 8, orWorse: true };
}

export function bortleLabel(c: { n: number; orWorse: boolean }): string {
  return c.orWorse ? `${c.n} or 9` : String(c.n);
}
