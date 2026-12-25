import { findItem } from '@engine/config/config-handler';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { walkOnFoot } from './util/walk-on-foot';

/**
 * Melzar's Maze from its front door to the chest and out again, on foot: each coloured key taken from the creature that stands there with
 * it, each door opened with its own, up to the skeletons, down past them to the cellar, and by its ladder and the exit door back
 * outside. No teleport and no key given: a creature without a way to it, a door that does not open or a ladder that leads nowhere
 * stops it.
 */
describe("Melzar's Maze", () => {
    type Tile = { x: number; y: number };
    const OUTSIDE = { x: 2942, y: 3248, level: 0 };
    const FRONT_DOOR = { x: 2941, y: 3248 };
    const CHEST = { x: 2935, y: 9657 };
    const RUNE_SCIMITAR = 1333;
    const INVENTORY_TAB = 3;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const held = (key: string) => server().inventory.amount(id(key));
    const at = () => [server().position.x, server().position.y, server().position.level];
    const object = async (name: string, { x, y }: Tile, option: string) => {
        const found = (await player.look(15)).entities.find(
            seen => seen.type === 'object' && seen.name === name && seen.at.x === x && seen.at.y === y && seen.options.includes(option),
        );
        if (!found) {
            throw new Error(`No ${name} to ${option} at ${x},${y}, seen from ${at()}.`);
        }
        return found;
    };
    /** Clicks something and waits until the player is where it takes them. */
    const takenTo = async (name: string, where: Tile, option: string, arrived: () => boolean) => {
        await clickInView(player, time, (await object(name, where, option)).ref, option);
        for (let tick = 0; tick < 20 && !arrived(); tick++) {
            await time.advance(1);
        }
        expect({ name, arrived: arrived(), at: at() }).toEqual({ name, arrived: true, at: at() });
        await time.advance(2);
    };
    /** Kills the maze's own bearer of a key, wherever it has wandered, and picks the key up. */
    const takeKeyFrom = async (npcKey: string, key: string) => {
        const bearer = scene.world.findNpcsByKey(npcKey).find(npc => npc.exists)!;
        const ref = `npc:${bearer.worldIndex}`;
        for (let blow = 0; blow < 60 && bearer.exists; blow++) {
            const { x, y } = bearer.position;
            await walkOnFoot(player, time, { x, y }, 2);
            if (bearer.exists) {
                await clickInView(player, time, ref, 'Attack').catch(() => undefined);
                for (let tick = 0; tick < 25 && bearer.exists; tick++) {
                    await time.advance(1);
                }
            }
        }
        expect({ npcKey, killed: !bearer.exists }).toEqual({ npcKey, killed: true });
        await time.advance(2);
        const dropped = (await player.look(8)).groundItems.find(item => item.id === id(key));
        expect({ npcKey, key: dropped?.id }).toEqual({ npcKey, key: id(key) });
        await clickInView(player, time, dropped!.ref, 'Take');
        for (let tick = 0; tick < 12 && held(key) === 0; tick++) {
            await time.advance(1);
        }
        expect(held(key)).toBe(1);
    };
    /** Uses a key on a door, and says whether it was used up. */
    const unlock = async (key: string, name: string, door: Tile, arrived: () => boolean) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id(key))}`, 'Use');
        await time.advance(1);
        const { ref } = await object(name, door, 'Open');
        const row = (await player.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(ref, row.option);
        for (let tick = 0; tick < 12 && !arrived(); tick++) {
            await time.advance(1);
        }
        expect({ name, through: arrived(), at: at() }).toEqual({ name, through: true, at: at() });
        await time.advance(3);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 211, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: OUTSIDE,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99, magic: 70 },
            equipment: { main_hand: RUNE_SCIMITAR },
            inventory: [id('rs:maze_key')],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is entered with the maze key, and past the red door with the giant rat’s', async () => {
        await unlock('rs:maze_key', 'Door', FRONT_DOOR, () => server().position.x === FRONT_DOOR.x - 1);
        await takeKeyFrom('rs:giant_rat:748', 'rs:key:1543');
        await walkOnFoot(player, time, { x: 2926, y: 3253 });
        await unlock('rs:key:1543', 'Red door', { x: 2926, y: 3253 }, () => server().position.x === 2925);
        expect(held('rs:key:1543')).toBe(0);
    }, 300_000);

    it('leads up to the ghosts, and past the orange door with theirs', async () => {
        await takenTo('Ladder', { x: 2928, y: 3256 }, 'Climb-up', () => server().position.level === 1);
        await takeKeyFrom('rs:ghost:749', 'rs:key:1544');
        await walkOnFoot(player, time, { x: 2930, y: 3253 });
        await unlock('rs:key:1544', 'Orange door', { x: 2931, y: 3253 }, () => server().position.x === 2931);
    }, 300_000);

    it('leads up to the skeletons, and past the yellow door with theirs', async () => {
        await takenTo('Ladder', { x: 2934, y: 3254 }, 'Climb-up', () => server().position.level === 2);
        await takeKeyFrom('rs:skeleton:750', 'rs:key:1545');
        await walkOnFoot(player, time, { x: 2924, y: 3250 });
        await unlock('rs:key:1545', 'Yellow door', { x: 2924, y: 3249 }, () => server().position.y === 3249);
    }, 300_000);

    it('leads down two ladders to the cellar', async () => {
        await walkOnFoot(player, time, { x: 2924, y: 3241 });
        await walkOnFoot(player, time, { x: 2939, y: 3240 }, 1);
        await takenTo('Ladder', { x: 2940, y: 3240 }, 'Climb-down', () => server().position.level === 1);
        await takenTo('Ladder', { x: 2937, y: 3240 }, 'Climb-down', () => server().position.level === 0);
        await takenTo('Ladder', { x: 2932, y: 3240 }, 'Climb-down', () => server().position.y > 9600);
    }, 300_000);

    it('has the zombies’, Melzar’s and the lesser demon’s keys to the chest', async () => {
        await takeKeyFrom('rs:zombie:751', 'rs:key:1546');
        await walkOnFoot(player, time, { x: 2931, y: 9643 });
        await unlock('rs:key:1546', 'Blue door', { x: 2931, y: 9643 }, () => server().position.x === 2930);
        await takeKeyFrom('rs:melzar_the_mad', 'rs:key:1547');
        await walkOnFoot(player, time, { x: 2929, y: 9651 });
        await unlock('rs:key:1547', 'Magenta door', { x: 2929, y: 9652 }, () => server().position.y === 9652);
        await takeKeyFrom('rs:lesser_demon:752', 'rs:key:1548');
        await walkOnFoot(player, time, { x: 2936, y: 9655 });
        await unlock('rs:key:1548', 'Green door', { x: 2936, y: 9655 }, () => server().position.y === 9656);
        await clickInView(player, time, (await object('Chest', CHEST, 'Open')).ref, 'Open');
        let searchable = false;
        for (let tick = 0; tick < 12 && !searchable; tick++) {
            await time.advance(1);
            searchable = await object('Chest', CHEST, 'Search').then(
                () => true,
                () => false,
            );
        }
        expect(searchable).toBe(true);
    }, 480_000);

    it('lets the player out by the ladder and the exit door', async () => {
        await takenTo('Ladder', { x: 2939, y: 9657 }, 'Climb-up', () => server().position.y < 6400);
        await walkOnFoot(player, time, { x: 2938, y: 3252 });
        await takenTo('Exit door', { x: 2938, y: 3252 }, 'Open', () => server().position.x === 2937);
        await walkOnFoot(player, time, { x: 2940, y: 3248 });
        await unlock('rs:maze_key', 'Door', FRONT_DOOR, () => server().position.x === FRONT_DOOR.x);
    }, 240_000);
});
