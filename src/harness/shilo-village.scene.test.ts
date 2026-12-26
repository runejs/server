import { gameId } from '@engine/config/item-keys';
import { questMap } from '@engine/plugins/loader';
import type { Npc } from '@engine/world/actor/npc';
import { Quest } from '@engine/world/actor/player/quest';
import { SHILO_VILLAGE_QUEST } from '@plugins/travel/shilo-village';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { listen } from './util/listen';

/**
 * A stay in Shilo Village: in by Hajedy's cart, a night at the inn, an hour at the furnace, and out by every way there is,
 * the last of them free, so that nobody is stranded.
 */
describe('a stay in Shilo Village', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => `${self().position.x},${self().position.y},${self().position.level}`;
    const held = (key: string) => self().inventory.amount(gameId(key));
    const coins = () => held('rs:coins');

    /** Each where the world has them. */
    const SPAWNS: [string, string, number, number, number][] = [
        ['hajedy', 'rs:hajedy', 2779, 3211, 0],
        ['vigroy', 'rs:vigroy', 2834, 2954, 0],
        ['kaleb', 'rs:kaleb_paramaya', 2863, 2997, 1],
        ['yohnus', 'rs:yohnus', 2857, 2963, 0],
        ['seravel', 'rs:seravel', 2870, 2974, 1],
        ['yanni', 'rs:yanni_salika', 2835, 2985, 0],
        ['shanks', 'rs:captain_shanks', 2763, 2961, 1],
    ];

    const go = async (x: number, y: number, level = 0): Promise<void> => {
        self().teleport(self().position.copy().setX(x).setY(y).setLevel(level));
        await time.advance(3);
    };
    const talkTo = async (npc: Npc, choices: string[] = []): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        return talkThrough(player, time, choices, 120);
    };
    const use = async (id: number, option: string, choices: string[] = [], ticks = 40): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const { x, y } = self().position;
        const [nearest] = (await player.look(20)).entities
            .filter(entity => entity.type === 'object' && entity.id === id)
            .sort((a, b) => Math.hypot(a.at.x - x, a.at.y - y) - Math.hypot(b.at.x - x, b.at.y - y));
        await clickInView(player, time, nearest.ref, option);
        return talkThrough(player, time, choices, ticks);
    };
    const arrive = async (tile: string, ticks: number): Promise<void> => {
        for (let tick = 0; tick < ticks && at() !== tile; tick++) {
            await time.advance(1);
        }
        expect(at()).toBe(tile);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 133 });
        for (const [name, key, x, y, level] of SPAWNS) {
            npcs[name] = await scene.spawnNpc(key, { x, y, level }, 'SOUTH');
        }
        scene.placePlayer({ at: { x: 2780, y: 3212 }, inventory: [{ itemId: gameId('rs:coins'), amount: 1000 }] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("takes a player in on Hajedy's cart, for a twentieth of their coins", async () => {
        const said = await talkTo(npcs.hajedy, ["Yes please, I'd like to go to Shilo Village."]);
        expect(said).toContain('It will cost 50 gold coins. Is that Ok?');
        expect(said).toContain('You hand Hajedy 50 gold coins.');
        expect(at()).toBe('2834,2951,0');
        expect(coins()).toBe(950);
    });

    it('lets nobody up to the dormitory without a ticket, and takes one for a night', async () => {
        await go(2862, 2995, 1);
        expect(await use(2268, 'Climb-up')).toContain('You can buy a ticket to the dormitory from me.');
        expect(await talkTo(npcs.kaleb, ['Buy a nights rest: 35 Gold'])).toContain('Very good sir!');
        expect([held('rs:paramaya_ticket'), coins()]).toEqual([1, 915]);
        await use(2268, 'Climb-up');
        await arrive('2861,2995,2', 10);
        expect(held('rs:paramaya_ticket')).toBe(0);
        await use(2269, 'Climb-down', [], 6);
        await arrive('2861,2995,1', 10);
    });

    it('opens the smithy for 20 coins, by its door or by Yohnus, and lets the player out for nothing', async () => {
        await go(2856, 2961);
        expect(await use(2266, 'Open', ['Use Furnace - 20 Gold'])).toContain('Thanks Bwana! Enjoy the facilities!');
        await arrive('2856,2964,0', 10);
        expect(coins()).toBe(895);
        // The furnace is a furnace
        expect((await player.look(10)).entities.some(({ name, options }) => name === 'Furnace' && options.length > 0)).toBe(true);
        await time.advance(4);
        await use(2266, 'Open', [], 8);
        await arrive('2856,2963,0', 10);
        expect(coins()).toBe(895);
        await time.advance(4);
        expect(await talkTo(npcs.yohnus, ['No thanks!'])).toContain('Very well Bwana, have a nice day.');
    });

    it('has Yanni look for antiques and buy one', async () => {
        await go(2835, 2982);
        expect(await talkTo(npcs.yanni, ['Yes please!'])).toContain('you have nothing I am interested in.');
        self().giveItem(gameId('rs:bone_key'));
        expect(await talkTo(npcs.yanni, ['Yes please!'])).toContain("I'll give you 100 Gold for the Bone Key.");
        await player.openTab(3);
        await player.click(`item:${self().inventory.findIndex(gameId('rs:bone_key'))}`, 'Use');
        await time.advance(1);
        await clickInView(player, time, `npc:${npcs.yanni.worldIndex}`, 'Use');
        expect(await talkThrough(player, time)).toContain("That's a great bone key.");
        await time.advance(1);
        expect([held('rs:bone_key'), coins()]).toEqual([0, 995]);
    });

    it("goes back to Brimhaven on Vigroy's cart, called over from the cart itself", async () => {
        await go(2834, 2951);
        const said = await use(2265, 'Board', ["Yes please, I'd like to go to Brimhaven."], 60);
        expect(said).toContain('A nearby man walks over to you.');
        expect(said).toContain('It will cost 49 gold coins.');
        expect(at()).toBe('2776,3214,0');
        expect(coins()).toBe(946);
    });

    it("sails to Port Khazard on Seravel's ticket, and to Port Sarim on the captain's own", async () => {
        await go(2870, 2973, 1);
        expect(await talkTo(npcs.seravel, ['Yes, that sounds great!'])).toContain('nice doing business with you.');
        expect([held('rs:ship_ticket'), coins()]).toEqual([1, 921]);
        await go(2763, 2959, 1);
        await talkTo(npcs.shanks, ['Khazard Port please.']);
        await arrive('2680,3150,0', 20);
        expect(await talkThrough(player, time)).toContain('You arrive safely in the quiet fishing port of Khazard.');
        expect(held('rs:ship_ticket')).toBe(0);

        await go(2763, 2959, 1);
        const said = await talkTo(npcs.shanks, ["Yes, I'll buy a ticket for the ship.", 'Port Sarim please.']);
        const price = Number(/Buy a ticket for (\d+) gold pieces\./.exec(said)![1]);
        expect(price).toBeGreaterThanOrEqual(26);
        expect(price).toBeLessThanOrEqual(45);
        await arrive('3047,3235,0', 25);
        expect(await talkThrough(player, time)).toContain('The ship arrives in busy Port Sarim.');
        expect(coins()).toBe(921 - price);
    });

    it('lets one without a coin walk out by the gates and over the cart, and back in', async () => {
        // gate_open and iron_door_open, as OSRS records the two (355 t6112, t6117; 1102)
        const [WOODEN, METAL] = [67, 71];
        const heard = listen(time);
        self().inventory.clear();
        await go(2865, 2952);
        await use(2262, 'Open', [], 10);
        await arrive('2868,2952,0', 5);
        await use(2259, 'Open', [], 12);
        await arrive('2875,2952,0', 10);
        expect(heard.splice(0).map(({ id }) => id)).toEqual([WOODEN, METAL]);
        await use(2216, 'Search', [], 12);
        await arrive('2880,2952,0', 10);
        expect((await player.look(0)).chat.slice(-3).map(({ text }) => text)).toEqual([
            'You climb up onto the cart.',
            'You nimbly jump from one side of the cart...',
            '...to the other and climb down again.',
        ]);
        await use(2216, 'Search', ['Yes, I am very nimble and agile!'], 30);
        await arrive('2876,2952,0', 10);
        await use(2259, 'Open', [], 12);
        await arrive('2874,2952,0', 10);
        await use(2262, 'Open', [], 12);
        await arrive('2867,2952,0', 10);
        expect(
            heard
                .splice(0)
                .map(({ id }) => id)
                .slice(-2),
        ).toEqual([METAL, WOODEN]);
        // And the gates stand shut again behind them
        await time.advance(5);
        const gates = (await player.look(12)).entities.filter(({ id }) => [2259, 2260, 2261, 2262].includes(id ?? -1));
        expect(gates).toHaveLength(4);
    });

    it('breaks the Karamjan rum of whoever climbs the cart, but not of one who thinks better of it', async () => {
        const said = jest.spyOn(self(), 'sendMessage');
        const broken = () => said.mock.calls.filter(([line]) => line === 'Your Karamjan rum gets broken and spilled.').length;
        self().inventory.clear();
        self().giveItem(gameId('rs:karamjan_rum'));
        self().giveItem(gameId('rs:karamjan_rum'));
        await go(2880, 2952);
        await use(2216, 'Search', ['No, I am happy where I am thanks!'], 30);
        expect([held('rs:karamjan_rum'), broken()]).toEqual([2, 0]);
        await use(2216, 'Search', ['Yes, I am very nimble and agile!'], 30);
        await arrive('2876,2952,0', 10);
        // All of it, with one line
        expect([held('rs:karamjan_rum'), broken()]).toEqual([0, 1]);
        // And on the way out alike
        self().giveItem(gameId('rs:karamjan_rum'));
        await use(2216, 'Search', [], 12);
        await arrive('2880,2952,0', 10);
        expect([held('rs:karamjan_rum'), broken()]).toEqual([0, 2]);
        said.mockRestore();
    });
});

/** What Shilo Village's quest will lock, from the day it is registered: everything, until it is done. */
describe('Shilo Village once its quest exists', () => {
    const AT = { x: 3222, y: 3218 };
    const VILLAGERS = {
        hajedy: ['rs:hajedy', 'too many people got killed.'],
        vigroy: ['rs:vigroy', 'This place is swarming with zombies.'],
        kaleb: ['rs:kaleb_paramaya', 'the place is infested with zombies.'],
        obli: ['rs:obli', 'the place is infested with zombies.'],
        shanks: ['rs:captain_shanks', 'this ship is in a terrible state.'],
    };
    const TILES = [
        [-3, 2],
        [3, 2],
        [-3, -2],
        [3, -2],
        [-2, 4],
    ];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const talkTo = async (npc: Npc): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        return talkThrough(player, time, ['No thanks.']);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 134 });
        questMap[SHILO_VILLAGE_QUEST] = new Quest({
            id: SHILO_VILLAGE_QUEST,
            questTabId: 111,
            name: 'Shilo Village',
            points: 2,
            journalHandler: {},
            onComplete: { questCompleteWidget: { rewardText: [], itemId: gameId('rs:coins'), modelZoom: 200 } },
        });
        for (const [k, [name, [key]]] of Object.entries(VILLAGERS).entries()) {
            const [dx, dy] = TILES[k];
            npcs[name] = await scene.spawnNpc(key, { x: AT.x + dx, y: AT.y + dy }, 'SOUTH');
        }
        scene.placePlayer({ at: AT });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        delete questMap[SHILO_VILLAGE_QUEST];
        await scene.destroy();
    });

    it('has everyone speak of the zombies until it is done', async () => {
        for (const [name, [, words]] of Object.entries(VILLAGERS)) {
            expect(await talkTo(npcs[name])).toContain(words);
        }
    });

    it('keeps the gates shut to those outside', async () => {
        self().teleport(self().position.copy().setX(2876).setY(2952));
        await time.advance(3);
        const gate = (await player.look(12)).entities.find(({ id }) => id === 2259)!;
        await clickInView(player, time, gate.ref, 'Open');
        await time.advance(5);
        expect(self().position.x).toBeGreaterThanOrEqual(2875);
    });

    it('opens it all to one who has done it', async () => {
        self().setQuestProgress(SHILO_VILLAGE_QUEST, 'complete');
        self().teleport(self().position.copy().setX(AT.x).setY(AT.y));
        await time.advance(3);
        await talkThrough(player, time, [], 12);
        expect(await talkTo(npcs.hajedy)).toContain('I am offering a cart ride to Shilo Village');
        expect(await talkTo(npcs.shanks)).toContain('I sail to Khazard Port and to Port Sarim.');
    });
});
