import type { ActionHook } from '@engine/action/hook/action-hook';
import type { CombatHitAction } from '@engine/action/pipe/combat-hit.action';
import type { NpcAttackAction } from '@engine/action/pipe/npc-attack.action';
import type { NpcInitAction } from '@engine/action/pipe/npc-init.action';
import type { Npc } from '@engine/world/actor/npc';
import { flushPromises } from '@engine/world/actor/utils/_testing';
import { Position } from '@engine/world/position';
import { createCombatActor } from '@plugins/combat/core/_testing';
import { startCombat } from '@plugins/combat/core/combat-loop';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { usableAttacks } from '@plugins/combat/core/npc-attacks';
import { oneTickIn } from '../by-itself';
import plugin from './battlefield.plugin';

const GNOME = 'rs:gnome:2249';
const TROOPER = 'rs:khazard_trooper:2246';
const RIDER = 'rs:mounted_terrorbird_gnome:2252';
const IN_THE_MIDDLE = { x: 2524, y: 3230 };
/** South of the ground where many may fight one. */
const ON_THE_EDGE = { x: 2524, y: 3204 };
const HAND = { type: 'melee', attackType: 'crush', attackRange: 1 };
/** One for all: two in different places cannot fight. */
const WORLD = { instanceId: 'global' };
const BOW = { type: 'ranged', attackType: 'ranged', attackRange: 6, projectile: { profile: { delay: 41, length: 5, step: 5 } } };

const mockWorld = { npcs: [] as Npc[], players: [{}], playLocationSound: jest.fn() };
const mockRandom = jest.fn(() => 0);
jest.mock('@engine/util/rng', () => ({ random: () => mockRandom(), randomBetween: (least: number) => least }));
jest.mock('@engine/world/map/line-of-sight', () => ({ hasLineOfSight: () => true }));
jest.mock('@engine/config/config-handler', () => ({
    findItem: jest.fn(),
    modMultiway: new Set(),
    findNpc: (key: string) => ({
        combat:
            key === TROOPER
                ? { attacks: [HAND], sounds: { attack: 2562, defend: 1972 } }
                : { attacks: [HAND, BOW], sounds: { attack: 2693, defend: 455 } },
    }),
}));
jest.mock('@engine/world', () => ({
    activeWorld: {
        findNearbyNpcs: ({ x, y }: Position, side: number) =>
            mockWorld.npcs.filter(({ position }) => Math.max(Math.abs(position.x - x), Math.abs(position.y - y)) <= side >> 1),
        findNearbyPlayers: () => mockWorld.players,
        playLocationSound: (...heard: unknown[]) => mockWorld.playLocationSound(...heard),
    },
}));

const hook = <Action>(type: string, key?: string): ((action: Action) => void | Promise<void>) =>
    (plugin.hooks as (ActionHook & { npcs?: string[] })[]).find(each => each.type === type && (!key || each.npcs?.includes(key)))!
        .handler as never;

describe("the gnomes' battlefield", () => {
    const stands = (key: string, { x, y }: { x: number; y: number }) => {
        const made = createCombatActor('npc', key);
        Object.assign(made.actor, {
            position: new Position(x, y, 0),
            instance: WORLD,
            size: 1,
            say: jest.fn(),
            interrupt: jest.fn(),
        });
        const npc = made.actor as unknown as Npc;
        mockWorld.npcs.push(npc);
        return { ...made, npc };
    };
    const looksAbout = async (made: ReturnType<typeof stands>): Promise<void> => {
        void hook<NpcInitAction>('npc_init', made.npc.key)({ npc: made.npc });
        await flushPromises();
        await made.advance(1);
    };

    beforeEach(() => {
        mockWorld.npcs = [];
        mockWorld.players = [{}];
        mockWorld.playLocationSound.mockClear();
        mockRandom.mockReturnValue(0);
    });

    it.each([
        ['a trooper two tiles off', TROOPER, 2, true],
        ['a trooper three tiles off', TROOPER, 3, false],
        ['one of his own', 'rs:gnome:2250', 1, false],
        ['a guard of the village', 'rs:commander_montai', 1, false],
    ])('has a gnome set upon %s or let him be', async (_, key, tiles, fights) => {
        const gnome = stands(GNOME, IN_THE_MIDDLE);
        const other = stands(key, { ...IN_THE_MIDDLE, y: IN_THE_MIDDLE.y + tiles });
        await looksAbout(gnome);
        expect(combatStateOf(gnome.npc).target).toBe(fights ? other.npc : null);
    });

    it('has a trooper set upon a gnome, and leave the riders alone who may set upon him', async () => {
        for (const [who, foe, fights] of [
            [TROOPER, GNOME, true],
            [TROOPER, RIDER, false],
            [RIDER, TROOPER, true],
        ] as const) {
            mockWorld.npcs = [];
            const fighter = stands(who, IN_THE_MIDDLE);
            const other = stands(foe, { ...IN_THE_MIDDLE, x: IN_THE_MIDDLE.x + 2 });
            await looksAbout(fighter);
            expect([who, foe, combatStateOf(fighter.npc).target === other.npc]).toEqual([who, foe, fights]);
        }
    });

    it('leaves one who has a fight to it, but where many may fight one', async () => {
        for (const [where, joins] of [
            [IN_THE_MIDDLE, true],
            [ON_THE_EDGE, false],
        ] as const) {
            mockWorld.npcs = [];
            const gnome = stands(GNOME, where);
            const trooper = stands(TROOPER, { ...where, x: where.x + 1 });
            combatStateOf(trooper.npc).attackers.set(createCombatActor('player').actor, trooper.npc.tickQueue.currentTick);
            await looksAbout(gnome);
            expect(combatStateOf(gnome.npc).target === trooper.npc).toBe(joins);
        }
    });

    it('begins nothing with nobody near, and leaves off what is under way though he cannot get at his foe', async () => {
        const gnome = stands(GNOME, IN_THE_MIDDLE);
        const trooper = stands(TROOPER, { ...IN_THE_MIDDLE, x: IN_THE_MIDDLE.x + 1 });
        mockWorld.players = [];
        await looksAbout(gnome);
        expect(combatStateOf(gnome.npc).target).toBeNull();
        startCombat(trooper.npc, gnome.npc, { reach: () => false, speed: () => 4, perform: jest.fn() });
        expect(combatStateOf(trooper.npc).target).toBe(gnome.npc);
        await trooper.advance(9);
        expect(trooper.actor.interaction.active).toBe(true);
        await trooper.advance(2);
        expect(trooper.actor.interaction.active).toBe(false);
        expect(combatStateOf(trooper.npc).target).toBeNull();
    });

    it('goes on with a fight for as long as somebody is near', async () => {
        const gnome = stands(GNOME, IN_THE_MIDDLE);
        const trooper = stands(TROOPER, { ...IN_THE_MIDDLE, x: IN_THE_MIDDLE.x + 1 });
        startCombat(trooper.npc, gnome.npc, { reach: () => false, speed: () => 4, perform: jest.fn() });
        await trooper.advance(40);
        expect(combatStateOf(trooper.npc).target).toBe(gnome.npc);
    });

    it('has a gnome shoot at a trooper beside him, and strike a player there by hand as well', () => {
        const gnome = stands(GNOME, IN_THE_MIDDLE).npc;
        const attacks = [HAND, BOW] as never[];
        expect(usableAttacks(gnome, stands(TROOPER, IN_THE_MIDDLE).npc, attacks)).toEqual([BOW]);
        expect(usableAttacks(gnome, createCombatActor('player').actor, attacks)).toEqual([HAND, BOW]);
    });

    it('is heard ten tiles about: the bow, the arrow as it lands, and whoever is struck', async () => {
        const gnome = stands(GNOME, IN_THE_MIDDLE).npc;
        const trooper = stands(TROOPER, { ...IN_THE_MIDDLE, x: IN_THE_MIDDLE.x + 2 }).npc;
        await hook<NpcAttackAction>('npc_attack')({ npc: gnome, target: trooper } as unknown as NpcAttackAction);
        await hook<CombatHitAction>('combat_hit')({ source: gnome, target: trooper, hit: {} } as unknown as CombatHitAction);
        expect(mockWorld.playLocationSound.mock.calls).toEqual([
            [gnome.position, 'global', 2693, 1, 10, 10, 0],
            [trooper.position, 'global', 455, 1, 10, 10, 56],
            [trooper.position, 'global', 1972, 1, 10, 10, 0],
        ]);
        expect(gnome.say).toHaveBeenCalledWith('Tally ho!');
        // A player's own blow is theirs, as ever
        mockWorld.playLocationSound.mockClear();
        await hook<CombatHitAction>('combat_hit')({
            source: createCombatActor('player').actor,
            target: trooper,
            hit: {},
        } as unknown as CombatHitAction);
        expect(mockWorld.playLocationSound).not.toHaveBeenCalled();
    });

    it('waits by the chance of a tick: one in thirteen is a tick at the least and thirteen in the middle of many', () => {
        const drawn = Array.from({ length: 1000 }, (_, i) => {
            mockRandom.mockReturnValueOnce((i + 0.5) / 1000);
            return oneTickIn(13)();
        });
        expect(Math.min(...drawn)).toBe(1);
        expect(drawn.reduce((sum, ticks) => sum + ticks, 0) / drawn.length).toBeCloseTo(13, 0);
    });
});
