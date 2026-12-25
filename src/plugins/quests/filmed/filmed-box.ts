/**
 * A box of a quest's talk as a film shows it: its time there, and its text, with a `|` where the box begins a new line. Read off the pictures one
 * by one by rune-js-quests, 25 December 2026, marks and all; choices stand among them. The films are of February 2007 to May 2008, or of Old
 * School's first weeks, the game of August 2007. Words and marks were still changed in 2007: where two films differ, the earlier is held.
 */
export type FilmedBox = readonly [time: string, text: string];
