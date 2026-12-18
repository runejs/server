import { ByteBuffer } from '@runejs/common';

/*
 * The sequence (animation) definition codec (docs/MODS.md#sequences-and-the-client). Two formats share it:
 * - the 435 one, config group 12's, which every 435 client reads: opcode 1's frame count is a byte, and there is no
 *   opcode 13;
 * - the newer one, group 64's, which a client reads once its release carries the change: opcode 1's frame count is a
 *   short, and opcode 13 holds frame sounds. OSRS build 26's sequences are in it, and the server re-encodes the 435's
 *   in it, so a mod's sequences go in as their source has them.
 * Every other opcode is the same in both.
 */

export type SequenceFormat = '435' | 'newer';

/** A field is set only when the file carries its opcode; the client's defaults apply otherwise. */
export class SequenceDefinition {
    gameId: number;
    /** Opcode 1: each frame's length in client ticks, and its frame id (group << 16 | file). */
    frames?: { length: number; frame: number }[];
    /** Opcode 2: the frame it loops back to. */
    frameStep?: number;
    /** Opcode 3: the skeleton labels it moves on top of what else plays. */
    interleave?: number[];
    /** Opcode 4. */
    stretches?: boolean;
    forcedPriority?: number;
    /** Opcodes 6 and 7: the off-hand and main-hand models it shows (the item's own when unset). */
    offHandModel?: number;
    mainHandModel?: number;
    maxLoops?: number;
    precedenceAnimating?: number;
    priority?: number;
    replyMode?: number;
    /** Opcode 12: frames of a second layer, as frame ids. */
    secondaryFrames?: number[];
    /** Opcode 13 (the newer format only): each frame sound as read, a 24-bit number. */
    frameSounds?: number[];
}

export const encodeSequenceFile = (sequence: SequenceDefinition, format: SequenceFormat): Buffer => {
    const buffer = new ByteBuffer(5000);
    const byte = (value: number) => buffer.put(value & 0xff, 'BYTE');
    const short = (value: number) => buffer.put(value & 0xffff, 'SHORT');
    const byteField = (opcode: number, value: number | undefined) => {
        if (value !== undefined) {
            byte(opcode);
            byte(value);
        }
    };
    const shortField = (opcode: number, value: number | undefined) => {
        if (value !== undefined) {
            byte(opcode);
            short(value);
        }
    };
    if (sequence.frames) {
        const count = sequence.frames.length;
        if (format === '435' && count > 0xff) {
            throw new Error(`Sequence ${sequence.gameId} has ${count} frames; the 435 format holds at most 255.`);
        }
        byte(1);
        format === '435' ? byte(count) : short(count);
        sequence.frames.forEach(({ length }) => short(length));
        sequence.frames.forEach(({ frame }) => short(frame & 0xffff));
        sequence.frames.forEach(({ frame }) => short(frame >>> 16));
    }
    shortField(2, sequence.frameStep);
    if (sequence.interleave) {
        byte(3);
        byte(sequence.interleave.length);
        sequence.interleave.forEach(byte);
    }
    if (sequence.stretches) {
        byte(4);
    }
    byteField(5, sequence.forcedPriority);
    shortField(6, sequence.offHandModel);
    shortField(7, sequence.mainHandModel);
    byteField(8, sequence.maxLoops);
    byteField(9, sequence.precedenceAnimating);
    byteField(10, sequence.priority);
    byteField(11, sequence.replyMode);
    if (sequence.secondaryFrames) {
        byte(12);
        byte(sequence.secondaryFrames.length);
        sequence.secondaryFrames.forEach(frame => short(frame & 0xffff));
        sequence.secondaryFrames.forEach(frame => short(frame >>> 16));
    }
    if (sequence.frameSounds) {
        if (format === '435') {
            throw new Error(`Sequence ${sequence.gameId} has frame sounds, which the 435 format cannot hold.`);
        }
        byte(13);
        byte(sequence.frameSounds.length);
        for (const sound of sequence.frameSounds) {
            byte(sound >>> 16);
            byte(sound >>> 8);
            byte(sound);
        }
    }
    byte(0);
    return Buffer.from(buffer.flipWriter());
};

export const decodeSequenceFile = (gameId: number, file: Buffer, format: SequenceFormat): SequenceDefinition => {
    const sequence = new SequenceDefinition();
    sequence.gameId = gameId;
    const buffer = ByteBuffer.fromNodeBuffer(Buffer.from(file));
    const byte = () => buffer.get('BYTE', 'UNSIGNED');
    const short = () => buffer.get('SHORT', 'UNSIGNED');
    const frameIds = (count: number): number[] => {
        const low = Array.from({ length: count }, short);
        // Times 65536, not << 16: a group at or above 32768 would come out negative from a shift
        return low.map(file => short() * 65536 + file);
    };
    while (buffer.readable > 0) {
        const opcode = byte();
        if (opcode === 0) {
            break;
        }
        if (opcode === 1) {
            const count = format === '435' ? byte() : short();
            const lengths = Array.from({ length: count }, short);
            sequence.frames = frameIds(count).map((frame, i) => ({ length: lengths[i], frame }));
        } else if (opcode === 2) {
            sequence.frameStep = short();
        } else if (opcode === 3) {
            sequence.interleave = Array.from({ length: byte() }, byte);
        } else if (opcode === 4) {
            sequence.stretches = true;
        } else if (opcode === 5) {
            sequence.forcedPriority = byte();
        } else if (opcode === 6) {
            sequence.offHandModel = short();
        } else if (opcode === 7) {
            sequence.mainHandModel = short();
        } else if (opcode === 8) {
            sequence.maxLoops = byte();
        } else if (opcode === 9) {
            sequence.precedenceAnimating = byte();
        } else if (opcode === 10) {
            sequence.priority = byte();
        } else if (opcode === 11) {
            sequence.replyMode = byte();
        } else if (opcode === 12) {
            sequence.secondaryFrames = frameIds(byte());
        } else if (opcode === 13 && format === 'newer') {
            sequence.frameSounds = Array.from({ length: byte() }, () => (byte() << 16) | (byte() << 8) | byte());
        } else {
            throw new Error(`Sequence ${gameId} has opcode ${opcode}, which the ${format} format does not have.`);
        }
    }
    return sequence;
};
