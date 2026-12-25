/**
 * A box of a quest's talk as a film shows it: its time there, and its text, with a `|` where the box begins a new line. Read off the pictures one
 * by one by rune-js-quests, 25 December 2026, marks and all; choices stand among them. The films are of Old School's first weeks, the game of
 * August 2007.
 */
export type FilmedBox = readonly [time: string, text: string];
