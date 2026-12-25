import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { hasSigned } from '@plugins/quests/alfred-grimhands-barcrawl/stages';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Fighter, LUMBRIDGE } from './util/cut-short';

/**
 * What a quest takes from a player at once and answers some boxes or ticks later, as Fred with the last of the wool, Traiborn with the
 * bones and a barkeeper with the price of a barcrawl's drink: theirs even if they shut the window in between, before they are saved.
 * The stake in Count Draynor is vampire-slayer-cut-short.scene's.
 */
describe('Taken by a quest, the window shut before the answer', () => {
    const [SHEEP, DEMON, BARCRAWL] = ['rs:sheep_shearer', 'rs:demon_slayer', 'rs:alfred_grimhands_barcrawl'];
    const BESIDE_FRED = { x: 3190, y: 3272, level: 0 };
    const BY_TRAIBORN = { x: 3111, y: 3161, level: 1 };
    const IN_THE_BLUE_MOON = { x: 3226, y: 3399, level: 0 };
    const BLUE_MOON_BARTENDER = 733;
    const STARTED = 1;
    const FIND_BONES = 3;
    const GOT_THE_KEY = 28;
    const GUTROT = 50;

    let scene: Scene;
    let time: Lockstep;
    let fighter: Fighter;

    const carries = (key: string) => fighter.player.inventory.amount(gameId(key));
    const comesWith = async (at: { x: number; y: number; level: number }, items: [string, number][]) => {
        fighter.player.inventory.clear();
        for (const [key, amount] of items) {
            fighter.player.giveItem({ itemId: gameId(key), amount });
        }
        fighter.player.teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };
    const each = (key: string, amount: number): [string, number][] => Array.from({ length: amount }, () => [key, 1]);
    const leavesAndComesBack = async () => {
        await fighter.shutsTheWindow();
        await fighter.untilGone();
        await fighter.comesBack();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 643, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: LUMBRIDGE });
        scene.placeSecondPlayer({
            at: BESIDE_FRED,
            quests: { [SHEEP]: STARTED, [DEMON]: FIND_BONES, [BARCRAWL]: STARTED },
        });
        const begun = await scene.begin();
        ({ time } = begun);
        fighter = new Fighter(scene, time, begun.second!);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('has Fred pay for all twenty balls of wool', async () => {
        await comesWith(BESIDE_FRED, each('rs:ball_of_wool', 20));
        await fighter.clicks('Talk-to', seen => seen.type === 'npc' && seen.name === 'Fred the Farmer');
        await fighter.talksUntil(() => carries('rs:ball_of_wool') === 0);
        expect(fighter.player.getQuest(SHEEP).complete).toBe(false);
        await leavesAndComesBack();
        expect(fighter.player.getQuest(SHEEP).complete).toBe(true);
        expect(fighter.player.getQuestPoints()).toBe(1);
    }, 300_000);

    it('has Traiborn hand over the key for all twenty-five sets of bones', async () => {
        await comesWith(BY_TRAIBORN, each('rs:bones', 25));
        await fighter.clicks('Talk-to', seen => seen.type === 'npc' && seen.name === 'Traiborn');
        await fighter.talksUntil(() => carries('rs:bones') === 0);
        expect(carries('rs:silverlight_key')).toBe(0);
        await leavesAndComesBack();
        expect([fighter.player.getQuest(DEMON).progress, carries('rs:silverlight_key')]).toEqual([GOT_THE_KEY, 1]);
    }, 300_000);

    it('has the bartender sign for a drink that is paid for', async () => {
        await comesWith(IN_THE_BLUE_MOON, [
            ['rs:barcrawl_card', 1],
            ['rs:coins', GUTROT],
        ]);
        await fighter.clicks('Talk-to', seen => seen.type === 'npc' && seen.id === BLUE_MOON_BARTENDER);
        await fighter.talksUntil(() => carries('rs:coins') === 0, ["I'm doing Alfred Grimhand's Barcrawl."]);
        expect(hasSigned(fighter.player, 'blueMoon')).toBe(false);
        await leavesAndComesBack();
        expect([hasSigned(fighter.player, 'blueMoon'), carries('rs:coins')]).toEqual([true, 0]);
    }, 300_000);
});
