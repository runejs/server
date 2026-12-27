import { tabIndex } from '@engine/interface/interface-state';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { bringEvent, eventOver } from '@plugins/random-events/core/events';
import { logger } from '@runejs/common';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { leaveRoom } from './util/leave-room';
import { tabsOpen } from './util/tabs-open';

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
    /** The side tabs that are there, all others being shut. */
    tabs: number[];
    /** Heard as they are swept off. */
    swept?: number;
}

const ALL = Object.values(tabIndex).sort((a, b) => a - b);
const { inventory, spells, friends, ignores, logout, settings, music } = tabIndex;
const FEW = [friends, ignores, logout, music];
const ALL_BUT_SPELLS = ALL.filter(tab => tab !== spells);

/** The tabs by films: of 25 July 2006 (mime), 27 July and 20 October (graves), 6 July (Bob), 13 July (Pete), and of 2007 (maze, drill, forester). */
const LANDINGS: Landing[] = [
    { event: 'mime', box: 0, smoke: true, tabs: FEW },
    { event: 'maze', box: 0, smoke: true, tabs: FEW },
    { event: 'drill demon', box: 1, smoke: true, tabs: ALL },
    { event: 'forester', box: 1, smoke: true, tabs: ALL },
    { event: 'gravedigger', work: 'burying', box: 1, smoke: false, tabs: [inventory, friends, ignores, logout, settings, music] },
    { event: 'beekeeper', work: 'flax', box: 2, smoke: true, tabs: FEW },
    { event: 'quiz', box: 5, smoke: true, tabs: FEW },
    { event: 'evil bob', work: 'spells', box: 1, smoke: false, swept: SPELL, tabs: ALL_BUT_SPELLS },
    { event: 'prison pete', work: 'spells', box: -1, smoke: false, swept: SPELL_BACKWARDS, tabs: ALL_BUT_SPELLS },
];

describe("the landing in a random event's room", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const heard = (seen: Observation[]): number[] => seen.filter(o => o.type === 'message.PlaySound').map(o => Number(o.soundId));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2231 });
        scene.placePlayer({ at: FIELD, skills: { hitpoints: 50 } });
        ({ player, time } = await scene.begin());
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
        async ({ event, work, box, smoke, tabs, swept }) => {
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
            // In the tick of the landing itself
            expect(ALL.filter(tab => me().sidebarWidget(tab) !== null)).toEqual(tabs);
            const boxes: number[] = [];
            for (let since = 0; since <= 6; since++) {
                const { observations } = since === 0 ? { observations: landing } : await time.advance(1);
                if (observations.some(o => o.type === 'message.ShowChatboxWidget')) {
                    boxes.push(since);
                }
            }
            expect(boxes[0] ?? -1).toBe(box);
            expect(await tabsOpen(player)).toEqual(tabs);
        },
        120_000,
    );

    it('leaves the options to one who is to catch an evil twin, and gives every tab back at home', async () => {
        expect(bringEvent(me(), 'evil twin')).toBe(true);
        for (let tick = 0; tick < 14 && me().instance === scene.world.globalInstance; tick++) {
            await time.advance(1);
        }
        await time.advance(2);
        expect(await tabsOpen(player)).toEqual([friends, ignores, logout, settings, music]);
        await leaveRoom(me(), time);
        expect(await tabsOpen(player)).toEqual(ALL);
    }, 120_000);

    it('lets the player out when nobody can come to the room, and tells of it', async () => {
        const told = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
        const { spawnNpc } = scene.world;
        const isAway = () => me().instance !== scene.world.globalInstance;
        const spawns = jest
            .spyOn(scene.world, 'spawnNpc')
            .mockImplementation((...asked: Parameters<typeof spawnNpc>) =>
                isAway() && asked[4] === me().instance ? Promise.reject(new Error('nobody comes')) : spawnNpc.apply(scene.world, asked),
            );
        const teleports = jest.spyOn(me(), 'teleport');
        const magicTab = me().sidebarWidget(tabIndex.spells);
        const failed = () => told.mock.calls.some(([, reason]) => (reason as Error | undefined)?.message === 'nobody comes');
        try {
            // One that begins with the landing, and one that waits for its people
            for (const event of ['mime', 'drill demon']) {
                me().teleport(FIELD.copy());
                await time.advance(2);
                teleports.mockClear();
                told.mockClear();
                expect(bringEvent(me(), event)).toBe(true);
                for (let tick = 0; tick < 20 && !failed(); tick++) {
                    await time.advance(1);
                }
                expect(failed()).toBe(true);
                await time.advance(2);
                // There, and back again
                expect(teleports).toHaveBeenCalledTimes(2);
                expect(isAway()).toBe(false);
                expect([me().position.x, me().position.y]).toEqual([FIELD.x, FIELD.y]);
                expect(me().sidebarWidget(tabIndex.spells)).toBe(magicTab);
                expect(me().lock.has('room')).toBe(false);
            }
        } finally {
            spawns.mockRestore();
            teleports.mockRestore();
            told.mockRestore();
        }
    }, 120_000);
});
