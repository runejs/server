import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** The Jolly Boar and the Rusty Anchor's bartenders, the Crafting Guild's three masters and its cape, and the camels. */
describe('the inns, the Crafting Guild and the camels', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const held = (key: string) => self().inventory.amount(id(key));
    const give = async (key: string, amount: number): Promise<void> => {
        self().giveItem({ itemId: id(key), amount });
        await time.advance(1);
    };

    const talkTo = async (npc: Npc, choices: string[] = []): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices);
        await time.advance(2);
        return said;
    };

    const SPAWNS: [string, string, number, number][] = [
        ['jollyBoar', 'rs:bartender', 3219, 3220],
        ['rustyAnchor', 'rs:rusty_anchor_bartender', 3225, 3220],
        ['eldest', 'rs:master_crafter', 3219, 3216],
        ['middle', 'rs:master_crafter:2732', 3225, 3216],
        ['youngest', 'rs:master_crafter:2733', 3220, 3222],
        ['camel', 'rs:camel', 3224, 3222],
    ];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 114 });
        for (const [name, key, x, y] of SPAWNS) {
            npcs[name] = await scene.spawnNpc(key, { x, y }, 'SOUTH');
        }
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { hitpoints: 99, crafting: 98 },
            inventory: [{ itemId: id('rs:coins'), amount: 4 }],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('sells beer for two coins at both inns, and none without them', async () => {
        await talkTo(npcs.jollyBoar, ["I'll have a beer please."]);
        expect([held('rs:beer'), held('rs:coins')]).toEqual([1, 2]);
        expect(await talkTo(npcs.rustyAnchor, ['Could I buy a beer please?'])).toContain('You buy a pint of beer!');
        expect([held('rs:beer'), held('rs:coins')]).toEqual([2, 0]);
        expect(await talkTo(npcs.jollyBoar, ["I'll have a beer please."])).toContain("Oh dear, I don't seem to have enough money.");
        expect(await talkTo(npcs.rustyAnchor, ['Could I buy a beer please?'])).toContain("I don't have enough coins.");
        expect(held('rs:beer')).toBe(2);
    });

    it('has the bartenders hint and gossip, the goblins only until they are at peace', async () => {
        expect(await talkTo(npcs.jollyBoar, ['Any hints where I can go adventuring?'])).toContain("It's just to the east of the palace.");
        expect(await talkTo(npcs.jollyBoar, ['Heard any good gossip?'])).toContain('something called an online game.');
        const heard = ['Have you heard any rumours here?'];
        expect(await talkTo(npcs.rustyAnchor, heard)).toContain('about the colour of their armour of all things.');
        expect(self().getQuest('rs:goblin_diplomacy').progress).toBe(0);
        self().setQuestProgress('rs:goblin_diplomacy', 'complete');
        // Its scroll opens over the game view, and is closed before the next click there
        await time.advance(2);
        expect(self().interfaceState.screenWidget).not.toBeNull();
        expect(await talkTo(npcs.rustyAnchor, heard)).toContain("No, it hasn't been very busy lately.");
    });

    it('has the Master Crafters welcome, and the youngest not', async () => {
        expect(await talkTo(npcs.middle)).toContain('welcome to the Crafting Guild.');
        expect(await talkTo(npcs.youngest)).toContain('Dude, do I look like I wanna talk to you?');
        const told = await talkTo(npcs.eldest, ['Yes.']);
        expect(told).toContain('This is a Skillcape of Crafting.');
        expect(told).not.toContain('99000 gold.');
    });

    it('sells the Skillcape of Crafting to a master, for 99,000 coins and with its hood', async () => {
        self().skills.setExp('crafting', self().skills.getExpForLevel(99));
        self().skills.setLevel('crafting', 99);
        // Skillcape or Hood, before the player has either
        await talkTo(npcs.eldest, ['Hood']);
        expect([held('rs:crafting_cape_t'), held('rs:crafting_hood')]).toEqual([0, 1]);
        expect(await talkTo(npcs.eldest, ['Skillcape', "That's fine."])).toContain('Well, come back and see me when you do.');
        await give('rs:coins', 99_005);
        await talkTo(npcs.eldest, ['Skillcape', '99000 gold! Are you mad?']);
        expect(held('rs:coins')).toBe(99_005);
        // Hitpoints are at 99 too, so the cape is the trimmed one
        expect(await talkTo(npcs.eldest, ['Skillcape', "That's fine."])).toContain('Wear that cape with pride my friend.');
        expect([held('rs:crafting_cape_t'), held('rs:crafting_hood'), held('rs:coins')]).toEqual([1, 2, 5]);
        await talkTo(npcs.eldest, ['Hood']);
        expect(held('rs:crafting_hood')).toBe(3);
    });

    it('has the camel take offence', async () => {
        expect(await talkTo(npcs.camel)).toMatch(/camel/);
        const last = (await player.look()).chat.map(({ text }) => text).pop();
        expect(last).toMatch(/^The camel (tries to stamp|turns its head|spits at you)/);
    });
});
