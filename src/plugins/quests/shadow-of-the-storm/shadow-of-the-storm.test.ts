import { cutsceneProblems } from '@engine/world/actor/player/cutscene/problems';
import type { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import type { Player } from '@engine/world/actor/player/player';
import { pagesFor } from './kilns';
import * as scenes from './scenes';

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
