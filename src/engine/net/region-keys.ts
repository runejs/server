/**
 * The map squares whose keys go with a map region packet, in the order the client reads them: every square the 13 by 13
 * chunks around the player touch, but for those the 435 client leaves out near Tutorial Island and its caves
 * (LoadStandardRegionMessageHandler), whose keys it does not expect. One key too many there and every key after it goes
 * to the wrong square, so none of the island's scenery loads.
 *
 * `chunkX` and `chunkY` are the packet's own: the chunk the region is centred on.
 */
export const keyedMapSquares = (chunkX: number, chunkY: number): [number, number][] => {
    const square = (chunk: number): number => Math.floor(chunk / 8);
    const atTutorialIsland =
        ((square(chunkX) === 48 || square(chunkX) === 49) && square(chunkY) === 48) || (square(chunkX) === 48 && square(chunkY) === 148);
    const leftOut = (x: number, y: number): boolean =>
        atTutorialIsland && (y === 49 || y === 149 || y === 147 || x === 50 || (x === 49 && y === 47));

    const squares: [number, number][] = [];
    for (let x = square(chunkX - 6); x <= square(chunkX + 6); x++) {
        for (let y = square(chunkY - 6); y <= square(chunkY + 6); y++) {
            if (!leftOut(x, y)) {
                squares.push([x, y]);
            }
        }
    }
    return squares;
};
