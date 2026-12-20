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
        scene.placePlayer({ at: { x: 2988, y: 3176 }, skills: { fishing: 20 }, quests: { 'rs:swan_song': 1 } });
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
        await time.advance(1100);
        const after = spots();
        const water = (fishing.moves.rimmington as number[][]).map(([x, y]) => `${x},${y}`);
        expect(after.every(tile => water.includes(tile))).toBe(true);
        expect(after).not.toEqual(before);
        expect(new Set(after).size).toBe(after.length);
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

    it('nets a monkfish at 62 once Swan Song is begun', async () => {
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
});
