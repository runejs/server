import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/** A menu of options with a heading of its own, and the next of the same size without one. */
describe('the heading of a menu', () => {
    const OPTIONS = [`One.`, [], `Two.`, [], `Three.`, [], `Four.`, []];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const show = async (tree: DialogueTree): Promise<string> => {
        void dialogue([scene.world.findPlayer(scene.username)!], tree);
        return talkThrough(player, time, ['Four.'], 10);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 97 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is its own where it has one, and the usual one after that', async () => {
        const headed = await show([options => [`What sort of dough do you wish to make?`, ...OPTIONS]]);
        expect(headed).toContain('What sort of dough do you wish to make? One. Two. Three. Four.');
        expect(headed).not.toContain('Select an Option');
        expect(await show([options => OPTIONS])).toContain('Select an Option One. Two. Three. Four.');
    });

    it('is the usual one on a menu that follows it at once', async () => {
        const next = [`Five.`, [], `Six.`, [], `Seven.`, [], `Eight.`, []];
        const shown = await show([options => [`Which?`, ...OPTIONS.slice(0, 7), [options => next]]]);
        expect(shown).toContain('Which? One. Two. Three. Four.');
        expect(shown).toContain('Select an Option Five. Six. Seven. Eight.');
    });
});
