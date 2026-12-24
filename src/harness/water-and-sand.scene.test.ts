import { gameId } from '@engine/config/item-keys';
import { reachesObject } from '@engine/world/map/reach';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

const TAP_FILL = 2609;
const WELL_FILL = 2615;
const SAND_BUCKET = 2584;
const FILL_WITH_SAND = 895;
const FILL_WITH_WATER = 832;

type Place = [where: string, id: number, x: number, y: number, name: string];

/** The free towns' sinks, fountains and pumps, one of each kind there is, by id and tile (the May 2006 maps, our cache). */
const SOURCES: Place[] = [
    ["Lumbridge castle's kitchen", 14868, 3205, 3215, 'sink'],
    ["Lumbridge castle's yard", 879, 3221, 3210, 'fountain'],
    ["Fred's farmhouse", 12974, 3189, 3270, 'sink'],
    ["Varrock's square", 879, 3238, 3434, 'fountain'],
    ["Varrock palace's kitchen", 874, 3224, 3494, 'sink'],
    ["Port Sarim's food shop", 874, 3026, 3259, 'sink'],
    ['Rimmington', 9684, 2966, 3209, 'sink'],
    ['Falador', 11661, 2947, 3382, 'waterpump'],
    ["Falador's mine side", 873, 3051, 3347, 'sink'],
    ['Edgeville', 12279, 3077, 3489, 'sink'],
    ['Al Kharid', 879, 3292, 3172, 'fountain'],
];
const WELLS: Place[] = [
    ['Edgeville', 884, 3084, 3502, 'well'],
    ['Varrock', 884, 3270, 3406, 'well'],
    ['Al Kharid', 878, 3293, 3183, 'well'],
    ['Falador', 11793, 2985, 3314, 'well'],
];

describe('water and sand', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) => self().inventory.amount(gameId(key));
    const chat = async () => (await player.look(0)).chat.map(line => line.text);

    const give = (...keys: string[]) => {
        self().inventory.clear();
        keys.forEach(key => self().giveItem(gameId(key)));
    };

    /** Stands the player on a tile the object can be used from: on its open side, not behind the wall it stands against. */
    const goBeside = async (id: number, x: number, y: number, level = 0) => {
        const at = new Position(x, y, level);
        // Brings the ground around it into the world, and to the client
        self().teleport(new Position(x + 1, y + 1, level));
        await time.advance(2);
        const { object } = scene.world.findObjectAtLocation(self(), id, at);
        const flags = (tileX: number, tileY: number) => self().pathfinding.tileFlags(tileX, tileY, level);
        const around: Position[] = [];
        for (let dx = -3; dx <= 3; dx++) {
            for (let dy = -3; dy <= 3; dy++) {
                around.push(new Position(x + dx, y + dy, level));
            }
        }
        const spot = around.find(tile => canStandAt(self().instance, tile) && reachesObject(flags, tile, object!));
        if (!spot) {
            throw new Error(`object ${id} at ${x},${y} can be used from nowhere`);
        }
        self().teleport(spot);
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            const { position } = (await player.look(0)).self;
            if (position.x === spot.x && position.y === spot.y) {
                break;
            }
        }
        await time.advance(2);
    };

    /** Use on the item, then the object's Use row, turning the camera until the object is in view. */
    const useOn = async (key: string, id: number, x: number, y: number) => {
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const ref = `object:${id}@${x},${y}`;
        for (let turn = 0; turn < 16; turn++) {
            const row = await player
                .menuFor(ref)
                .then(
                    ({ menu }) =>
                        menu.find(each => each.option.startsWith('Use') && each.option.includes('->')) ??
                        menu.find(each => each.option.startsWith('Use')),
                )
                .catch(() => undefined);
            if (row) {
                await player.click(ref, row.option);
                return;
            }
            await player.camera(turn % 4 === 3 ? 'up' : 'left', 40);
        }
        throw new Error(`object ${id} at ${x},${y} never came into view`);
    };

    const until = async (done: () => boolean, ticks: number) => {
        for (let tick = 0; tick < ticks && !done(); tick++) {
            await time.advance(1);
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 111 });
        // A sandpit on open ground: the maps' own are on members' islands
        scene.spawnObject({ id: 2645, at: { x: 3222, y: 3224 } });
        scene.placePlayer({ at: { x: 3222, y: 3221 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('fills one bucket a use at a sandpit, into the first free slot', async () => {
        give('rs:vial', 'rs:bucket', 'rs:bucket', 'rs:bucket');
        self().removeItem(0);
        const animation = jest.spyOn(self(), 'playAnimation');
        const sound = jest.spyOn(self().outgoingPackets, 'playSound');
        try {
            await useOn('rs:bucket', 2645, 3222, 3224);
            await until(() => count('rs:bucket_of_sand') > 0, 14);
            // Time enough for the others, had they followed
            await time.advance(6);
            expect(sound.mock.calls.filter(([id]) => id === SAND_BUCKET)).toHaveLength(1);
            expect(animation.mock.calls.filter(([id]) => id === FILL_WITH_SAND)).toHaveLength(1);
        } finally {
            animation.mockRestore();
            sound.mockRestore();
        }
        const held = self()
            .inventory.items.slice(0, 4)
            .map(item => item?.itemId ?? null);
        expect(held).toEqual([gameId('rs:bucket_of_sand'), null, gameId('rs:bucket'), gameId('rs:bucket')]);
        expect(await chat()).toContain('You fill the bucket with sand.');
    });

    it.each(SOURCES)('%s: fills a vial (object %i)', async (_where, id, x, y, name) => {
        give('rs:vial');
        await goBeside(id, x, y);
        const sound = jest.spyOn(self().outgoingPackets, 'playSound');
        try {
            await useOn('rs:vial', id, x, y);
            await until(() => count('rs:vial:water') > 0, 12);
            expect(sound.mock.calls.map(([each]) => each)).toContain(TAP_FILL);
        } finally {
            sound.mockRestore();
        }
        expect(count('rs:vial:water')).toBe(1);
        expect(await chat()).toContain(`You fill the vial from the ${name}.`);
    });

    describe('several held', () => {
        const [, id, x, y] = SOURCES[1];
        /** The ticks, from the first, at which the player bends to the water while `during` goes on. */
        const bends = async (during: () => Promise<void>): Promise<number[]> => {
            const ticks: number[] = [];
            const animation = jest.spyOn(self(), 'playAnimation').mockImplementation(played => {
                if (played === FILL_WITH_WATER) {
                    ticks.push(scene.world.currentTick);
                }
            });
            try {
                await during();
            } finally {
                animation.mockRestore();
            }
            return ticks.map(tick => tick - ticks[0]);
        };

        it('fills every vial at one use, one a tick, with one line', async () => {
            await goBeside(id, x, y);
            give('rs:vial', 'rs:bucket', 'rs:vial', 'rs:vial', 'rs:vial', 'rs:vial');
            const told = jest.spyOn(self(), 'sendMessage');
            const ticks = await bends(async () => {
                await useOn('rs:vial', id, x, y);
                await until(() => count('rs:vial') === 0, 16);
                await time.advance(3);
            });
            expect([count('rs:vial'), count('rs:vial:water'), count('rs:bucket')]).toEqual([0, 5, 1]);
            expect(ticks).toEqual([0, 1, 2, 3, 4]);
            const lines = told.mock.calls.map(([line]) => line);
            told.mockRestore();
            expect(lines).toEqual(['You fill the vial from the fountain.']);
            expect(await chat()).toContain('You fill the vial from the fountain.');
        });

        it('stops filling vials when the player walks away', async () => {
            await goBeside(id, x, y);
            give(...Array(20).fill('rs:vial'));
            await useOn('rs:vial', id, x, y);
            await until(() => count('rs:vial:water') >= 3, 12);
            const { position } = self();
            await player.walkTo(position.x, position.y + 2);
            await time.advance(3);
            const filled = count('rs:vial:water');
            expect(filled).toBeLessThan(20);
            await time.advance(4);
            expect(count('rs:vial:water')).toBe(filled);
        });

        it('fills one bucket a use, into the first free slot', async () => {
            await goBeside(id, x, y);
            give('rs:vial', 'rs:vial', 'rs:bucket', 'rs:bucket');
            self().removeItem(0);
            await useOn('rs:bucket', id, x, y);
            await until(() => count('rs:bucket_of_water') > 0, 12);
            await time.advance(4);
            const held = self()
                .inventory.items.slice(0, 4)
                .map(item => item?.itemId ?? null);
            expect(held).toEqual([gameId('rs:bucket_of_water'), gameId('rs:vial'), null, gameId('rs:bucket')]);
        });
    });

    it.each(WELLS)('%s: fills a bucket at the well (object %i), not a jug', async (_where, id, x, y) => {
        give('rs:bucket', 'rs:jug');
        await goBeside(id, x, y);
        const sound = jest.spyOn(self().outgoingPackets, 'playSound');
        try {
            await useOn('rs:bucket', id, x, y);
            await until(() => count('rs:bucket_of_water') > 0, 12);
            expect(sound.mock.calls.map(([each]) => each)).toContain(WELL_FILL);
        } finally {
            sound.mockRestore();
        }
        expect(count('rs:bucket_of_water')).toBe(1);
        expect(await chat()).toContain('You fill the bucket from the well.');
        await time.advance(2);
        await useOn('rs:jug', id, x, y);
        await time.advance(4);
        expect([count('rs:jug'), count('rs:jug_of_water')]).toEqual([1, 0]);
        expect(await chat()).toContain('Nothing interesting happens.');
    });

    it('fills a bowl, a jug and a fishbowl at a sink, pours from one to another, and empties a bowl and a vial', async () => {
        const [, id, x, y] = SOURCES[0];
        await goBeside(id, x, y);
        for (const [empty, full] of [
            ['rs:bowl', 'rs:bowl_of_water'],
            ['rs:jug', 'rs:jug_of_water'],
            ['rs:fishbowl', 'rs:fishbowl:6668'],
        ]) {
            give(empty);
            await useOn(empty, id, x, y);
            await until(() => count(full) > 0, 12);
            expect(count(full)).toBe(1);
        }

        give('rs:jug_of_water', 'rs:bowl');
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId('rs:jug_of_water'))}`, 'Use');
        await time.advance(1);
        const bowl = `item:${self().inventory.findIndex(gameId('rs:bowl'))}`;
        await player.click(bowl, (await player.menuFor(bowl)).menu.find(each => each.option.startsWith('Use'))!.option);
        await time.advance(2);
        expect([count('rs:jug'), count('rs:bowl_of_water')]).toEqual([1, 1]);

        self().giveItem(gameId('rs:vial:water'));
        await time.advance(1);
        for (const [full, empty] of [
            ['rs:bowl_of_water', 'rs:bowl'],
            ['rs:vial:water', 'rs:vial'],
        ]) {
            await player.click(`item:${self().inventory.findIndex(gameId(full))}`, 'Empty');
            await time.advance(2);
            expect([count(full), count(empty)]).toEqual([0, 1]);
            expect(await chat()).toContain(`You empty the contents of the ${empty.slice(3)} on the floor.`);
        }
    });
});
