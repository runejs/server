import { readFileSync } from 'fs';
import { join } from 'path';
import { MESANIM_EMOTES } from './mesanim';
import * as recorded from './recorded-faces.json';

/**
 * Every line of the quests whose face an OSRS recording proves, by its file: the mood, and the recording and tick it was seen at
 * (wt/quests-tools/faces-in-source.py, from 25,305 spoken boxes of 562 recordings, 26 December 2026). 46 of them were wrong until then, and
 * nothing could tell. Lines that are not here have no proof of their face. A line that is said otherwise, or not at all any more, comes off
 * the list when the script is run again; a film of 2006 or 2007 that shows another face goes before a recording, and its line off the list.
 */
type Proof = [mood: string, where: string];

const LINE = /(\w+)\s*=>\s*\[\s*(?:Mood\.(\w+)|Emote\.(NONE)),\s*(`(?:[^`\\]|\\.)*`|'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g;

/** As the recordings have it: one line, however it is broken here. */
const plain = (quoted: string): string =>
    quoted
        .slice(1, -1)
        .replace(/\\n/g, ' ')
        .replace(/\\(['"`])/g, '$1')
        .split(/\s+/)
        .join(' ')
        .trim();

const emoteOf = (mood: string): string => (mood === 'none' ? 'NONE' : MESANIM_EMOTES[mood as keyof typeof MESANIM_EMOTES]);

const facesIn = (file: string): { line: string; mood: string }[] =>
    [...readFileSync(join(__dirname, file), 'utf8').matchAll(LINE)].map(([, who, mood, none, words]) => ({
        line: `${who === 'player' ? 'player' : 'npc'}: ${plain(words)}`,
        mood: none ? 'none' : mood,
    }));

describe('the faces of the quests', () => {
    it.each(Object.entries(recorded).filter(([file]) => file !== 'default'))('%s: as recorded', (file, proofs) => {
        const faces = facesIn(file);
        const faults = Object.entries(proofs as unknown as Record<string, Proof>).flatMap(([line, [mood, where]]) => {
            const ours = faces.filter(face => face.line === line);
            return ours.length
                ? ours.filter(face => emoteOf(face.mood) !== emoteOf(mood)).map(face => `${line} [${face.mood}; ${mood} in OSRS ${where}]`)
                : [`${line} [no longer said so]`];
        });
        expect(faults).toEqual([]);
    });
});
