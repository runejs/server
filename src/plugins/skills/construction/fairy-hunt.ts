/**
 * What a magic stone feels like, by how far its fairy is, the farther way counting: warmer or colder than the last time, but for the two rings of tiles
 * round her (OSRS, rsprox 2743, 74 of 77 feelings). Nothing said for her own tile: there she is found.
 */
export const feelOf = (tiles: number, last: number): string => {
    if (tiles === 1) {
        return 'Very hot!';
    }
    if (tiles === 2) {
        return 'Hot!';
    }
    if (tiles === last) {
        return 'Cold.';
    }
    return tiles < last ? 'Warmer...' : 'Colder...';
};

type Tile = { x: number; y: number; level: number };

/** UNVERIFIED (MF-158): that a floor between them counts for as much as a house is wide. Nobody is recorded feeling the stone on another floor than hers. */
const A_FLOOR = 64;
export const tilesTo = (one: Tile, other: Tile): number =>
    Math.max(Math.abs(one.x - other.x), Math.abs(one.y - other.y)) + A_FLOOR * Math.abs(one.level - other.level);
