import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import * as fishing from '../../data/config/fishing.json';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { fishAtNearest } from './util/fish-at';

type Water = keyof typeof fishing.moves;

/** The waters whose spots move among the tiles OSRS's recordings have: Rellekka's, the north-east Wilderness's and the members' eels. */
describe('the recorded waters', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const spots = (npcId: number): Npc[] => activeWorld.npcList.filter(npc => npc?.key === `rs:fishing_spot:${npcId}`) as Npc[];

    const put = async (x: number, y: number) => {
        // The swamp and the caves bite meanwhile
        self().skills.setLevel('hitpoints', 99);
        self().teleport(new Position(x, y, 0));
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            const { position } = (await player.look(0)).self;
            if (position.x === x && position.y === y) {
                break;
            }
        }
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 78, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 2631, y: 3690 }, skills: { fishing: 99, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['Net', 1331, 'rs:small_fishing_net', 'You cast out your net...'],
        ['Bait', 1331, 'rs:fishing_rod', 'You cast out your line...'],
        ['Cage', 1332, 'rs:lobster_pot', 'You attempt to catch a Lobster.'],
        ['Harpoon', 1332, 'rs:harpoon', 'You start Harpooning fish.'],
        ['Net', 1333, 'rs:big_fishing_net', 'You cast out your net...'],
        ['Harpoon', 1333, 'rs:harpoon', 'You start Harpooning fish.'],
        ['Cage', 3804, 'rs:lobster_pot', 'You attempt to catch a Lobster.'],
        ['Harpoon', 3804, 'rs:harpoon', 'You start Harpooning fish.'],
    ])('are fished: %s at %d', async (option, npcId, tool, line) => {
        self().inventory.clear();
        self().giveItem(gameId(tool));
        self().giveItem({ itemId: gameId('rs:fishing_bait'), amount: 50 });
        const said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
        const caught = self().skills.fishing.exp;
        // A spot may come up elsewhere on the way to it
        for (let go = 0; go < 3 && self().skills.fishing.exp === caught; go++) {
            const { x, y } = spots(npcId)[0].position;
            await put(x - 1, y);
            await fishAtNearest({ self, player, time, put }, npcId, option);
            for (let tick = 0; tick < 100 && self().skills.fishing.exp === caught; tick++) {
                await time.advance(1);
            }
        }
        expect(self().skills.fishing.exp).toBeGreaterThan(caught);
        expect(said.mock.calls.map(([text]) => text)).toContain(line);
        said.mockRestore();
    });

    it('have a shore by every tile a spot moves to', async () => {
        const waters = fishing.spots.filter(spot => '___unverified' in spot).map(({ moves }) => moves as Water);
        expect(waters).toHaveLength(12);
        const cutOff: string[] = [];
        for (const [x, y] of waters.flatMap(water => fishing.moves[water] as number[][])) {
            await put(x - 1, y);
            const map = await player.map(3);
            const shore = [
                [x + 1, y],
                [x - 1, y],
                [x, y + 1],
                [x, y - 1],
            ].some(([sx, sy]) => {
                // Dry ground, or a dock over the water, which the client's map shows; not where the player has been put themself, which may be water
                const row = map.lines.find(each => each.trim().startsWith(`${sy} `));
                const drawn = row?.trimStart().slice(`${sy} `.length)[sx - (map.self.x - map.radius)];
                return drawn === '.' || !activeWorld.chunkManager.getTile(new Position(sx, sy, 0)).blocked;
            });
            if (!shore) {
                cutOff.push(`${x},${y}`);
            }
        }
        expect(cutOff).toEqual([]);
    });

    it.each([
        ['karambwanji_lake', 1174],
        ['mort_myre_south', 1238],
        ['swamp_caves_west', 2067],
    ] as [Water, number][])('have their spots move about while someone is by: %s', async (water, npcId) => {
        const tiles = (fishing.moves[water] as number[][]).map(([x, y]) => `${x},${y}`);
        const at = () => spots(npcId).map(({ position: { x, y } }) => `${x},${y}`);
        const [{ position }] = spots(npcId);
        await put(position.x - 1, position.y);
        // A lantern, for the caves
        self().giveItem('rs:bullseye_lantern:4550');
        const before = String(at());
        const seen: string[][] = [];
        for (let hundred = 0; hundred < 12; hundred++) {
            self().skills.setLevel('hitpoints', 99);
            await time.advance(100);
            seen.push(at());
        }
        expect(seen.flat().filter(tile => !tiles.includes(tile))).toEqual([]);
        expect(seen.some(each => String(each) !== before)).toBe(true);
        expect(seen.every(each => new Set(each).size === each.length)).toBe(true);
    });
});
