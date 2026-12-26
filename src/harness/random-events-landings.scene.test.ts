import type { Player } from '@engine/world/actor/player/player';
import { SidebarTab } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { bringEvent, eventOver } from '@plugins/random-events/core/events';
import { logger } from '@runejs/common';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { leaveRoom } from './util/leave-room';

/**
 * How one lands in the random events' rooms, by the ticks: the tabs shut in the tick of the landing itself, the smoke is heard in it
 * where it is heard at all, and the first word comes as many ticks later as in OSRS's recordings (25 landings in 21 of them).
 */
const FIELD = new Position(3222, 3218, 0);
const SMOKE = 1930;
const SPELL = 200;
const SPELL_BACKWARDS = 201;

interface Landing {
    event: string;
    work?: 'spells' | 'flax' | 'burying';
    /** Ticks to the first box. */
    box: number;
    /** Heard in the tick of the landing. */
    smoke: boolean;
    /** Which tab is shut there. */
    shut?: SidebarTab;
    /** Heard as they are swept off. */
    swept?: number;
}

const LANDINGS: Landing[] = [
    { event: 'mime', box: 0, smoke: true, shut: SidebarTab.INVENTORY },
    { event: 'maze', box: 0, smoke: true, shut: SidebarTab.INVENTORY },
    { event: 'drill demon', box: 1, smoke: true, shut: SidebarTab.INVENTORY },
    { event: 'forester', box: 1, smoke: true },
    { event: 'gravedigger', work: 'burying', box: 1, smoke: false },
    { event: 'beekeeper', work: 'flax', box: 2, smoke: true, shut: SidebarTab.INVENTORY },
    { event: 'quiz', box: 5, smoke: true, shut: SidebarTab.INVENTORY },
    { event: 'evil bob', work: 'spells', box: 1, smoke: false, swept: SPELL },
    { event: 'prison pete', work: 'spells', box: -1, smoke: false, shut: SidebarTab.EMOTES, swept: SPELL_BACKWARDS },
];

describe("the landing in a random event's room", () => {
    let scene: Scene;
    let time: Lockstep;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const heard = (seen: Observation[]): number[] => seen.filter(o => o.type === 'message.PlaySound').map(o => Number(o.soundId));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2231 });
        scene.placePlayer({ at: FIELD, skills: { hitpoints: 50 } });
        ({ time } = await scene.begin());
    }, 300_000);

    beforeEach(async () => {
        await leaveRoom(me(), time);
        eventOver(me());
        me().interfaceState.closeAllSlots();
        await time.advance(10);
        me().interfaceState.closeAllSlots();
        me().teleport(FIELD.copy());
        setHitpoints(me(), 50);
        await time.advance(2);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(LANDINGS)(
        'is as recorded: $event',
        async ({ event, work, box, smoke, shut, swept }) => {
            expect(bringEvent(me(), event, work && { work })).toBe(true);
            let landing: Observation[] = [];
            const before: Observation[] = [];
            for (let tick = 0; tick < 14 && me().instance === scene.world.globalInstance; tick++) {
                before.push(...landing);
                landing = (await time.advance(1)).observations;
            }
            expect(me().instance).not.toBe(scene.world.globalInstance);
            expect(heard(landing)).toEqual(smoke ? [SMOKE] : []);
            if (swept) {
                expect(heard(before)).toContain(swept);
            }
            if (shut !== undefined) {
                expect(me().sidebarWidget(shut)).toBeNull();
            }
            const boxes: number[] = [];
            for (let since = 0; since <= 6; since++) {
                const { observations } = since === 0 ? { observations: landing } : await time.advance(1);
                if (observations.some(o => o.type === 'message.ShowChatboxWidget')) {
                    boxes.push(since);
                }
            }
            expect(boxes[0] ?? -1).toBe(box);
        },
        120_000,
    );

    it('tells of it when nobody can come to a room that begins at once, and lets the player out', async () => {
        const told = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
        const { spawnNpc } = scene.world;
        const spawns = jest
            .spyOn(scene.world, 'spawnNpc')
            .mockImplementation((...asked: Parameters<typeof spawnNpc>) =>
                me().instance === scene.world.globalInstance
                    ? spawnNpc.apply(scene.world, asked)
                    : Promise.reject(new Error('nobody comes')),
            );
        expect(bringEvent(me(), 'mime')).toBe(true);
        for (let tick = 0; tick < 14 && me().instance === scene.world.globalInstance; tick++) {
            await time.advance(1);
        }
        await time.advance(3);
        spawns.mockRestore();
        expect(told).toHaveBeenCalledWith("A random event's script failed", expect.objectContaining({ message: 'nobody comes' }));
        told.mockRestore();
        await leaveRoom(me(), time);
        expect(me().instance).toBe(scene.world.globalInstance);
    }, 120_000);
});
