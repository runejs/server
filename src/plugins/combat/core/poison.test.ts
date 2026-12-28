import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './_testing';
import { hitpointsOf } from './combat-state';
import { depart } from './departure';
import { curePoison, poison, poisonOf } from './poison';

jest.mock('@engine/world', () => ({ activeWorld: { findPlayer: () => null } }));

/** When poison strikes, by the tick, counted from the one it began in. */
describe('poison', () => {
    const poisoned = (type: 'player' | 'npc' = 'player') => {
        const harness = createCombatActor(type);
        const { actor } = harness;
        actor.skills.setLevel('hitpoints', 99);
        const open = { chatbox: false, window: false };
        const shut = jest.fn(() => Object.assign(open, { chatbox: false, window: false }));
        if (type === 'player') {
            Object.assign(actor, {
                interfaceState: { widgetOpen: () => open.chatbox, hasModalOpen: () => open.window, closeAllSlots: shut },
            });
        }
        let tick = 0;
        const strikes: number[] = [];
        const advance = async (ticks: number): Promise<void> => {
            for (let each = 0; each < ticks; each++) {
                const before = hitpointsOf(actor);
                await harness.advance(1);
                tick++;
                if (hitpointsOf(actor) < before) {
                    strikes.push(tick);
                }
            }
        };
        return { actor, advance, strikes, open, shut };
    };
    /** Poisoned between two ticks here, from where a wait counts from the coming one. */
    const FIRST = 1 + 31;

    it('strikes a player 31 ticks after it began, and every 30 from then on', async () => {
        const { actor, advance, strikes } = poisoned();
        poison(actor, 20);
        await advance(100);
        expect(strikes).toEqual([FIRST, FIRST + 30, FIRST + 60]);
    });

    it.each(['chatbox', 'window'] as const)(
        'waits while a %s stands, shows the tick after it is shut, and is not made up for',
        async what => {
            const { actor, advance, strikes, open } = poisoned();
            poison(actor, 20);
            await advance(20);
            open[what] = true;
            await advance(30);
            expect(strikes).toEqual([]);
            open[what] = false;
            await advance(2);
            expect(strikes).toEqual([52]);
            await advance(30);
            expect(strikes).toEqual([52, 82]);
        },
    );

    it('shuts what is opened in the tick between its time and its strike', async () => {
        const { actor, advance, strikes, open } = poisoned();
        poison(actor, 20);
        await advance(FIRST - 1);
        open.chatbox = true;
        await advance(1);
        expect([strikes, open.chatbox]).toEqual([[FIRST], false]);
    });

    it('waits for a teleport and for a script that holds them', async () => {
        const { actor, advance, strikes } = poisoned();
        poison(actor, 20);
        await advance(25);
        const arrives = depart(actor as unknown as Player);
        await advance(15);
        arrives();
        const hold = (actor as unknown as Player).lock.hold('cutscene');
        await advance(10);
        expect(strikes).toEqual([]);
        hold.release();
        await advance(2);
        expect(strikes).toEqual([52]);
    });

    it('comes no more once cured, not even as a beat of nothing', async () => {
        const { actor, advance } = poisoned();
        const lands = jest.spyOn(actor.updateFlags, 'addDamage');
        poison(actor, 20);
        await advance(10);
        curePoison(actor);
        await advance(60);
        expect(lands).not.toHaveBeenCalled();
        expect(poisonOf(actor)).toBe(0);
        poison(actor, 20);
        await advance(33);
        expect(lands).toHaveBeenCalledTimes(1);
    });

    it('has immunity wait as well', async () => {
        const { actor, advance, open } = poisoned();
        curePoison(actor, 2);
        open.chatbox = true;
        await advance(100);
        expect(poisonOf(actor)).toBe(-2);
        open.chatbox = false;
        await advance(1);
        expect(poisonOf(actor)).toBe(-1);
    });

    it('strikes a monster every 30 ticks from the first', async () => {
        const { actor, advance, strikes } = poisoned('npc');
        poison(actor, 20);
        await advance(70);
        expect(strikes).toEqual([30, 60]);
    });
});
