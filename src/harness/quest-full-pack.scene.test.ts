import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * Quest items handed to a player whose pack is full: what does not fit falls at their feet, as the game's own scripts
 * have it (src/plugins/items/give-or-drop.ts), instead of being lost while the quest moves on.
 */
describe('Quest items given to a full pack', () => {
    const BESIDE_DUKE = { x: 3211, y: 3221, level: 1 };
    const IN_URHNEYS_SHACK = { x: 3148, y: 3175, level: 0 };
    const BESIDE_AGGIE = { x: 3087, y: 3258, level: 0 };
    const PACK = 28;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const held = (key: string) => server().inventory.amount(id(key));
    /** How many of an item lie where the player stands. */
    const underfoot = (key: string): number =>
        server()
            .instance.getTileModifications(server().position)
            .mods.worldItems.filter(item => item.itemId === id(key) && item.position.equals(server().position))
            .reduce((sum, item) => sum + item.amount, 0);
    const goTo = async (at: { x: number; y: number; level: number }) => {
        server().teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };
    /** Only these stacks, and a jug in every other slot. */
    const fillPack = async (stacks: Array<[string, number]>) => {
        server().inventory.clear();
        stacks.forEach(([key, amount]) => server().giveItem({ itemId: id(key), amount }));
        for (let slot = stacks.length; slot < PACK; slot++) {
            server().giveItem(id('rs:jug'));
        }
        await time.advance(1);
        expect(server().inventory.hasSpace()).toBe(false);
    };
    const talkTo = async (name: string, choices: string[]): Promise<string> => {
        const npc = (await player.look(8)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
        await player.click(npc.ref, 'Talk-to');
        return talkThrough(player, time, choices, 200);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 91, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BESIDE_DUKE });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("drops the Duke's air talisman at the player's feet", async () => {
        await fillPack([]);
        const said = await talkTo('Duke Horacio', ['Have you any quests for me?', 'Sure, no problem.']);
        expect(said).toContain('air talisman');
        expect(server().getQuest('rs:rune_mysteries').progress).toBe(1);
        expect([held('rs:air_talisman'), underfoot('rs:air_talisman')]).toEqual([0, 1]);
    }, 120_000);

    it("drops Father Urhney's amulet of ghostspeak at the player's feet", async () => {
        await goTo(IN_URHNEYS_SHACK);
        server().setQuestProgress('rs:the_restless_ghost', 1);
        await fillPack([]);
        await talkTo('Father Urhney', ['Father Aereck sent me to talk to you.', "He's got a ghost haunting his graveyard."]);
        expect(server().getQuest('rs:the_restless_ghost').progress).toBe(2);
        expect([held('rs:ghostspeak_amulet'), underfoot('rs:ghostspeak_amulet')]).toEqual([0, 1]);
    }, 120_000);

    it("drops Aggie's dye at the player's feet when the payment empties no slot", async () => {
        await goTo(BESIDE_AGGIE);
        await fillPack([
            ['rs:woad_leaf', 10],
            ['rs:coins', 100],
        ]);
        await talkTo('Aggie', [
            'Can you make dyes for me please?',
            'What do you need to make blue dye?',
            'Okay, make me some blue dye please.',
        ]);
        expect([held('rs:woad_leaf'), held('rs:coins')]).toEqual([8, 95]);
        expect([held('rs:blue_dye'), underfoot('rs:blue_dye')]).toEqual([0, 1]);
    }, 120_000);
});
