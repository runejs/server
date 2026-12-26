import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { flushPromises } from '@engine/world/actor/utils/_testing';
import { createCombatActor } from './_testing';
import { hitpointsOf, setHitpoints } from './combat-state';
import { PLAYER_DEATH_ANIMATION, die } from './death';

const FALL = 4642;
const config: { deathTicks?: number; fallsAfter?: number; deathHeard?: number; sounds?: { death: number } } = {};
const animations = { death: FALL };
jest.mock('@engine/world', () => ({ activeWorld: { playLocationSound: jest.fn(), ticks: jest.fn() } }));
jest.mock('./npc-details', () => ({ npcDetailsOf: () => ({ combat: config, combatAnimations: animations }) }));

describe('an NPC that dies', () => {
    /** Ticks after the last blow at which it falls and is gone; told at once that it is dying either way. */
    const death = async (combat: typeof config, { walked = false, atOnce = false, hitBehind = false } = {}) => {
        Object.assign(config, { deathTicks: undefined, fallsAfter: undefined }, combat);
        const npc = createCombatActor('npc');
        await npc.advance(1);
        // It stepped in the tick before the blow, or not since
        const now = npc.actor.tickQueue.currentTick;
        npc.interaction.movedSince.mockImplementation(((tick: number) => walked && now - 1 >= tick) as () => boolean);
        void die(npc.actor, null, { atOnce, hitBehind });
        await flushPromises();
        const [[, { fallsIn }]] = (npc.actor.actionPipeline.call as jest.Mock).mock.calls.filter(([event]) => event === 'npc_dying');
        let [falls, gone] = [-1, -1];
        for (let tick = 0; tick < 12 && gone < 0; tick++) {
            falls = falls < 0 && npc.actor.playAnimation.mock.calls.length > 0 ? tick : falls;
            gone = npc.actor.kill.mock.calls.length > 0 ? tick : gone;
            await npc.advance(1);
        }
        expect(npc.actor.playAnimation.mock.calls).toEqual([[animations.death]]);
        // What it says of itself as it is struck dead holds
        expect(fallsIn).toBe(falls === 0 ? falls : falls - LATE);
        return { falls, gone };
    };
    /** Killed between ticks here, from where a wait counts from the coming tick; in the game it dies in its own turn. */
    const LATE = 1;

    it.each([
        ['falls the tick after the blow, and lies as long as its config says', {}, {}, 1],
        ['falls a tick later still if it was walking', {}, { walked: true }, 2],
        ['stands as long as its config says, walking or not', { fallsAfter: 3 }, { walked: true }, 3],
    ])('%s', async (_, combat, how, falls) => {
        expect(await death({ deathTicks: 3, ...combat }, how)).toEqual({ falls: falls + LATE, gone: falls + 3 + LATE });
    });

    it.each([
        ['two ticks by most deaths', FALL, {}, 2],
        ["six by the dragons' slow one", 92, {}, 6],
        ['as its config says, whatever its death', 92, { deathTicks: 3 }, 3],
    ])('lies %s', async (_, sequence, combat, lies) => {
        animations.death = sequence;
        const { falls, gone } = await death(combat);
        animations.death = FALL;
        expect(gone - falls).toBe(lies);
    });

    it.each([
        ['at once when another hit landed behind the killing one', {}, {}, 0],
        ['as ever if it was walking, of which nothing is recorded', {}, { walked: true }, 2 + LATE],
    ])('falls %s', async (_, combat, how, falls) => {
        expect(await death({ deathTicks: 3, ...combat }, { ...how, hitBehind: true })).toEqual({
            falls,
            gone: falls + 3 + (falls ? 0 : LATE),
        });
    });

    it('falls at once for a script that has waited already', async () => {
        expect(await death({ deathTicks: 3 }, { walked: true, atOnce: true })).toEqual({ falls: 0, gone: 3 + LATE });
    });
});

describe('the sound of a death', () => {
    const DEATH = 471;
    const heard = async ({ deathHeard, struckBy }: { deathHeard?: number; struckBy?: 'player' | 'npc' | 'nobody' }) => {
        jest.mocked(activeWorld.playLocationSound).mockClear();
        Object.assign(config, { sounds: { death: DEATH }, deathHeard });
        const [most, last] = [createCombatActor('player'), createCombatActor(struckBy === 'npc' ? 'npc' : 'player')];
        const sounds = [most, last].map(({ actor }) => Object.assign(actor, { playSound: jest.fn() }).playSound);
        const npc = createCombatActor('npc');
        Object.assign(npc.actor, { instance: { instanceId: 'global' } });
        void die(npc.actor, struckBy === 'nobody' ? null : most.actor, {
            atOnce: true,
            ...(struckBy === 'player' || struckBy === 'npc' ? { struckBy: last.actor } : {}),
        });
        await flushPromises();
        Object.assign(config, { sounds: undefined, deathHeard: undefined });
        const around = jest
            .mocked(activeWorld.playLocationSound)
            .mock.calls.map(([, , sound, , tiles, falloff]) => [sound, tiles, falloff]);
        return { most: sounds[0].mock.calls.flat(), last: sounds[1].mock.calls.flat(), around };
    };

    it.each([
        ['who struck the last blow, not who did the most', { struckBy: 'player' as const }, { most: [], last: [DEATH], around: [] }],
        ['who gets the kill, where nobody is named', {}, { most: [DEATH], last: [], around: [] }],
        ['everybody near, where a monster struck it down', { struckBy: 'npc' as const }, { most: [], last: [], around: [[DEATH, 10, 10]] }],
        ['everybody near, where nobody did', { struckBy: 'nobody' as const }, { most: [], last: [], around: [[DEATH, 10, 10]] }],
        [
            'everybody near, for the few whose config says so, as far as the client carries it',
            { struckBy: 'player' as const, deathHeard: 20 },
            { most: [], last: [], around: [[DEATH, 20, 15]] },
        ],
    ])('is heard by %s', async (_, how, wanted) => {
        expect(await heard(how)).toEqual(wanted);
    });
});

describe('a player who dies', () => {
    const dying = () => {
        const player = createCombatActor('player');
        const deaths = (): unknown[] =>
            (player.actor.actionPipeline.call as jest.Mock).mock.calls
                .filter(([event]) => event === 'player_death')
                .map(([, action]) => action);
        return { ...player, deaths };
    };

    it('stands for three ticks, falls, and is back four ticks later', async () => {
        const { actor, advance, deaths } = dying();
        void die(actor, null);
        await flushPromises();
        let [falls, back] = [-1, -1];
        for (let tick = 0; tick < 12 && back < 0; tick++) {
            falls = falls < 0 && actor.playAnimation.mock.calls.length > 0 ? tick : falls;
            back = deaths().length > 0 ? tick : back;
            await advance(1);
        }
        // Killed between ticks here, from where a wait counts from the coming one
        expect({ falls, back }).toEqual({ falls: 3 + 1, back: 7 + 1 });
        expect(actor.playAnimation.mock.calls).toEqual([[PLAYER_DEATH_ANIMATION]]);
    });

    describe('while a script has them', () => {
        const held = () => {
            const player = dying();
            const turns: (() => void)[] = [];
            jest.mocked(activeWorld.ticks).mockImplementation(() => new Promise<void>(resolve => turns.push(resolve)));
            const interfaceState = {
                box: false,
                hasModalOpen: () => false,
                widgetOpen: () => interfaceState.box,
                closeAllSlots: jest.fn(),
            };
            interfaceState.closeAllSlots.mockImplementation(() => {
                interfaceState.box = false;
            });
            Object.assign(player.actor, { interfaceState });
            const advance = async (ticks: number): Promise<void> => {
                for (let tick = 0; tick < ticks; tick++) {
                    turns.splice(0).forEach(turn => turn());
                    await player.advance(1);
                }
            };
            return { ...player, advance, interfaceState, hold: (player.actor as unknown as Player).lock.hold('cutscene') };
        };

        it('falls only once it is over, whatever heals or strikes them meanwhile, and once', async () => {
            const { actor, advance, deaths, hold } = held();
            setHitpoints(actor, 0);
            void die(actor, null);
            await advance(6);
            setHitpoints(actor, 5);
            void die(actor, null);
            await advance(6);
            expect([actor.playAnimation.mock.calls, deaths()]).toEqual([[], []]);
            expect(hitpointsOf(actor)).toBe(5);
            hold.release();
            await flushPromises();
            await advance(9);
            expect(actor.playAnimation.mock.calls).toEqual([[PLAYER_DEATH_ANIMATION]]);
            expect(deaths()).toHaveLength(1);
        });

        it('falls only after the last of two scripts, the one taking them as the other lets go', async () => {
            const { actor, advance, deaths, hold } = held();
            const { lock } = actor as unknown as Player;
            hold.release();
            /** As skills/agility/obstacles.ts holds a player, and one obstacle follows on another. */
            const script = async (over: Promise<void>): Promise<void> => {
                const its = lock.hold('cutscene');
                try {
                    await over;
                } finally {
                    its.release();
                }
            };
            const [ends, over] = [[] as (() => void)[], [] as Promise<void>[]];
            for (let each = 0; each < 2; each++) {
                over.push(new Promise(resolve => ends.push(resolve)));
            }
            const broken = jest.spyOn(lock, 'breakAll');
            void (async () => {
                await script(over[0]);
                await script(over[1]);
            })();
            void die(actor, null);
            await advance(3);
            ends[0]();
            await flushPromises();
            await advance(12);
            expect([broken.mock.calls, actor.playAnimation.mock.calls, deaths()]).toEqual([[], [], []]);
            ends[1]();
            await flushPromises();
            await advance(9);
            expect(actor.playAnimation.mock.calls).toEqual([[PLAYER_DEATH_ANIMATION]]);
            expect(deaths()).toHaveLength(1);
        });

        it('has no box they are to click keep them alive', async () => {
            const { actor, advance, deaths, interfaceState, hold } = held();
            void die(actor, null);
            await advance(3);
            expect(interfaceState.closeAllSlots).not.toHaveBeenCalled();
            // The script waits for this one, as a conversation does: shut, it is over
            interfaceState.box = true;
            const found: boolean[] = [];
            interfaceState.closeAllSlots.mockImplementation(() => {
                found.push(interfaceState.box);
                interfaceState.box = false;
                hold.release();
            });
            await advance(11);
            // Shut by the wait, and then found shut by the queue, which shuts all there is with each of the death's own waits
            expect([found[0], found.slice(1).some(Boolean)]).toEqual([true, false]);
            expect(deaths()).toHaveLength(1);
        });

        it("falls no later for the script's own last blow, which is over in the same tick", async () => {
            const { actor, advance, hold } = held();
            void die(actor, null);
            hold.release();
            await flushPromises();
            await advance(3);
            expect(actor.playAnimation).not.toHaveBeenCalled();
            await advance(1);
            expect(actor.playAnimation.mock.calls).toEqual([[PLAYER_DEATH_ANIMATION]]);
        });

        it('has nothing done to them when they left the world meanwhile', async () => {
            const { actor, advance, deaths } = held();
            void die(actor, null);
            Object.assign(actor, { hasLeft: true });
            (actor as unknown as Player).lock.breakAll('logout');
            await advance(10);
            expect([actor.playAnimation.mock.calls, deaths()]).toEqual([[], []]);
        });
    });

    it('is the kill of who struck the last blow, whoever strikes them as they stand', async () => {
        const [killer, late] = [createCombatActor('player'), createCombatActor('player')];
        const { actor, advance, deaths } = dying();
        void die(actor, killer.actor);
        await advance(2);
        void die(actor, late.actor);
        await advance(8);
        expect(deaths()).toEqual([expect.objectContaining({ killer: killer.actor })]);
    });

    it('can use nothing they carry until it is over', async () => {
        const { actor, advance } = dying();
        const { lock } = actor as unknown as Player;
        void die(actor, null);
        await advance(6);
        expect(lock.has('death')).toBe(true);
        await advance(3);
        expect(lock.has('death')).toBe(false);
    });
});
