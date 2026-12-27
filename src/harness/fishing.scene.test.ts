import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { Position } from '@engine/world/position';
import { Lubufu, update } from '@plugins/quests/tai-bwo-wannai-trio/stages';
import * as fishing from '../../data/config/fishing.json';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { fishAtNearest } from './util/fish-at';
import { listen } from './util/listen';
import { trainedTo } from './util/trained-to';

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

    const fishAt = (npcId: number, option: string) => fishAtNearest({ self, player, time, put }, npcId, option);

    const until = async (done: () => boolean, ticks: number) => {
        for (let tick = 0; tick < ticks && !done(); tick++) {
            await time.advance(1);
        }
    };

    /** A spot of another water, here for the test: given this one tile to move among, it stays. */
    const still = async (key: string, water: keyof typeof fishing.moves, at: { x: number; y: number }) => {
        const here = jest.replaceProperty(fishing.moves, water, [[at.x, at.y, 0]]);
        await scene.spawnNpc(key, at, 'SOUTH');
        here.restore();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 77, leaveOutNpcSpawns: [] });
        // A monkfish spot by Rimmington for the test, the world spawning Piscatoris's only with the 2006 spawns
        await still('rs:fishing_spot:3848', 'piscatoris', { x: 2996, y: 3157 });
        // Likewise a karambwan spot and a Mort Myre eel spot, by the same water
        await scene.spawnNpc('rs:fishing_spot:1176', { x: 2996, y: 3155 }, 'SOUTH');
        await still('rs:fishing_spot:1236', 'mort_myre_east', { x: 2996, y: 3156 });
        // And one of the Lumbridge Swamp Caves
        await still('rs:fishing_spot:2067', 'swamp_caves_west', { x: 2996, y: 3158 });
        await scene.spawnNpc('rs:master_fisher', { x: 2990, y: 3176 }, 'SOUTH');
        // A Lava Maze lava loc on open ground, where the test can stand by it
        scene.spawnObject({ id: 2630, at: { x: 3219, y: 3219 } });
        // And one of the fishing spots by Baxtorian Falls
        scene.spawnObject({ id: 2027, at: { x: 3219, y: 3215 } });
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

    it('says so when the pack is full, with the sound of a wrong answer', async () => {
        give(NET);
        while (self().inventory.hasSpace()) {
            self().giveItem(SHRIMPS);
        }
        await put(2988, 3176);
        const heard = listen(time);
        await fishAt(325, 'Net');
        await time.advance(3);
        expect(await dialogueText()).toContain("You can't carry any more fish.");
        expect(heard.map(({ id }) => id)).toEqual([2277]);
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
        trainedTo(self(), 'fishing', 99);
        give(LOBSTER_POT);
        await put(2852, 3430);
        await fishAt(321, 'Cage');
        await until(() => count(LOBSTER) >= 1, 150);
        expect(count(LOBSTER)).toBeGreaterThanOrEqual(1);
        expect(await chat()).toEqual(expect.arrayContaining(['You attempt to catch a Lobster.', 'You catch a lobster.']));
    });

    it("moves Rimmington's spots along their stretch of water while someone is by, each heard as it goes by whoever is near", async () => {
        await put(2988, 3176);
        const NEAR = 5;
        const spots = () =>
            activeWorld.npcList.filter(npc => npc?.key === 'rs:fishing_spot:325').map(npc => `${npc!.position.x},${npc!.position.y}`);
        const isNear = (tile: string) => {
            const [x, y] = tile.split(',').map(Number);
            return Math.max(Math.abs(x - self().position.x), Math.abs(y - self().position.y)) <= NEAR;
        };
        const before = spots();
        // Looked at in every tick: over so long a spot may well be back where it began
        const seen = [before];
        for (let tick = 0; tick < 1100; tick++) {
            const { observations } = await time.advance(1);
            seen.push(spots());
            const [was, is] = seen.slice(-2);
            const gone = was.filter((tile, spot) => tile !== is[spot] && isNear(tile));
            const splashes = observations.filter(({ type, soundId }) => type === 'message.PlaySoundAtPosition' && Number(soundId) === 2601);
            expect([tick, splashes.length]).toEqual([tick, 2 * gone.length]);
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

    it('has nothing for a fly rod at a net and bait spot, and no box about it', async () => {
        const rod = gameId('rs:fly_fishing_rod');
        give(rod);
        await time.advance(1);
        await fishAt(325, `use ${rod}`);
        await time.advance(3);
        expect(await chat()).toContain('Nothing interesting happens.');
        expect(await dialogueText()).not.toContain('You should use this rod to catch freshwater fish.');
    });

    it('nets a monkfish at 62 once Swan Song is done', async () => {
        trainedTo(self(), 'fishing', 99);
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
        const sounds = jest.spyOn(self(), 'playSound');
        await player.click(`item:${self().inventory.findIndex(gameId('rs:casket'))}`, 'Open');
        await time.advance(2);
        // The find in a box, and one sound
        expect(await dialogueText()).toContain('You open the casket. Inside you find');
        expect(sounds.mock.calls.map(([sound]) => sound)).toEqual(['rs:sound/chest_open']);
        sounds.mockRestore();
        await player.click(`item:${self().inventory.findIndex(gameId('rs:oyster'))}`, 'Open');
        await time.advance(2);
        expect(count(gameId('rs:casket'))).toBe(0);
        expect(count(gameId('rs:oyster'))).toBe(0);
        expect(count(gameId('rs:oyster_pearl')) + count(gameId('rs:empty_oyster'))).toBe(1);
        expect(self().inventory.items.filter(Boolean).length).toBe(2);
    });

    it('tells a fisher under 68 the guild is for the top fishers', async () => {
        trainedTo(self(), 'fishing', 20);
        await put(2988, 3176);
        const fisher = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.id === 308)!;
        await clickInView(player, time, fisher.ref, 'Talk-to');
        await until(() => false, 4);
        expect(await dialogueText()).toContain("Hello, I'm afraid only the top fishers are allowed to use our premier fishing facilities.");
        self().interfaceState.closeAllSlots();
    });

    it('spends the loaded vessel on one try at a karambwan spot, and reloads it with karambwanji', async () => {
        trainedTo(self(), 'fishing', 99);
        give(3159, 3150);
        await put(2998, 3155);
        // Not for whoever has never learnt it of Lubufu
        await fishAt(1176, 'Fish');
        await until(() => false, 4);
        expect(await dialogueText()).toContain("You don't even know how to use the vessel!");
        expect(count(3159)).toBe(1);
        self().interfaceState.closeAllSlots();
        update(self(), { lubufu: Lubufu.done });
        await time.advance(1);
        await fishAt(1176, 'Fish');
        // The lobster pot's sound, as late into the movement as there
        const lowered = await time.until({ observation: 'message.PlaySound', where: { soundId: 2600, delay: 20 }, maxTicks: 10 });
        expect(lowered.matched).toBe(true);
        expect(lowered.observations).toContainEqual(expect.objectContaining({ type: 'self.animation', id: 1193 }));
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
    it('nets frog spawn and baits both eels at a Lumbridge Swamp Caves spot', async () => {
        const { fishing } = self().skills;
        trainedTo(self(), 'fishing', 33);
        give(303);
        await put(2998, 3158);
        const before = fishing.exp;
        await fishAt(2067, 'Net');
        await until(() => count(FROG_SPAWN) >= 1, 200);
        expect(count(FROG_SPAWN)).toBe(1);
        expect(fishing.exp - before).toBeCloseTo(75);

        // Under 38 only the slimy eel bites
        trainedTo(self(), 'fishing', 37);
        give(FISHING_ROD, BAIT);
        self().inventory.set(self().inventory.findIndex(BAIT), { itemId: BAIT, amount: 50 });
        await fishAt(2067, 'Bait');
        await until(() => count(SLIMY_EEL) >= 2, 200);
        expect(count(SLIMY_EEL)).toBeGreaterThanOrEqual(2);
        expect(count(CAVE_EEL)).toBe(0);

        // At 38 both do
        trainedTo(self(), 'fishing', 38);
        await until(() => count(CAVE_EEL) >= 1, 200);
        expect(count(CAVE_EEL)).toBe(1);
        expect(await chat()).toContain('You catch a cave eel.');
    });

    it("baits lava eels at the lava loc, as at Taverley's spot", async () => {
        trainedTo(self(), 'fishing', 99);
        give(1585, BAIT);
        self().inventory.set(self().inventory.findIndex(BAIT), { itemId: BAIT, amount: 50 });
        await put(3221, 3219);
        await clickInView(player, time, 'object:2630@3219,3219', 'Bait');
        await until(() => count(2148) >= 1, 120);
        expect(count(2148)).toBeGreaterThanOrEqual(1);
    });

    it('burns a net used on lava', async () => {
        give(NET);
        await put(3221, 3219);
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(NET)}`, 'Use');
        await time.advance(1);
        const lava = 'object:2630@3219,3219';
        await player.click(lava, (await player.menuFor(lava)).menu.find(each => each.option.startsWith('Use'))!.option);
        await until(() => count(NET) === 0, 10);
        await time.advance(1);
        expect(count(NET)).toBe(0);
        expect(await dialogueText()).toContain('The net burns up in the lava!');
    });

    it('baits pike at the water by Baxtorian Falls, casting again after some of the tries', async () => {
        // Few enough catches at 40 that the pack never fills
        trainedTo(self(), 'fishing', 40);
        give(FISHING_ROD, BAIT);
        self().inventory.set(self().inventory.findIndex(BAIT), { itemId: BAIT, amount: 50 });
        await put(3221, 3215);
        const animations: { tick: number; id: number }[] = [];
        const played = jest.spyOn(self(), 'playAnimation').mockImplementation(animation => {
            animations.push({ tick: scene.world.currentTick, id: Number(typeof animation === 'number' ? animation : animation?.id) });
        });
        await clickInView(player, time, 'object:2027@3219,3215', 'Bait');
        await until(() => animations.filter(({ id }) => id === 623).length >= 40, 260);
        played.mockRestore();
        self().inventory.clear();
        await time.advance(7);

        // From one try to the next: five ticks, or a cast a tick after the try and six
        const tries = animations.flatMap(({ id }, i) => (id === 623 ? [i] : []));
        const gaps = tries.slice(1).map((at, i) => {
            const from = animations[tries[i]].tick;
            return animations
                .slice(tries[i] + 1, at + 1)
                .map(({ tick, id }) => `${id}+${tick - from}`)
                .join(' ');
        });
        expect(tries.length).toBeGreaterThanOrEqual(40);
        expect([...new Set(gaps)].sort()).toEqual(['622+1 623+6', '623+5']);
        const recasts = gaps.filter(gap => gap.startsWith('622')).length;
        expect(recasts).toBeLessThan(gaps.length / 2);
        expect(await chat()).toContain('You catch a pike.');
    });

    it('baits the lava eels from the corner of their spot', async () => {
        trainedTo(self(), 'fishing', 99);
        give(1585, BAIT);
        self().inventory.set(self().inventory.findIndex(BAIT), { itemId: BAIT, amount: 50 });
        await put(3222, 3218);
        await scene.world.spawnNpc('rs:fishing_spot:800', new Position(3221, 3217, 0), 'SOUTH', 0, self().instance, { respawn: false });
        await time.advance(2);
        const spot = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.id === 800)!;
        await clickInView(player, time, spot.ref, 'Bait');
        await until(() => count(2148) >= 1, 120);
        expect(count(2148)).toBeGreaterThanOrEqual(1);
        expect([self().position.x, self().position.y]).toEqual([3222, 3218]);
    });
});
