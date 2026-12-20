import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The agility shortcuts of 2005 and 2006 that OSRS was recorded using, each from where a player comes to it: where it
 * lands them and what it pays.
 */
describe('the 2005 and 2006 agility shortcuts', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const xp = () => self().skills.agility.exp;
    const where = () => `${self().position.x},${self().position.y},${self().position.level}`;

    const put = async (x: number, y: number, level: number) => {
        self().teleport(new Position(x, y, level));
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            const seen = (await player.look(0)).self;
            if (seen.position.x === x && seen.position.y === y && seen.level === level) {
                break;
            }
        }
        await time.advance(2);
    };

    /** From `from`, uses the object at `tile` and waits for the player at `to`; the XP it paid. */
    const shortcut = async (
        from: [number, number, number?],
        objectId: number,
        tile: [number, number],
        option: string,
        to: [number, number, number?],
    ) => {
        await put(from[0], from[1], from[2] ?? 0);
        const object = (await player.look(15)).entities.find(
            e => e.type === 'object' && e.id === objectId && e.at.x === tile[0] && e.at.y === tile[1],
        );
        if (!object) {
            throw new Error(`no object ${objectId} at ${tile.join(',')} in view from ${where()}`);
        }
        const before = xp();
        await clickInView(player, time, object.ref, option);
        const landing = `${to[0]},${to[1]},${to[2] ?? 0}`;
        for (let tick = 0; tick < 25 && where() !== landing; tick++) {
            await time.advance(1);
        }
        expect([where(), objectId]).toEqual([landing, objectId]);
        await time.advance(6);
        return xp() - before;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 95 });
        scene.placePlayer({ at: { x: 3240, y: 3337 }, skills: { agility: 99, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("crawls through Yanille's underwall tunnel", async () => {
        expect(await shortcut([2575, 3112], 9302, [2575, 3111], 'Climb-into', [2575, 3107])).toBe(0);
    });

    it("jumps Varrock's south fence", async () => {
        expect(await shortcut([3240, 3336], 9300, [3240, 3335], 'Jump-over', [3240, 3333])).toBe(0);
    });

    it("jumps Burgh de Rott's low fence", async () => {
        expect(await shortcut([3475, 3221], 12776, [3474, 3221], 'Jump-over', [3472, 3221])).toBe(0);
    });

    it("squeezes through Edgeville dungeon's pipe", async () => {
        expect(await shortcut([3149, 9906], 9295, [3150, 9906], 'Squeeze-through', [3155, 9906])).toBeCloseTo(10);
    });

    it("climbs the Gnome Stronghold's rocks", async () => {
        expect(await shortcut([2487, 3515], 9316, [2487, 3515], 'Climb', [2489, 3521])).toBe(0);
    });

    it("scrambles over Trollheim's easy rocks", async () => {
        expect(await shortcut([2872, 3671], 9303, [2871, 3671], 'Climb', [2869, 3671])).toBe(0);
    });

    it("crosses Brimhaven dungeon's stepping stones", async () => {
        expect(await shortcut([2649, 9562], 5110, [2649, 9561], 'Jump-from', [2647, 9557])).toBeCloseTo(7.5);
    });

    it("walks East Ardougne's log", async () => {
        expect(await shortcut([2598, 3336], 9328, [2599, 3336], 'Walk-across', [2602, 3336])).toBeCloseTo(4);
    });

    it("climbs the Slayer Tower's spiked chain", async () => {
        expect(await shortcut([3422, 3551], 9319, [3422, 3550], 'Climb-up', [3422, 3551, 1])).toBe(0);
    });

    it("climbs over Cairn Isle's rock slide", async () => {
        expect(await shortcut([2795, 2979], 2231, [2794, 2979], 'Climb', [2791, 2979])).toBe(0);
    });
});
