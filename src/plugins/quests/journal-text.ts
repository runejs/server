/**
 * Quest journal text as Jagex wrote it: names and goals in dark red, the steps already done struck through, and a red
 * QUEST COMPLETE! at the end. Jagex broke the lines by hand; a `\n` inside a paragraph is such a break where a film or
 * screenshot shows it (a style carries over it), and what is too wide wraps itself. `''` is an empty line.
 *
 * The F2P journals come from 2009scape's transcriptions of the 2009 game (rune-js-research's
 * research/wiki-transcripts/old/2009scape_journals.txt), corrected by dated videos of 2007 and 2008 where one shows the
 * page: each journal names its own. Screenshots whose scroll says "Close Window" are older than the 435 cache, whose
 * scroll has a cross. 2004scape has no journals.
 */
export const red = (text: string): string => `<col=800000>${text}</col>`;

export const done = (text: string): string => `<str>${text}</str>`;

export const QUEST_COMPLETE = '<col=ff0000>QUEST COMPLETE!</col>';

export const journal = (...paragraphs: string[]): string => paragraphs.join('\n');
