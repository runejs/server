/**
 * Reads what the server needs from a standard MIDI file: how long it plays. A jingle is sent with its length, and the
 * client goes back to the song once that time has run out, so the length must be the file's own.
 */

const readVarLength = (data: Buffer, at: number): { value: number; next: number } => {
    let value = 0;
    let next = at;
    for (let i = 0; i < 4; i++) {
        const byte = data[next++];
        value = (value << 7) | (byte & 0x7f);
        if ((byte & 0x80) === 0) {
            break;
        }
    }
    return { value, next };
};

interface TempoChange {
    tick: number;
    microsPerQuarter: number;
}

/** The whole file, its end-of-track mark included, or only as far as anything is played in it: the last note or control change. */
type Until = 'end' | 'last played';

/**
 * The time from the start of a standard MIDI file to its last event, in milliseconds, following its tempo changes.
 * Throws on anything that is not a format 0 or 1 file with a metrical time division.
 */
const microsOf = (data: Buffer, until: Until): number => {
    if (data.length < 14 || data.toString('latin1', 0, 4) !== 'MThd') {
        throw new Error('Not a standard MIDI file.');
    }
    const headerLength = data.readUInt32BE(4);
    const format = data.readUInt16BE(8);
    const trackCount = data.readUInt16BE(10);
    const division = data.readUInt16BE(12);
    if (format > 1) {
        throw new Error(`MIDI format ${format} is not played by the client.`);
    }
    if (division & 0x8000) {
        throw new Error('SMPTE time division is not supported.');
    }

    const tempos: TempoChange[] = [];
    let lastTick = 0;
    let at = 8 + headerLength;
    for (let track = 0; track < trackCount; track++) {
        if (data.toString('latin1', at, at + 4) !== 'MTrk') {
            throw new Error(`Track ${track} has no MTrk header.`);
        }
        const end = at + 8 + data.readUInt32BE(at + 4);
        let position = at + 8;
        let tick = 0;
        let status = 0;
        while (position < end) {
            const delta = readVarLength(data, position);
            tick += delta.value;
            position = delta.next;
            const byte = data[position];
            if (until === 'end' || (byte !== 0xff && byte !== 0xf0 && byte !== 0xf7)) {
                lastTick = Math.max(lastTick, tick);
            }
            if (byte === 0xff) {
                const type = data[position + 1];
                const length = readVarLength(data, position + 2);
                if (type === 0x51 && length.value === 3) {
                    tempos.push({ tick, microsPerQuarter: data.readUIntBE(length.next, 3) });
                }
                position = length.next + length.value;
                if (type === 0x2f) {
                    break;
                }
                continue;
            }
            if (byte === 0xf0 || byte === 0xf7) {
                const length = readVarLength(data, position + 1);
                position = length.next + length.value;
                continue;
            }
            // A channel message, its status byte left out when it repeats the last one's (running status)
            if (byte & 0x80) {
                status = byte;
                position++;
            }
            const kind = status & 0xf0;
            position += kind === 0xc0 || kind === 0xd0 ? 1 : 2;
        }
        at = end;
    }

    tempos.sort((a, b) => a.tick - b.tick);
    let micros = 0;
    let tick = 0;
    let microsPerQuarter = 500_000;
    for (const change of tempos) {
        if (change.tick >= lastTick) {
            break;
        }
        micros += ((change.tick - tick) * microsPerQuarter) / division;
        tick = change.tick;
        microsPerQuarter = change.microsPerQuarter;
    }
    return micros + ((lastTick - tick) * microsPerQuarter) / division;
};

/** A song's: the whole file. Some songs too end long before their file does; when 2006's server sent one again is written down nowhere. */
export const midiDurationMs = (data: Buffer): number => Math.round(microsOf(data, 'end') / 1000);

/**
 * A jingle's, as the game's own server sends it: up to its last note or control change. The end-of-track mark comes up to four minutes later, and until
 * the sent time has run out the client leaves the music silent. Of the 91 of the 435's jingles in OSRS's recordings 48 are sent so to the
 * millisecond, 32 of them with a file that ends later: "Agility complete" (71) as 6077, where its file ends at 228363. None is sent as its file ends where
 * the two differ; the other 43 are presumably other files by now.
 */
export const jingleDurationMs = (data: Buffer): number => Math.floor(microsOf(data, 'last played') / 1000);
