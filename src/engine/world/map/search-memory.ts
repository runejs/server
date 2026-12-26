/** What a search writes its tiles' flags down in, for a square of so many tiles: to be handed to one after the other. */
export interface SearchMemory {
    onLevel: Int32Array;
    asCorner: Int32Array;
    read: Uint8Array;
}
export const searchMemory = (size: number): SearchMemory => ({
    onLevel: new Int32Array(size * size),
    asCorner: new Int32Array(size * size),
    read: new Uint8Array(size * size),
});
