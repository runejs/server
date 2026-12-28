import { readFileSync } from 'fs';
import { join } from 'path';
import * as withNames from '../recorded-faces-with-names.json';
import * as elsewhere from '../recorded-faces.json';
import { MESANIM_EMOTES } from './mesanim';
import * as quests from './recorded-faces.json';

/**
 * Every line whose face an OSRS recording proves, of the quests and of everybody else, by its file: the mood, and the recording and tick it was seen at
 * (wt/cutscenes-tools/faces, from 28,522 spoken boxes of 681 recordings, 27 December 2026: each face with the words put into the same box, as two
 * boxes may come in one tick). Over a hundred of them were wrong until then, and
 * nothing could tell. Lines that are not here have no proof of their face. A line that is said otherwise, or not at all any more, comes off
 * the list when the script is run again; a film of 2006 or 2007 that shows another face goes before a recording, and its line off the list.
 * Lines with a name or a number in them, and short ones that are a talk by themselves, are none of that script's: a list of their own has them
 * (research/captures/work/marks28/named-faces.py, 28 December 2026).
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
    [...readFileSync(join(__dirname, '..', file), 'utf8').matchAll(LINE)].map(([, who, mood, none, words]) => ({
        line: `${who === 'player' ? 'player' : 'npc'}: ${plain(words)}`,
        mood: none ? 'none' : mood,
    }));

/** By their file under `src/plugins`. */
const PROVEN = [
    ...Object.entries(quests).map(([file, proofs]) => [`quests/${file}`, proofs] as const),
    ...Object.entries(elsewhere),
    ...Object.entries(withNames),
].filter(([file]) => file.endsWith('.ts'));

describe('the faces of whoever speaks', () => {
    it.each(PROVEN)('%s: as recorded', (file, proofs) => {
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
