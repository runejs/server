import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The monastery by Edgeville: the abbot takes the devout into his order, and both its ladders are for the order alone. The
 * way down is for anyone who is up there.
 */
describe('the order of the monastery', () => {
    const JOIN = ['How do I get further into the monastery?', 'Well can I join your order?'];
    const LADDERS = { east: { x: 3057, y: 3483 }, west: { x: 3046, y: 3483 } };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let abbot: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const go = async (x: number, y: number, level = 0): Promise<void> => {
        self().teleport(self().position.copy().setX(x).setY(y).setLevel(level));
        await time.advance(3);
    };
    const click = async (name: string, option: string, choices: string[] = [], ticks = 40): Promise<string> => {
        const { x, y } = self().position;
        const [nearest] = (await player.look(14)).entities
            .filter(entity => entity.name === name && entity.options.includes(option))
            .sort((a, b) => Math.hypot(a.at.x - x, a.at.y - y) - Math.hypot(b.at.x - x, b.at.y - y));
        await clickInView(player, time, nearest.ref, option);
        return talkThrough(player, time, choices, ticks);
    };

    /** Climbs the nearest ladder, however long the way round to it is. */
    const climb = async (way: 'Climb-up' | 'Climb-down'): Promise<void> => {
        const to = way === 'Climb-up' ? 1 : 0;
        await click('Ladder', way, [], 1);
        for (let tick = 0; tick < 50 && self().position.level !== to; tick++) {
            await time.advance(1);
        }
        expect(self().position.level).toBe(to);
        await time.advance(2);
    };

    const open = async (x: number, y: number): Promise<void> => {
        const door = async () =>
            (await player.look(20)).entities.find(({ at, options }) => at.x === x && at.y === y && options.includes('Open'));
        await clickInView(player, time, (await door())!.ref, 'Open');
        for (let tick = 0; tick < 40 && (await door()); tick++) {
            await time.advance(1);
        }
        expect(await door()).toBeUndefined();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 113 });
        // By the eastern ladder, where he stands in the world; nobody is by the western one
        abbot = (await scene.spawnNpc('rs:abbot_langley', { x: 3058, y: 3485 }, 'SOUTH')) as Npc;
        scene.placePlayer({ at: { x: 3056, y: 3485 }, skills: { prayer: 30, hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is closed to a player of level 30 Prayer, by the abbot and by his ladder, potion or not', async () => {
        self().skills.setLevel('prayer', 40);
        expect(await click('Abbot Langley', 'Talk-to', JOIN)).toContain('you are not devout enough.');
        expect(await click('Ladder', 'Climb-up', ['Oh, sorry.'])).toContain('Only members of our order can go up there.');
        expect(self().position.level).toBe(0);
    });

    it('has the abbot see who climbs his ladder from five tiles off, whichever way, and not from six', async () => {
        const { x, y } = self().position;
        for (const [dx, dy, sees] of [
            [5, 0, true],
            [-5, 0, true],
            [0, 5, true],
            [6, 0, false],
            [-6, 0, false],
        ] as const) {
            abbot.teleport(new Position(x + dx, y + dy));
            await time.advance(1);
            const heard = await click('Ladder', 'Climb-up', ['Oh, sorry.']);
            expect([dx, dy, self().position.x - x, self().position.y - y, heard.includes('Only members of our order')]).toEqual([
                dx,
                dy,
                0,
                0,
                sees,
            ]);
        }
        abbot.teleport(new Position(3058, 3485));
        await time.advance(1);
    });

    it('is closed at the other ladder too, with nobody by', async () => {
        await go(LADDERS.west.x, LADDERS.west.y + 2);
        expect(await click('Ladder', 'Climb-up')).toContain('A nearby monk glares at you.');
        expect(self().position.level).toBe(0);
    });

    it('takes a player of level 31, who may climb both ladders and pray upstairs', async () => {
        await go(3056, 3485);
        self().skills.setExp('prayer', self().skills.getExpForLevel(31));
        self().skills.setLevel('prayer', 31);
        expect(await click('Abbot Langley', 'Talk-to', JOIN)).toContain('You may join.');
        expect(await click('Abbot Langley', 'Talk-to', ["Isn't this place built a bit out of the way?"])).not.toContain('further into');
        for (const { x, y } of Object.values(LADDERS)) {
            await go(x, y + 2);
            await climb('Climb-up');
            await climb('Climb-down');
        }
        await go(LADDERS.east.x, LADDERS.east.y + 2);
        await climb('Climb-up');
        // Round by the outer passage, through its three doors
        for (const [x, y] of [
            [3058, 3485],
            [3059, 3493],
            [3055, 3497],
        ]) {
            await open(x, y);
        }
        await click('Altar', 'Pray-at', [], 40);
        expect(self().skills.prayer.level).toBe(33);
    });

    it('is for good: after a logout, and whatever becomes of their Prayer', async () => {
        await scene.relog(time);
        self().skills.setExp('prayer', 0);
        await go(LADDERS.east.x, LADDERS.east.y + 2);
        await climb('Climb-up');
    });

    it('keeps nobody upstairs', async () => {
        delete self().savedMetadata.monasteryOrder;
        await climb('Climb-down');
    });

    it('has the abbot heal', async () => {
        self().skills.setLevel('hitpoints', 10);
        expect(await click('Abbot Langley', 'Talk-to', ["Can you heal me? I'm injured."])).toContain('places his hands on your head.');
        // 4 and 12% of 50
        expect(self().skills.hitpoints.level).toBe(20);
    });
});
