/**
 * The floors a map square's m-file uses (its tiles' underlays and overlays), as the client reads the file: per
 * level, per x, per y, opcodes until 0, or 1 and a height; 2 to 49 carry an overlay byte; 50 to 81 are settings; 82
 * and up are an underlay. Both are stored as the floor's id plus one, 0 for none.
 */
export const floorIds = (map: Buffer): { underlays: number[]; overlays: number[] } => {
    const underlays = new Set<number>();
    const overlays = new Set<number>();
    let at = 0;
    for (let tile = 0; tile < 4 * 64 * 64; tile++) {
        for (;;) {
            if (at >= map.length) {
                throw new Error(`a map square's m-file ends at tile ${tile} of ${4 * 64 * 64}`);
            }
            const opcode = map[at++];
            if (opcode === 0) {
                break;
            }
            if (opcode === 1) {
                at++;
                break;
            }
            if (opcode <= 49) {
                const overlay = map[at++];
                if (overlay > 0) overlays.add(overlay);
            } else if (opcode > 81) {
                underlays.add(opcode - 81);
            }
        }
    }
    const sorted = (ids: Set<number>) => [...ids].sort((a, b) => a - b);
    return { underlays: sorted(underlays), overlays: sorted(overlays) };
};
