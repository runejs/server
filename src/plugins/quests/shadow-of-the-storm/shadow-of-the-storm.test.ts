import type { QuestKey } from '@engine/config/quest-config';
import { cutsceneProblems } from '@engine/world/actor/player/cutscene/problems';
import type { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import type { Player } from '@engine/world/actor/player/player';
import { STORM_JOURNAL } from './journal';
import { pagesFor } from './kilns';
import * as scenes from './scenes';
import { BOOK, Dave, Golem, MOULD, Priest, SIGIL, Stage } from './stages';

const cutscenes = Object.values(scenes).filter(
    (each): each is Cutscene => typeof each === 'object' && each !== null && 'steps' in each && 'stage' in each,
);

describe("Shadow of the Storm's scenes", () => {
    it('are all here to be asked about', () => {
        expect(cutscenes).toHaveLength(5);
    });

    // The runner refuses one that has any, as it is to begin
    it.each(cutscenes.map(scene => [scene.id, scene] as const))('%s can be played', (_, scene) => {
        expect(cutsceneProblems(scene)).toEqual([]);
    });
});

describe('The Confession of Ellemar', () => {
    const player = { getQuest: () => ({ metadata: { words: [0, 4, 2, 1, 3] } }) } as unknown as Player;

    it("has eight pages, and the player's own words on the sixth", () => {
        const pages = pagesFor(player);
        expect(pages).toHaveLength(8);
        // As many lines as the book's window has
        expect(pages.every(page => page.split('|').length <= 15)).toBe(true);
        // As on the wiki's picture
        expect(pages[5]).toContain("'Caldar Tarren Agrith-Naar|Nahudu Camerinthum'");
    });
});

describe("the storm's journal", () => {
    const pageAt = (stage: number, carried: string[] = [], metadata = {}): string => {
        const page = STORM_JOURNAL[stage as QuestKey];
        const player = {
            getQuest: () => ({ progress: stage, complete: false, metadata }),
            inventory: { has: (key: string) => carried.includes(key) },
        } as unknown as Player;
        return (typeof page === 'function' ? String(page(player)) : page!).replace(/<[^<>]*>/g, '');
    };

    it.each<[string, string[], string]>([
        ['neither mould nor sigil', [], 'find out which one has the sigil mould.'],
        ['the mould', [MOULD], 'I have the sigil mould, and now I need to cast the sigil from silver.'],
        ['the sigil', [MOULD, SIGIL], 'wait in the throne room for the ritual to start.'],
    ])('says what to do about the sigil to one with %s', (_, carried, line) => {
        expect(pageAt(Stage.knowsWords, carried)).toContain(line);
    });

    it('follows the book from Matthew to the golem, to the kiln, and back to Matthew', () => {
        const [heard, seen, found, read] = [
            pageAt(Stage.knowsOfBook),
            pageAt(Stage.knowsOfKiln),
            pageAt(Stage.knowsOfKiln, [BOOK]),
            pageAt(Stage.bookRead, [BOOK]),
        ];
        expect(heard).toContain('tried to run away. I should look for it.');
        expect(seen).toContain('hide the book in one of the broken kilns.');
        expect(found).toContain('I should show it to Matthew.');
        expect(read).toContain('Matthew thinks that Denath is not telling the wizards his true plans.');
    });

    it.each<[string, object, string]>([
        ['nobody', {}, 'I need to find four more people'],
        [
            'three',
            { dave: Dave.inRoom, badden: Priest.inRoom, reen: Priest.inRoom, golem: Golem.refused },
            'I need to find one more person',
        ],
        ['all', { dave: Dave.inRoom, badden: Priest.inRoom, reen: Priest.inRoom, golem: Golem.hasSigil }, 'Now I have enough people'],
    ])('counts who is still wanted, with %s of them there', (_, metadata, line) => {
        expect(pageAt(Stage.tanyaDead, [], metadata)).toContain(line);
    });
});
