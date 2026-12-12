/**
 * The world this process sees: the pack (cut at PILOT_AS_OF), the gold file and the name of the world.
 * Read once, at import, from PILOT_PACK, PILOT_GOLD and PILOT_AS_OF (time-slice.mjs). The horizon driver sets the
 * three for every checkpoint.
 */
import { loadPack, goldUrl, world } from './time-slice.mjs';

export const PACK = loadPack();
export const GOLD_URL = goldUrl();
export const WORLD = world(PACK);
