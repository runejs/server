/**
 * Sound effects (cache archive 4, a group each, one file): the 435 client's format, read as its decoder reads it
 * (client audio/Effect, Instrument, Envelope, Filter). Up to ten instruments, each two envelopes (pitch and volume),
 * three optional pairs of modulation and gating envelopes, up to ten oscillators, a delay, a duration and a start, and
 * a filter; then the loop's start and end. OSRS build 26 stores its sounds in the same format: all 3,893 decode to
 * their last byte this way, as do all 3,239 of the 435's.
 *
 * The server never plays a sound itself, so this only reads: a mod's sound must decode to its last byte, or the client
 * would read past it or stop short.
 */

class Reader {
    public position = 0;

    public constructor(private readonly bytes: Uint8Array) {}

    public byte(): number {
        if (this.position >= this.bytes.length) {
            throw new RangeError(`the file ends at byte ${this.bytes.length}`);
        }
        return this.bytes[this.position++];
    }

    public short(): number {
        return (this.byte() << 8) | this.byte();
    }

    public int(): number {
        return (this.short() << 16) | this.short() | 0;
    }

    public peek(): number {
        if (this.position >= this.bytes.length) {
            throw new RangeError(`the file ends at byte ${this.bytes.length}`);
        }
        return this.bytes[this.position];
    }

    /** The client's getSmart: one byte below 128, else a short less 32768. */
    public smart(): number {
        return this.peek() >= 128 ? this.short() - 32768 : this.byte();
    }

    /** The client's getUnsignedSmart: one byte less 64, else a short less 49152. */
    public signedSmart(): number {
        return this.peek() >= 128 ? this.short() - 49152 : this.byte() - 64;
    }
}

const shape = (reader: Reader): void => {
    const phases = reader.byte();
    for (let phase = 0; phase < phases; phase++) {
        reader.short();
        reader.short();
    }
};

const envelope = (reader: Reader): void => {
    reader.byte();
    reader.int();
    reader.int();
    shape(reader);
};

const filter = (reader: Reader): void => {
    const pairs = reader.byte();
    if (pairs === 0) {
        return;
    }
    const counts = [pairs >> 4, pairs & 0xf];
    const unityStart = reader.short();
    const unityEnd = reader.short();
    const moving = reader.byte();
    for (const count of counts) {
        for (let pair = 0; pair < count; pair++) {
            reader.short();
            reader.short();
        }
    }
    counts.forEach((count, direction) => {
        for (let pair = 0; pair < count; pair++) {
            if ((moving & ((1 << (direction * 4)) << pair)) !== 0) {
                reader.short();
                reader.short();
            }
        }
    });
    if (moving !== 0 || unityEnd !== unityStart) {
        shape(reader);
    }
};

const instrument = (reader: Reader): void => {
    envelope(reader);
    envelope(reader);
    // Pitch modulation, volume modulation and gating: each a pair of envelopes, or a zero byte for none
    for (let pair = 0; pair < 3; pair++) {
        if (reader.peek() !== 0) {
            envelope(reader);
            envelope(reader);
        } else {
            reader.byte();
        }
    }
    for (let oscillator = 0; oscillator < 10; oscillator++) {
        if (reader.smart() === 0) {
            break;
        }
        reader.signedSmart();
        reader.smart();
    }
    reader.smart();
    reader.smart();
    reader.short();
    reader.short();
    filter(reader);
};

/** What is wrong with a sound effect's bytes as the 435 client reads them, or null when it reads to its last byte. */
export const soundFileProblem = (bytes: Uint8Array): string | null => {
    const reader = new Reader(bytes);
    try {
        for (let slot = 0; slot < 10; slot++) {
            if (reader.peek() !== 0) {
                instrument(reader);
            } else {
                reader.byte();
            }
        }
        reader.short();
        reader.short();
    } catch (error) {
        return `it is cut short: ${(error as Error).message}`;
    }
    return reader.position === bytes.length ? null : `it ends at byte ${reader.position} of ${bytes.length}`;
};
