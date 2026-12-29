import { existsSync } from 'fs';
import { join, resolve } from 'path';
import { Js5Store } from '@engine/cache/js5';
import { jingleDurationMs, midiDurationMs } from './midi';

const varLength = (value: number): number[] => {
    const bytes = [value & 0x7f];
    for (let rest = value >> 7; rest > 0; rest >>= 7) {
        bytes.unshift((rest & 0x7f) | 0x80);
    }
    return bytes;
};

const track = (events: number[]): Buffer => {
    const body = Buffer.from(events);
    const header = Buffer.alloc(8);
    header.write('MTrk', 0, 'latin1');
    header.writeUInt32BE(body.length, 4);
    return Buffer.concat([header, body]);
};

const midiFile = (division: number, tracks: Buffer[]): Buffer => {
    const header = Buffer.alloc(14);
    header.write('MThd', 0, 'latin1');
    header.writeUInt32BE(6, 4);
    header.writeUInt16BE(1, 8);
    header.writeUInt16BE(tracks.length, 10);
    header.writeUInt16BE(division, 12);
    return Buffer.concat([header, ...tracks]);
};

describe('midiDurationMs', () => {
    it('follows tempo changes, running status and the longest track', () => {
        const tempo = track([
            0x00,
            0xff,
            0x51,
            0x03,
            0x07,
            0xa1,
            0x20, // 500000 us per quarter (120 bpm)
            ...varLength(480),
            0xff,
            0x51,
            0x03,
            0x0f,
            0x42,
            0x40, // a quarter later, 1000000 us (60 bpm)
            0x00,
            0xff,
            0x2f,
            0x00,
        ]);
        const notes = track([
            0x00,
            0x90,
            60,
            100,
            ...varLength(480),
            62,
            100, // running status
            ...varLength(960),
            0x80,
            60,
            0,
            0x00,
            0xf0,
            0x02,
            0x01,
            0xf7, // sysex
            0x00,
            0xff,
            0x2f,
            0x00,
        ]);
        // 1440 ticks: a quarter at 120 bpm (500 ms), then two at 60 bpm (2000 ms)
        expect(midiDurationMs(midiFile(480, [tempo, notes]))).toBe(2500);
    });

    it('has a jingle over with its last note or control change, however late its file ends', () => {
        const END = [0xff, 0x2f, 0x00];
        const isPlayed = [0x00, 0x90, 60, 100, ...varLength(480), 0x80, 60, 0, ...varLength(240), 0xb0, 7, 0];
        const file = midiFile(480, [track([...isPlayed, ...varLength(48_000), ...END])]);
        expect([jingleDurationMs(file), midiDurationMs(file)]).toEqual([750, 50_750]);
    });

    it('refuses what is not a MIDI file', () => {
        expect(() => midiDurationMs(Buffer.from('RIFF0000WAVE'))).toThrow();
    });

    const cacheDir = resolve('cache');
    const withCache = existsSync(join(cacheDir, 'main_file_cache.dat2')) ? it : it.skip;

    // Java's own MIDI reader (Sequence.getMicrosecondLength) gives the same lengths for the cache's files
    withCache('agrees with the JDK on the game songs and jingles', () => {
        const store = Js5Store.open(cacheDir);
        const length = (index: number, group: number) => midiDurationMs(store.groupFiles(index, group).get(0)!);
        expect(length(11, 0)).toBe(58656);
        expect(length(11, 12)).toBe(8348);
        expect(length(11, 191)).toBe(8000);
        expect(length(6, 74)).toBe(184909);
    });
});
