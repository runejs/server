import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { Position } from '@engine/world/position';
import * as fishing from '../../data/config/fishing.json';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

const NET = 303;
const FISHING_ROD = 307;
const BAIT = 313;
const SLIMY_EEL = 3379;
const CAVE_EEL = 5001;
const FROG_SPAWN = 5004;
const LOBSTER_POT = 301;
const HARPOON = 311;
const SHRIMPS = 317;
const ANCHOVIES = 321;
const SARDINE = 327;
const HERRING = 345;
const LOBSTER = 377;

/**
 * Fishing as a player does it: clicking a spot's option with the tool (and bait) for it, at Rimmington's sea spots and
 * Catherby's cage spots, and being told what is missing.
 */
describe('fishing', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (itemId: number) => self().inventory.items.filter(item => item?.itemId === itemId).length;
    const chat = async () => (await player.look(1)).chat.map(line => line.text);
    const dialogueText = async () =>
        Object.values((await player.interfaces()).widgets)
            .flat()
            .map(widget => (widget as { text?: string }).text ?? '')
            .join(' ');

    const put = async (x: number, y: number) => {
        self().teleport(new Position(x, y, 0));
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            const seen = (await player.look(0)).self;
            if (seen.position.x === x && seen.position.y === y) {
                break;
            }
        }
        await time.advance(2);
    };

    const give = (...items: number[]) => {
        self().inventory.clear();
        for (const item of items) {
            self().giveItem(item);
        }
    };

    /**
     * Puts the player on a shore tile beside the nearest fishing spot of `npcId`, square on, and clicks its option
     * there, or uses an item on it (`use <item id>`). (Routing from further off to a spot only a corner away is the engine's to fix; this scene tests fishing.)
     */
    const fishAt = async (npcId: number, option: string) => {
        const here = self().position;
        const spot = (await player.look(12)).entities
            .filter(entity => entity.type === 'npc' && entity.id === npcId)
            .sort((a, b) => Math.hypot(a.at.x - here.x, a.at.y - here.y) - Math.hypot(b.at.x - here.x, b.at.y - here.y))[0];
        if (!spot) {
            throw new Error(`no fishing spot ${npcId} in view from ${here.x},${here.y}`);
        }
        const map = await player.map(8);
        const open = (x: number, y: number) => {
            const row = map.lines.find(line => line.trim().startsWith(`${y} `));
            const column = x - (map.self.x - map.radius);
            return row !== undefined && ['.', '@'].includes(row.trimStart().slice(`${y} `.length)[column]);
        };
        const beside = [
            [spot.at.x + 1, spot.at.y],
            [spot.at.x - 1, spot.at.y],
            [spot.at.x, spot.at.y + 1],
            [spot.at.x, spot.at.y - 1],
        ].find(([x, y]) => open(x, y));
        if (!beside) {
            throw new Error(`no shore beside the spot at ${spot.at.x},${spot.at.y}`);
        }
        await put(beside[0], beside[1]);
        const again = (await player.look(4)).entities.find(
            entity => entity.type === 'npc' && entity.id === npcId && entity.at.x === spot.at.x && entity.at.y === spot.at.y,
        )!;
        if (option.startsWith('use ')) {
            // Use, then the spot's Use row
            const slot = self().inventory.findIndex(Number(option.slice('use '.length)));
            await player.openTab(3);
            await time.advance(1);
            await player.click(`item:${slot}`, 'Use');
            await time.advance(1);
            const row = (await player.menuFor(again.ref)).menu.find(each => each.option.startsWith('Use'))!;
            await player.click(again.ref, row.option);
            return;
        }
        await clickInView(player, time, again.ref, option);
    };

    const until = async (done: () => boolean, ticks: number) => {
        for (let tick = 0; tick < ticks && !done(); tick++) {
            await time.advance(1);
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 77, leaveOutNpcSpawns: [] });
        // A monkfish spot by Rimmington for the test, the world spawning Piscatoris's only with the 2006 spawns
        await scene.spawnNpc('rs:fishing_spot:3848', { x: 2996, y: 3157 }, 'SOUTH');
        // Likewise a karambwan spot and a Mort Myre eel spot, by the same water
        await scene.spawnNpc('rs:fishing_spot:1176', { x: 2996, y: 3155 }, 'SOUTH');
        await scene.spawnNpc('rs:fishing_spot:1236', { x: 2996, y: 3156 }, 'SOUTH');
        // And one of the Lumbridge Swamp Caves
        await scene.spawnNpc('rs:fishing_spot:2067', { x: 2996, y: 3158 }, 'SOUTH');
        await scene.spawnNpc('rs:master_fisher', { x: 2990, y: 3176 }, 'SOUTH');
        // A Lava Maze lava loc on open ground, where the test can stand by it
        scene.spawnObject({ id: 2630, at: { x: 3219, y: 3219 } });
        scene.placePlayer({
            at: { x: 2988, y: 3176 },
            skills: { fishing: 20 },
            quests: { 'rs:swan_song': 'complete', 'rs:tai_bwo_wannai_trio': 'complete' },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('nets shrimps and anchovies at Rimmington', async () => {
        give(NET);
        await put(2988, 3176);
        await fishAt(325, 'Net');
        await until(() => count(SHRIMPS) + count(ANCHOVIES) >= 2, 120);
        expect(count(SHRIMPS) + count(ANCHOVIES)).toBeGreaterThanOrEqual(2);
        expect(await chat()).toContain('You cast out your net...');
        expect(self().skills.fishing.exp).toBeGreaterThan(0);
    });

    it('baits sardines and herring with a rod, using a bait a fish', async () => {
        give(FISHING_ROD);
        self().giveItem({ itemId: BAIT, amount: 20 });
        await put(2988, 3176);
        await fishAt(325, 'Bait');
        await until(() => count(SARDINE) + count(HERRING) >= 2, 120);
        const caught = count(SARDINE) + count(HERRING);
        expect(caught).toBeGreaterThanOrEqual(2);
        const bait = self().inventory.items.find(item => item?.itemId === BAIT)?.amount ?? 0;
        // A bait went with each fish; one more may have gone with a catch made since
        expect(bait).toBeLessThanOrEqual(20 - caught);
        expect(await chat()).toEqual(expect.arrayContaining(['You cast out your line...', 'You attempt to catch a fish.']));
    });

    it('will not bait without bait', async () => {
        give(FISHING_ROD);
        await put(2988, 3176);
        await fishAt(325, 'Bait');
        await time.advance(3);
        expect(await dialogueText()).toContain("You don't have any fishing bait left.");
        expect(count(SARDINE) + count(HERRING)).toBe(0);
    });

    it('will not cage lobsters under level 40', async () => {
        give(LOBSTER_POT);
        await put(2852, 3430);
        await fishAt(321, 'Cage');
        await time.advance(3);
        expect(await dialogueText()).toContain('You need at least 40 Fishing to catch Lobsters.');
    });

    it('cages lobsters at Catherby at 40', async () => {
        self().skills.setLevel('fishing', 99);
        give(LOBSTER_POT);
        await put(2852, 3430);
        await fishAt(321, 'Cage');
        await until(() => count(LOBSTER) >= 1, 150);
        expect(count(LOBSTER)).toBeGreaterThanOrEqual(1);
        expect(await chat()).toEqual(expect.arrayContaining(['You attempt to catch a Lobster.', 'You catch a lobster.']));
    });

    it("moves Rimmington's spots along their stretch of water while someone is by", async () => {
        await put(2988, 3176);
        const spots = () =>
            activeWorld.npcList.filter(npc => npc?.key === 'rs:fishing_spot:325').map(npc => `${npc!.position.x},${npc!.position.y}`);
        const before = spots();
        // Looked at along the way: over so long a spot may well be back where it began
        const seen: string[][] = [];
        for (let hundred = 0; hundred < 11; hundred++) {
            await time.advance(100);
            seen.push(spots());
        }
        const water = (fishing.moves.rimmington as number[][]).map(([x, y]) => `${x},${y}`);
        expect(seen.flat().every(tile => water.includes(tile))).toBe(true);
        expect(seen.map(String).filter(tiles => tiles !== String(before))).not.toEqual([]);
        expect(seen.every(tiles => new Set(tiles).size === tiles.length)).toBe(true);
    });

    it('fishes with a net used on the spot', async () => {
        give(NET);
        await fishAt(325, `use ${NET}`);
        await until(() => count(SHRIMPS) + count(ANCHOVIES) >= 1, 90);
        expect(count(SHRIMPS) + count(ANCHOVIES)).toBeGreaterThanOrEqual(1);
    });

    it('says a harpoon is no use at a net and bait spot', async () => {
        give(HARPOON);
        await fishAt(325, `use ${HARPOON}`);
        await time.advance(3);
        expect(await dialogueText()).toContain("There aren't any fish suitable for Harpooning here.");
    });

    it('nets a monkfish at 62 once Swan Song is done', async () => {
        self().skills.setLevel('fishing', 99);
        give(NET);
        await put(2998, 3157);
        await fishAt(3848, 'Net');
        await until(() => count(gameId('rs:raw_monkfish')) >= 1, 120);
        expect(count(gameId('rs:raw_monkfish'))).toBeGreaterThanOrEqual(1);
    });

    it('opens a casket and an oyster from the big net', async () => {
        give(gameId('rs:casket'), gameId('rs:oyster'));
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId('rs:casket'))}`, 'Open');
        await time.advance(2);
        await player.click(`item:${self().inventory.findIndex(gameId('rs:oyster'))}`, 'Open');
        await time.advance(2);
        expect(count(gameId('rs:casket'))).toBe(0);
        expect(count(gameId('rs:oyster'))).toBe(0);
        expect(count(gameId('rs:oyster_pearl')) + count(gameId('rs:empty_oyster'))).toBe(1);
        expect(self().inventory.items.filter(Boolean).length).toBe(2);
    });

    it('tells a fisher under 68 the guild is for the top fishers', async () => {
        self().skills.setLevel('fishing', 20);
        await put(2988, 3176);
        const fisher = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.id === 308)!;
        await clickInView(player, time, fisher.ref, 'Talk-to');
        await until(() => false, 4);
        expect(await dialogueText()).toContain("Hello, I'm afraid only the top fishers are allowed to use our premier fishing facilities.");
        self().interfaceState.closeAllSlots();
    });

    it('spends the loaded vessel on one try at a karambwan spot, and reloads it with karambwanji', async () => {
        self().skills.setLevel('fishing', 99);
        give(3159, 3150);
        await put(2998, 3155);
        await fishAt(1176, 'Fish');
        await until(() => count(3157) === 1, 30);
        // One try: the vessel comes back empty, caught or snatched (105 XP for a catch, 2006)
        expect(count(3159)).toBe(0);
        expect(count(3157)).toBe(1);
        const lines = await chat();
        expect(lines).toContain('You lower the Karambwan vessel.');
        expect(
            count(3142) === 1
                ? lines.includes('You catch a Karambwan!')
                : lines.includes('A Karambwan deftly snatches the Karambwanji from your vessel!'),
        ).toBe(true);
        // Karambwanji on the empty vessel loads it again
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(3150)}`, 'Use');
        await time.advance(1);
        const target = `item:${self().inventory.findIndex(3157)}`;
        await player.click(target, (await player.menuFor(target)).menu.find(each => each.option.startsWith('Use'))!.option);
        await time.advance(2);
        expect(count(3159)).toBe(1);
        expect(count(3150)).toBe(0);
    });

    it('baits slimy eels at a Mort Myre spot', async () => {
        give(FISHING_ROD, BAIT);
        self().inventory.set(self().inventory.findIndex(BAIT), { itemId: BAIT, amount: 50 });
        await put(2998, 3156);
        await fishAt(1236, 'Bait');
        await until(() => count(3379) >= 1, 120);
        expect(count(3379)).toBeGreaterThanOrEqual(1);
        expect(await chat()).toContain('You catch a slimy swamp eel.');
    });

    /** A level of the player's own: one only lifted sinks back a point a minute, and out of reach of the fish. */
    const ownLevel = (level: number): void => {
        const { skills } = self();
        skills.setExp('fishing', skills.getExpForLevel(level));
        skills.setLevel('fishing', level);
    };

    it('nets frog spawn and baits both eels at a Lumbridge Swamp Caves spot', async () => {
        const { fishing } = self().skills;
        ownLevel(33);
        give(303);
        await put(2998, 3158);
        const before = fishing.exp;
        await fishAt(2067, 'Net');
        await until(() => count(FROG_SPAWN) >= 1, 200);
        expect(count(FROG_SPAWN)).toBe(1);
        expect(fishing.exp - before).toBeCloseTo(75);

        // Under 38 only the slimy eel bites
        ownLevel(37);
        give(FISHING_ROD, BAIT);
        self().inventory.set(self().inventory.findIndex(BAIT), { itemId: BAIT, amount: 50 });
        await fishAt(2067, 'Bait');
        await until(() => count(SLIMY_EEL) >= 2, 200);
        expect(count(SLIMY_EEL)).toBeGreaterThanOrEqual(2);
        expect(count(CAVE_EEL)).toBe(0);

        // At 38 both do
        ownLevel(38);
        await until(() => count(CAVE_EEL) >= 1, 200);
        expect(count(CAVE_EEL)).toBe(1);
        expect(await chat()).toContain('You catch a cave eel.');
    });

    it("baits lava eels at the lava loc, as at Taverley's spot", async () => {
        self().skills.setLevel('fishing', 99);
        give(1585, BAIT);
        self().inventory.set(self().inventory.findIndex(BAIT), { itemId: BAIT, amount: 50 });
        await put(3221, 3219);
        await clickInView(player, time, 'object:2630@3219,3219', 'Bait');
        await until(() => count(2148) >= 1, 120);
        expect(count(2148)).toBeGreaterThanOrEqual(1);
    });
});
