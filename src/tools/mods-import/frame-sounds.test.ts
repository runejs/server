import { SequenceDefinition, decodeSequenceFile, encodeSequenceFile } from '@engine/cache/sequence-codec';
import { checkedFrameSounds, sequenceFileFor } from './importer';

describe("an imported sequence's frame sounds", () => {
    // Source synth 100 is our 100; source 200 is our 150; source 300 is none of ours; the source has no synth 400
    const ourSynthFor = (sourceId: number): number | null | undefined =>
        ({ 100: 100, 200: 150 })[sourceId] ?? (sourceId === 400 ? undefined : null);

    it('keeps one ours is the same sound, moves one ours has under another id, keeps one for the mod to bring, and drops one the source lacks', () => {
        const checked = checkedFrameSounds(
            [0, (100 << 8) | 0x12, (200 << 8) | 0x34, (300 << 8) | 0x56, (400 << 8) | 0x78, (300 << 8) | 0x9a],
            ourSynthFor,
        );
        // How each plays (the low eight bits) is kept with it; the mod's keeps its source number, which the build renumbers
        expect(checked.sounds).toEqual([0, (100 << 8) | 0x12, (150 << 8) | 0x34, (300 << 8) | 0x56, 0, (300 << 8) | 0x9a]);
        expect(checked.moved).toEqual([[200, 150]]);
        expect(checked.imported).toEqual([300]);
        expect(checked.removed).toEqual([400]);
    });
});

describe("an imported sequence's written file", () => {
    const ID = 4000;
    // A source sequence of two frames, a sound on each: 100 is ours, the source has no synth 300
    const source = (): Buffer => {
        const sequence = new SequenceDefinition();
        sequence.gameId = ID;
        sequence.frames = [
            { length: 4, frame: 65536 * 7 + 1 },
            { length: 5, frame: 65536 * 7 + 2 },
        ];
        sequence.frameSounds = [(100 << 8) | 0x12, (300 << 8) | 0x34];
        return encodeSequenceFile(sequence, 'newer');
    };
    const checkedOf = (raw: Buffer): SequenceDefinition => {
        const sequence = decodeSequenceFile(ID, raw, 'newer');
        sequence.frameSounds = checkedFrameSounds(sequence.frameSounds!, id => (id === 100 ? 100 : undefined)).sounds;
        return sequence;
    };

    it('loses the dropped sound, and keeps the rest, where the check changed it', () => {
        const raw = source();
        const written = decodeSequenceFile(ID, sequenceFileFor(ID, raw, checkedOf(raw), true), 'newer');
        expect(written.frameSounds).toEqual([(100 << 8) | 0x12, 0]);
        expect(written.frames).toEqual(decodeSequenceFile(ID, raw, 'newer').frames);
    });

    it("is the source's own bytes where the check changed nothing", () => {
        const raw = source();
        expect(sequenceFileFor(ID, raw, checkedOf(raw), false)).toBe(raw);
    });

    it("re-encodes one written in another opcode order (OSRS's 4 before 1), its content the same", () => {
        // Stretches (opcode 4, no payload) ahead of the frames, where our encoder writes it after
        const raw = Buffer.concat([Buffer.from([4]), source()]);
        const written = decodeSequenceFile(ID, sequenceFileFor(ID, raw, checkedOf(raw), true), 'newer');
        expect(written.stretches).toBe(true);
        expect(written.frameSounds).toEqual([(100 << 8) | 0x12, 0]);
    });

    it('refuses one with an opcode the codec does not have', () => {
        const raw = Buffer.concat([Buffer.from([99]), source()]);
        expect(() => sequenceFileFor(ID, raw, new SequenceDefinition(), true)).toThrow('opcode 99');
    });
});
