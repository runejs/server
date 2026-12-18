import { checkedFrameSounds } from './importer';

describe("an imported sequence's frame sounds", () => {
    // Source synth 100 is our 100; source 200 is our 150; source 300 is none of ours
    const ourSynthFor = (sourceId: number): number | null => ({ 100: 100, 200: 150 })[sourceId] ?? null;

    it('keeps one ours is the same sound, moves one ours has under another id, and drops the rest', () => {
        const checked = checkedFrameSounds([0, (100 << 8) | 0x12, (200 << 8) | 0x34, (300 << 8) | 0x56], ourSynthFor);
        // How each plays (the low eight bits) is kept with it
        expect(checked.sounds).toEqual([0, (100 << 8) | 0x12, (150 << 8) | 0x34, 0]);
        expect(checked.moved).toEqual([[200, 150]]);
        expect(checked.removed).toEqual([300]);
    });
});
