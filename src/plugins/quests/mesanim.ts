import type { Emote } from '@engine/world/actor/dialogue';

/**
 * 2004scape's chathead moods (`<p,neutral>`, `<p,quiz>`…) as our `Emote`s, by the animations they play: Jagex's own
 * names for seqs 554-617 (RuneLite gamevals, `chatquiz1`… `chatang4`; research/gamevals-2327/2327-seq.txt), which the
 * 435 cache has at the same ids. Our Emote names are older guesses and do not all match: the quiz face is POMPOUS,
 * confused is WONDERING, shifty is SKEPTICAL, scared is WORRIED, bored is VERY_SAD, drunk is DROWZY. Ported dialogue
 * takes its mood from here, so the face is the one the script asked for.
 *
 * The mood names are Lost City's mesanim configs' (content-377 scripts/general/configs/human.mesanim, goblin.mesanim,
 * quests/quest_arena/configs/general_khazard.mesanim); the seqs they name decide the Emote: goblinchat is chatgoblin
 * (580), skull chatskull (558, our UNKOWN_CREATURE), short shortchatneu1 (566, SINGLE_WORD), idle chatidleneu1 (579,
 * BLANK_STARE), verymad evilidle1 (604, EVIL_STARE), evillaugh evillaugh1 (609, LAUGH_EVIL). Lost City marks the names
 * `short` and `verymad` as its own guesses; the seqs are Jagex's. `goblin` is ours, the same face as goblinchat.
 *
 * Written as Emote member names, so a tool (the camera bridge) can read it without loading the game: every Emote
 * member's value is its own name.
 */
export const MESANIM_EMOTES = {
    neutral: 'GENERIC',
    happy: 'HAPPY',
    sad: 'SAD',
    angry: 'ANGRY',
    shock: 'SHOCKED',
    quiz: 'POMPOUS',
    confused: 'WONDERING',
    shifty: 'SKEPTICAL',
    scared: 'WORRIED',
    bored: 'VERY_SAD',
    drunk: 'DROWZY',
    laugh: 'LAUGH',
    goblin: 'GOBLIN',
    goblinchat: 'GOBLIN',
    skull: 'UNKOWN_CREATURE',
    short: 'SINGLE_WORD',
    idle: 'BLANK_STARE',
    verymad: 'EVIL_STARE',
    evillaugh: 'LAUGH_EVIL',
    /** Eyes shut: Jagex's chat_human_sleep, of Romeo & Juliet's rework (the congregation, on videos of 2007). */
    asleep: 'ASLEEP',
    parrot: 'PARROT',
} as const satisfies Record<string, keyof typeof Emote>;

export type MoodName = keyof typeof MESANIM_EMOTES;

/** The moods as `Emote`s, for dialogue trees: `[Mood.quiz, 'text']`. */
export const Mood = MESANIM_EMOTES as unknown as { readonly [K in MoodName]: Emote };

/** The Emote a mood names, or null when no mesanim of that name is known (a typo such as `neutal` plays none in LC). */
export const moodEmote = (mood: string): keyof typeof Emote | null =>
    Object.hasOwn(MESANIM_EMOTES, mood) ? MESANIM_EMOTES[mood as MoodName] : null;
