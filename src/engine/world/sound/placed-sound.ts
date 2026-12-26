/**
 * What the 435 client's packet for a sound at a tile can hold (PlaySoundAtPositionMessageDecoder): how far it is heard has four bits of it,
 * and how late it begins one byte, in client cycles of 20 ms. OSRS's recordings have sounds heard 16, 20 and 30 tiles off: here 15 is the most.
 */
export const FARTHEST_HEARD = 15;
export const LATEST_BEGUN = 255;
