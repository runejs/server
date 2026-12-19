import { Emote } from '@engine/world/actor/dialogue';

/**
 * 2004scape's chathead moods (`<p,neutral>`, `<p,quiz>`…) as our `Emote`s, by the animations they play: Jagex's own
 * names for seqs 554-617 (RuneLite gamevals, `chatquiz1`… `chatang4`), which the 435 cache has at the same ids. Our
 * Emote names are older guesses and do not all match: the quiz face is POMPOUS, confused is WONDERING, shifty is
 * SKEPTICAL, scared is WORRIED, bored is VERY_SAD, drunk is DROWZY. Ported dialogue takes its mood from here, so the
 * face is the one the script asked for.
 */
export const Mood = {
    neutral: Emote.GENERIC,
    happy: Emote.HAPPY,
    sad: Emote.SAD,
    angry: Emote.ANGRY,
    shock: Emote.SHOCKED,
    quiz: Emote.POMPOUS,
    confused: Emote.WONDERING,
    shifty: Emote.SKEPTICAL,
    scared: Emote.WORRIED,
    bored: Emote.VERY_SAD,
    drunk: Emote.DROWZY,
    laugh: Emote.LAUGH,
    goblin: Emote.GOBLIN,
} as const;
