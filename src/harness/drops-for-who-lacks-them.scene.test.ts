import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/** What some leave only for a killer who lacks it, and what a quest's people leave for nobody who is not on it. */
describe('drops for who lacks them', () => {
    const BESIDE = new Position(3223, 3218, 0);
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const chat: string[] = [];

    const self = () => scene.world.findPlayer(scene.username)!;
    /** Kills one of these by a single blow of the player's, and gives what the client then sees on the ground there, by item. */
    const leaves = async (npcKey: string): Promise<number[]> => {
        const before = new Set((await player.look(6)).groundItems.map(({ ref }) => ref));
        const npc = await scene.world.spawnNpc(npcKey, BESIDE, 'WEST', 0, null, { respawn: false });
        await time.advance(1);
        chat.length = 0;
        dealDamage(npc, { source: self(), damage: 999 });
        for (let tick = 0; tick < 20 && npc.exists; tick++) {
            await time.advance(1);
        }
        await time.advance(2);
        return (await player.look(6)).groundItems.filter(({ ref }) => !before.has(ref)).map(({ id }) => id);
    };
    const ids = (...keys: string[]): number[] => keys.map(key => gameId(key));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 4848 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        ({ player, time } = await scene.begin());
        const send = self().sendMessage.bind(self());
        self().sendMessage = ((line: string, ...rest: []) => {
            chat.push(String(line));
            return send(line, ...rest);
        }) as never;
        await time.advance(2);
    }, 180_000);

    afterEach(() => {
        self().inventory.clear();
        self().bank.clear();
        self().interfaceState.closeAllSlots();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it("puts the captain's metal key into the pack of who has none, and nothing on the ground but bones", async () => {
        expect(await leaves('rs:mercenary_captain')).toEqual(ids('rs:bones'));
        expect(self().inventory.amount('rs:metal_key')).toBe(1);
        expect(await talkThrough(player, time, [], 20)).toContain('You quickly grab the key and add it to your inventory.');
        await leaves('rs:mercenary_captain');
        expect(self().inventory.amount('rs:metal_key')).toBe(1);
        expect(chat).toEqual(['You kill the captain!']);
    }, 120_000);

    it('has the rowdy slave lose the clothes his killer does not carry', async () => {
        self().giveItem('rs:slave_robe');
        const left = await leaves('rs:rowdy_slave');
        expect(left).toEqual(expect.arrayContaining(ids('rs:slave_shirt', 'rs:slave_boots')));
        expect(left).not.toContain(gameId('rs:slave_robe'));
        expect(chat).toEqual(['The slave drops his shirt.', 'The slave drops his boots.']);
    }, 120_000);

    it("leaves a cell's key for who has none, in the pack or the bank", async () => {
        expect(await leaves('rs:twig:1128')).toContain(gameId('rs:cell_key_1'));
        self().bank.add({ itemId: gameId('rs:cell_key_2'), amount: 1 });
        expect(await leaves('rs:berry:1129')).not.toContain(gameId('rs:cell_key_2'));
    }, 120_000);

    it('leaves nothing of a quest to who is not on it', async () => {
        const quests: [string, string][] = [
            ['rs:khazard_warlord', 'rs:orbs_of_protection'],
            ['rs:khazard_commander', 'rs:orb_of_protection'],
            ['rs:holthion', 'rs:amulet_of_holthion'],
            ['rs:san_tojalon', 'rs:chunk_of_crystal'],
        ];
        for (const [npcKey, itemKey] of quests) {
            expect([npcKey, (await leaves(npcKey)).includes(gameId(itemKey))]).toEqual([npcKey, false]);
        }
    }, 180_000);
});
