import { Emote } from '@engine/world/actor/dialogue';
import { MESANIM_EMOTES, Mood, moodEmote } from './mesanim';

describe("chathead moods by Lost City's mesanim names", () => {
    it('are Emotes, read by name without loading the game', () => {
        for (const [mood, name] of Object.entries(MESANIM_EMOTES)) {
            expect(Mood[mood as keyof typeof Mood]).toBe(Emote[name]);
        }
        expect(Mood.quiz).toBe(Emote.POMPOUS);
    });

    it("takes Lost City's names for the seqs, and none for a name it does not have", () => {
        expect(moodEmote('goblinchat')).toBe('GOBLIN');
        expect(moodEmote('skull')).toBe('UNKOWN_CREATURE');
        expect(moodEmote('evillaugh')).toBe('LAUGH_EVIL');
        expect(moodEmote('neutal')).toBeNull();
        expect(moodEmote('toString')).toBeNull();
    });
});
