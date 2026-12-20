import type { SequenceDefinition } from '@engine/cache/sequence-codec';

/*
 * The reference rewriters (docs/MODS.md#cache): when the registry gives something a mod brings a number other than its
 * source's, every reference to it inside the mod's raw files is rewritten, and nothing else is touched. A number the
 * map leaves alone (`map(n) === n`) comes out byte for byte.
 */

/** A frame file names its framemap in its first two bytes (big-endian), as the client reads it. */
export const frameFramemap = (file: Buffer): number => file.readUInt16BE(0);

/** The frame file with its framemap renumbered. */
export const rewriteFrameFramemap = (file: Buffer, map: (framemap: number) => number): Buffer => {
    const out = Buffer.from(file);
    out.writeUInt16BE(map(frameFramemap(file)), 0);
    return out;
};

/** A frame id is its group times 65536 plus its file. */
const regroup = (frame: number, map: (group: number) => number): number => map(Math.floor(frame / 65536)) * 65536 + (frame % 65536);

/** The sequence with the frame groups its frames name renumbered (its own frames and its second layer's). */
export const rewriteSequenceFrames = (sequence: SequenceDefinition, map: (group: number) => number): SequenceDefinition => ({
    ...sequence,
    ...(sequence.frames ? { frames: sequence.frames.map(({ length, frame }) => ({ length, frame: regroup(frame, map) })) } : {}),
    ...(sequence.secondaryFrames ? { secondaryFrames: sequence.secondaryFrames.map(frame => regroup(frame, map)) } : {}),
});

/**
 * The sequence with the sounds its frame sounds name renumbered: a frame sound is a sound's id times 256 plus its loops
 * and radius (the low byte, kept); 0 is a frame without a sound.
 */
export const rewriteSequenceSounds = (sequence: SequenceDefinition, map: (sound: number) => number): SequenceDefinition =>
    sequence.frameSounds
        ? { ...sequence, frameSounds: sequence.frameSounds.map(sound => (sound === 0 ? 0 : (map(sound >>> 8) << 8) | (sound & 0xff))) }
        : sequence;
