import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import { random, randomBetween } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import type { TalkHook } from './talk/plain-talk';

/** What the people of a camp have in common: they go on with what they do, whoever is there. */

export const pick = <T>(from: readonly T[]): T => from[randomBetween(0, from.length - 1)];

export const waits = (npc: Npc, ticks: number): Promise<void> => npc.tickQueue.requestTicks({ ticks, pausable: true });

/** How long until the next time: anywhere between two numbers of ticks, or by a rule of its own. */
type Wait = readonly [number, number] | (() => number);

/** The wait for what comes in one tick of so many, whichever tick it is: drawn once instead of a chance taken every tick. */
export const oneTickIn = (ticks: number) => (): number => 1 + Math.floor(Math.log(1 - random()) / Math.log(1 - 1 / ticks));

/** Has an NPC do something again and again, for as long as it is there: a wait, and then the thing. */
export const byItself =
    (wait: Wait, does: (npc: Npc) => void | Promise<void>): npcInitActionHandler =>
    async ({ npc }) => {
        try {
            for (;;) {
                await waits(npc, typeof wait === 'function' ? wait() : randomBetween(...wait));
                await does(npc);
            }
        } catch {
            // Gone from the world
        }
    };

/** Talk-to with one who does not turn to the player; a quest that speaks through them answers alone. */
export const unturned = (npcs: string | string[], handler: NpcInteractionActionHook['handler']): TalkHook => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    priority: -20,
    mayPass: true,
    handler,
});
