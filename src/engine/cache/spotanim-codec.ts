/*
 * Spot anims (config group 13): the graphics the game plays at a tile, on an actor or in flight (docs/MODS.md#cache).
 * A spot anim is a model, the sequence that animates it, its size, rotation and light, and its recolours. The 435
 * stores recolours as opcodes 40 to 49 (each a colour to find) and 50 to 59 (its replacement); OSRS 26 as opcode 40
 * with a count and pairs, which the import translates (osrs26.ts).
 */

export interface SpotAnimDefinition {
    gameId: number;
    model?: number;
    sequence?: number;
    resizeX?: number;
    resizeY?: number;
    rotation?: number;
    ambient?: number;
    contrast?: number;
    /** [colour the model has, colour drawn], at most ten. */
    recolours?: [number, number][];
}

const MAX_RECOLOURS = 10;

export const encodeSpotAnimFile = (spot: SpotAnimDefinition): Buffer => {
    const bytes: number[] = [];
    const short = (opcode: number, value: number | undefined) => {
        if (value !== undefined) bytes.push(opcode, (value >> 8) & 0xff, value & 0xff);
    };
    const byte = (opcode: number, value: number | undefined) => {
        if (value !== undefined) bytes.push(opcode, value & 0xff);
    };
    short(1, spot.model);
    short(2, spot.sequence);
    short(4, spot.resizeX);
    short(5, spot.resizeY);
    short(6, spot.rotation);
    byte(7, spot.ambient);
    byte(8, spot.contrast);
    const recolours = spot.recolours ?? [];
    if (recolours.length > MAX_RECOLOURS) {
        throw new Error(`Spot anim ${spot.gameId} has ${recolours.length} recolours; the 435 holds ${MAX_RECOLOURS}.`);
    }
    // Pair by pair, as the 435 writes them: the colour to find, then its replacement
    recolours.forEach(([find, replace], i) => {
        short(40 + i, find);
        short(50 + i, replace);
    });
    bytes.push(0);
    return Buffer.from(bytes);
};

export const decodeSpotAnimFile = (gameId: number, file: Buffer): SpotAnimDefinition => {
    const spot: SpotAnimDefinition = { gameId };
    const finds: number[] = [];
    const replaces: number[] = [];
    let at = 0;
    const short = () => {
        at += 2;
        return file.readUInt16BE(at - 2);
    };
    for (;;) {
        if (at >= file.length) {
            throw new Error(`Spot anim ${gameId} ends without its closing opcode.`);
        }
        const opcode = file[at++];
        if (opcode === 0) break;
        if (opcode === 1) spot.model = short();
        else if (opcode === 2) spot.sequence = short();
        else if (opcode === 4) spot.resizeX = short();
        else if (opcode === 5) spot.resizeY = short();
        else if (opcode === 6) spot.rotation = short();
        else if (opcode === 7) spot.ambient = file[at++];
        else if (opcode === 8) spot.contrast = file[at++];
        else if (opcode >= 40 && opcode < 50) finds[opcode - 40] = short();
        else if (opcode >= 50 && opcode < 60) replaces[opcode - 50] = short();
        else throw new Error(`Spot anim ${gameId} has opcode ${opcode}, which the 435 does not have.`);
    }
    if (finds.length) {
        spot.recolours = finds.map((find, i) => [find, replaces[i] ?? 0]);
    }
    return spot;
};

/** The spot anim with its model and sequence renumbered (a mod's, where they clashed). */
export const rewriteSpotAnim = (file: Buffer, gameId: number, model: (id: number) => number, sequence: (id: number) => number): Buffer => {
    const spot = decodeSpotAnimFile(gameId, file);
    return encodeSpotAnimFile({
        ...spot,
        ...(spot.model !== undefined ? { model: model(spot.model) } : {}),
        ...(spot.sequence !== undefined ? { sequence: sequence(spot.sequence) } : {}),
    });
};
