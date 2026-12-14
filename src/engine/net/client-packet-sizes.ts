/**
 * The size of every message the 435 client (refactored-client-435) sends, by opcode, read from its encoders: a
 * fixed number of bytes, or -1 for a size byte first. With it the server can step over a message it has no handler
 * for instead of losing its place in the stream: every message takes a step of the ISAAC cipher, so a message
 * thrown away unread puts every later opcode out of step and the session decodes nothing but garbage.
 *
 * The server's own handlers (inbound-packets) give the sizes of what they read; this table covers the rest. Opcodes
 * sent through putPacket alone: 205 and 210 (a size byte follows), and the ten interface button options 9, 46, 53,
 * 84, 94, 111, 130, 157, 193 and 213 (an int and a short).
 */
/** A message with no size at all, only text ending in a zero byte: the client's console and move commands (246). */
export const ZERO_TERMINATED = -4;

/** How many bytes from `start` up to and including the first zero byte, or null while it has not arrived yet. */
export const zeroTerminatedLength = (bytes: Uint8Array, start: number, end: number): number | null => {
    for (let index = start; index < end; index++) {
        if (bytes[index] === 0) {
            return index - start + 1;
        }
    }
    return null;
};

export const CLIENT_PACKET_SIZES: ReadonlyMap<number, number> = new Map([
    [0, 2],
    [9, 6],
    [21, 12],
    [24, 14],
    [26, 8],
    [27, 6],
    [29, 8],
    [30, 6],
    [32, 3],
    [38, 8],
    [40, 16],
    [44, 1],
    [46, 6],
    [53, 6],
    [57, 2],
    [62, 6],
    [63, 2],
    [64, 4],
    [65, 6],
    [68, 2],
    [75, -1],
    [83, 9],
    [84, 6],
    [85, 6],
    [86, 8],
    [94, 6],
    [96, 2],
    [98, 8],
    [102, 8],
    [110, 10],
    [111, 6],
    [116, 2],
    [124, 8],
    [130, 6],
    [132, 6],
    [147, 8],
    [148, 2],
    [151, 2],
    [153, 2],
    [157, 6],
    [163, 8],
    [164, 6],
    [168, 10],
    [172, 14],
    [176, 0],
    [183, 6],
    [187, 2],
    [190, 6],
    [193, 6],
    [200, 4],
    [202, 10],
    [205, -1],
    [207, -1],
    [208, 10],
    [210, -1],
    [211, 2],
    [213, 6],
    [220, 2],
    [221, 6],
    [225, 10],
    [228, 8],
    [229, 6],
    [231, 13],
    [238, 4],
    [240, 8],
    [246, ZERO_TERMINATED],
    [244, 6],
    [247, 2],
    [248, -1],
    [253, 6],
]);
