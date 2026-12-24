/** What a style of house has in place of what the game's map marks its rooms with: the 435 cache's objects, and where its rooms are in the map. */
export interface Style {
    /** The level of the map the style's rooms are on, in the square of the first of them. */
    level: number;
    wall: number;
    window: number;
    /** The leaves of its double doors, by the half of the doorway each hangs in. */
    doors: Record<number, number>;
}

/** A window yet without a style. */
export const WINDOW_SPACE = 13830;

export const styles: Record<string, Style> = {
    // Which leaf hangs where: the half of the doorway is drawn as the leaf is, mirrored or not
    basic_wood: { level: 0, wall: 13098, window: 13099, doors: { 15313: 13100, 15314: 13101 } },
};
