import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Zahur of Nardah identifies herbs for 200 coins each (Jagex's manual, 2 November 2006; a film of April 2014). */
describe('Zahur', () => {
    const QUESTION = 'Identify all your herbs at 200 coins each?';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let zahur: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;

    /** Talks to her with these in the pack, in order, and gives what was said and what is held after. */
    const visit = async (items: [key: string, amount: number][], choices: string[]) => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        items.forEach(([key, amount], slot) => self().inventory.set(slot, { itemId: gameId(key), amount }));
        await time.advance(1);
        const seen = (await player.look(8)).entities.find(({ type, index }) => type === 'npc' && index === zahur.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices);
        return { said, held: self().inventory.items.flatMap(item => (item ? [[item.itemId, item.amount]] : [])) };
    };
    const pack = (...items: [key: string, amount: number][]) => items.map(([key, amount]) => [gameId(key), amount]);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 3037 });
        zahur = await scene.spawnNpc('rs:zahur', { x: 3224, y: 3218 }, 'WEST');
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);
    afterAll(() => scene.destroy());

    it('identifies all but the jungle herbs, whatever the level, for 200 coins each and no experience', async () => {
        const { exp } = self().skills.get('herblore');
        const { said, held } = await visit(
            [
                ['rs:grimy_torstol', 1],
                ['rs:coins', 1_000],
                ['rs:herb', 1],
                ['rs:grimy_guam', 1],
            ],
            ['Yes'],
        );
        expect(said).toContain(QUESTION);
        expect(said).toContain('There, all done.');
        expect(held).toEqual(pack(['rs:torstol', 1], ['rs:coins', 600], ['rs:herb', 1], ['rs:guam_leaf', 1]));
        expect(self().skills.get('herblore').exp).toBe(exp);
    });

    it('leaves them when the player says no', async () => {
        const items: [string, number][] = [
            ['rs:grimy_ranarr', 1],
            ['rs:coins', 1_000],
        ];
        expect((await visit(items, ['No'])).held).toEqual(pack(...items));
    });

    it('asks nothing of who has no herbs for her, or no coins', async () => {
        const without = await visit([['rs:coins', 1_000]], []);
        expect(without.said).toContain("I didn't find anything that I could clean.");
        const poor = await visit(
            [
                ['rs:grimy_ranarr', 1],
                ['rs:coins', 199],
            ],
            [],
        );
        expect(poor.said).toContain("I'll want 200 coins to clean each herb.");
        expect(poor.said).not.toContain(QUESTION);
    });
});
