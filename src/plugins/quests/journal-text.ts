/**
 * Quest journal text as Jagex wrote it: names and goals in dark red, the steps already done struck through, and a red
 * QUEST COMPLETE! at the end. The journal wraps lines itself (carrying both styles over a break), so each paragraph
 * is written as one line and paragraphs are separated by `\n`.
 *
 * The F2P journals come from 2009scape's transcriptions of the 2009 game (rune-js-research's
 * research/wiki-transcripts/old/2009scape_journals.txt): the closest record left of the journals between the 2006
 * reworks and OSRS's rewrites of 2020 and 2026. 2004scape has none.
 */
export const red = (text: string): string => `<col=800000>${text}</col>`;

export const done = (text: string): string => `<str>${text}</str>`;

export const QUEST_COMPLETE = '<col=ff0000>QUEST COMPLETE!</col>';

export const journal = (...paragraphs: string[]): string => paragraphs.join('\n');
