import type { SkillName } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { trainedTo } from './util/trained-to';

/**
 * What gets up in the Haunted Mine, and for whom: nothing does for players of more than twice its level, as OSRS recordings 1768 and 1846
 * show (combat levels 114 and 126, dozens of times within two tiles); and the carts that push whoever is on their rails (1768, t5150 to 5167).
 */
describe('what moves in the Haunted Mine by itself', () => {
    const PLAY = 300_000;
    const CORPSE = { x: 2767, y: 4523 };
    const PICKAXE = { x: 2716, y: 4443 };
    const RAILS = { x: 2727, from: 4491, to: 4509 };
    const STUMBLE = 1441;
    const CART_HIT = 1603;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const me = () => scene.world.findPlayer(scene.username)!;
    const puts = async (x: number, y: number) => {
        me().teleport(new Position(x, y, 0));
        await time.advance(3);
    };
    /** By experience: whom a monster leaves alone goes by the level somebody has trained, not by what is left of it. */
    const fightsAt = (level: number) => {
        for (const skill of ['attack', 'strength', 'defence'] as SkillName[]) {
            trainedTo(me(), skill, level);
        }
        me().skills.setHitpoints(99);
    };
    const nameAt = async (what: RegExp) =>
        (await player.look(6)).entities.filter(({ type, name }) => type === 'npc' && what.test(name ?? '')).map(({ name }) => name);
    /** A free tile beside something that lies there. */
    const beside = ({ x, y }: { x: number; y: number }): [number, number] => {
        const near = [
            [1, 0],
            [0, 1],
            [-1, 0],
            [0, -1],
        ].map(([dx, dy]) => new Position(x + dx, y + dy, 0));
        const free = near.find(tile => me().pathfinding.canMoveTo(tile, new Position(x, y, 0))) ?? near[0];
        return [free.x, free.y];
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1442, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: { x: 2772, y: 4528 },
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(
        'leaves the strong alone',
        async () => {
            await puts(...beside(CORPSE));
            await time.advance(10);
            expect(await nameAt(/corpse|skeletal miner/i)).toContain('Corpse');
            expect(await nameAt(/skeletal miner/i)).toEqual([]);
            await puts(...beside(PICKAXE));
            await time.advance(10);
            expect(await nameAt(/possessed/i)).toEqual([]);
        },
        PLAY,
    );

    it(
        'has a corpse get up for somebody weaker, and go for them',
        async () => {
            fightsAt(40);
            await puts(...beside(CORPSE));
            let struck = 0;
            for (let tick = 0; tick < 20 && !struck; tick++) {
                const { observations } = await time.advance(1);
                struck += observations.filter(({ type }) => type === 'self.hit').length;
            }
            expect(await nameAt(/skeletal miner/i)).toContain('Skeletal miner');
            expect(struck).toBeGreaterThan(0);
        },
        PLAY,
    );

    it(
        'lets it lie down again once nobody is left to fight',
        async () => {
            fightsAt(99);
            await puts(2772, 4540);
            const isUp = () => scene.world.npcList.some(npc => npc?.exists && npc.key === 'rs:skeletal_miner');
            expect(isUp()).toBe(true);
            for (let tick = 0; tick < 130 && isUp(); tick++) {
                await time.advance(1);
            }
            expect(isUp()).toBe(false);
            await puts(...beside(CORPSE));
            expect(await nameAt(/corpse|skeletal miner/i)).toContain('Corpse');
        },
        PLAY,
    );

    // The corpse last: it follows whom it has struck, and nobody else gets up for them meanwhile
    it.each([
        ['a haze', { x: 2796, y: 4587 }, 'rs:ghost:1549', 1438, 123, undefined],
        // Out of the first one's reach, who is up still
        ['a haze a tile off', { x: 2786, y: 4571 }, 'rs:ghost:1549', 1438, 123, [2786, 4569]],
        ['a pickaxe', { x: 2785, y: 4598 }, 'rs:possessed_pickaxe', 1446, 185, undefined],
        ['a corpse', { x: 2800, y: 4573 }, 'rs:skeletal_miner', 1443, 260, undefined],
    ] as [string, { x: number; y: number }, string, number, number, [number, number] | undefined][])(
        'has %s get up for somebody weaker, and its first blow is seen',
        async (_, lies, awake, wakes, strikes, from) => {
            fightsAt(99);
            // Hazes drift about: they are kept where they lie. One that wakes a tile off comes up and strikes as it arrives, in the same tick
            for (const haze of scene.world.npcList.filter(npc => npc?.exists && npc.key === 'rs:haze')) {
                haze.movementRadius = 0;
                haze.teleport(haze.initialPosition.copy());
            }
            const [x, y] = from ?? beside(lies);
            const stepsAway = Math.abs(x - lies.x) + Math.abs(y - lies.y) - 1;
            await puts(x, y);
            // Of level 52: under twice the ghost's 29
            fightsAt(30);
            const npc = scene.world.npcList.find(
                each => each?.exists && each.initialPosition.x === lies.x && each.initialPosition.y === lies.y,
            )!;
            for (let tick = 0; tick < 10 && npc.key !== awake; tick++) {
                await time.advance(1);
            }
            expect(npc.key).toBe(awake);
            // Nothing has it stroll off while it gets up
            const wokeAt = npc.position.key;
            npc.wanderTowards(new Position(lies.x - (x - lies.x) * 5, lies.y - (y - lies.y) * 5, 0));
            // The client hears of it in the tick after
            await time.advance(1);
            const drawn = async () =>
                (await player.look(8)).entities.find(({ type, index }) => type === 'npc' && index === npc.worldIndex)?.animation;
            expect(await drawn()).toBe(wakes);
            const isStruck = (seen: { type: string }[]) => seen.some(({ type }) => type === 'self.hit');
            let waited = 0;
            for (let struck = false; !struck && waited < 12; waited++) {
                struck = isStruck((await time.advance(1)).observations);
            }
            expect(waited).toBe(3);
            expect(npc.position.key === wokeAt).toBe(stepsAway === 0);
            // What the client draws, not what it was told: it leaves a movement for none that counts for less
            expect(await drawn()).toBe(strikes);
            fightsAt(99);
            me().skills.setHitpoints(99);
            await puts(2772, 4540);
        },
        PLAY,
    );

    it(
        'has a cart push whoever is on its rails, a tile a tick, to the end of them',
        async () => {
            fightsAt(99);
            const middle = (RAILS.from + RAILS.to) / 2;
            await puts(RAILS.x, middle);
            const pushed: number[] = [];
            const blows: number[] = [];
            const sounds: number[] = [];
            const onThePlayer: number[] = [];
            const steps: [number, number][] = [];
            // Up or down, by where the cart comes from
            const isPushedOff = () => me().position.y < RAILS.from || me().position.y > RAILS.to;
            // Two ticks more, as the client hears of the last push after it
            for (let tick = 0, after = 0; tick < 80 && after < 2; tick++) {
                after += Number(isPushedOff());
                const { observations } = await time.advance(1);
                for (const { type, id, soundId, tick: now } of observations) {
                    if (type === 'self.animation' && id === STUMBLE) {
                        pushed.push(now);
                    } else if (type === 'self.hit') {
                        blows.push(now);
                    } else if (type === 'message.PlaySound' && soundId === CART_HIT) {
                        sounds.push(now);
                    } else if (type === 'message.PlaySound') {
                        onThePlayer.push(now);
                    }
                }
                steps.push([me().position.x, me().position.y]);
            }
            // From where they stood to the tile beyond the last of the rails
            expect([RAILS.from - 1, RAILS.to + 1]).toContain(me().position.y);
            const tiles = Math.abs(me().position.y - middle);
            expect(pushed).toHaveLength(tiles);
            expect(pushed.at(-1)! - pushed[0]).toBe(tiles - 1);
            expect(steps.every(([x]) => x === RAILS.x)).toBe(true);
            // Some of them hurt, and only those are heard
            expect(sounds).toEqual(blows);
            // Each on the player too, by a cry or on what they wear, though it does nothing (1768, t5151, t5152)
            expect(onThePlayer).toEqual(blows);
            expect(blows.length).toBeGreaterThan(0);
            expect(blows.length).toBeLessThan(pushed.length);
        },
        PLAY,
    );

    it(
        'goes on for somebody who logs in there',
        async () => {
            const cartAt = async () =>
                (await player.look(20)).entities.find(({ type, name }) => type === 'npc' && name === 'Mine cart')?.at.y;
            await puts(RAILS.x + 4, (RAILS.from + RAILS.to) / 2);
            await scene.relog(time);
            await time.advance(3);
            const seen = new Set<number | undefined>();
            for (let tick = 0; tick < 12; tick++) {
                seen.add(await cartAt());
                await time.advance(1);
            }
            expect(seen.size).toBeGreaterThan(5);
        },
        PLAY,
    );
});
