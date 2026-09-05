import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { ambientOf, startAmbient } from '@engine/world/actor/ambient/runner';
import { worldClock } from '@plugins/world/world-clock.plugin';
import { randomBetween } from '@engine/util/rng';
import { GUARD_SHEETS, RECRUIT, VETERAN } from './guards.characters';
import { EMOTE } from './guards.topics';

const npcs = [VETERAN, RECRUIT];

/**
 * A guard becomes a background character on the sheet for its rank, on the world's clock.
 */
const guardInitAction: npcInitActionHandler = ({ npc }) => {
    const sheet = GUARD_SHEETS[npc.key];
    if (sheet) {
        startAmbient(npc, sheet, { hour: () => worldClock.hour() });
    }
};

/**
 * How long a guard glares at a would-be thief before going back to its business, and how long the thief is held.
 */
const CAUGHT_TICKS = 3;

const CAUGHT_LINES: Record<string, string[]> = {
    [VETERAN]: ['Oi! Hands off.', "What do you think you're doing?", 'Not today, thief.'],
    [RECRUIT]: ['Hey! I saw that!', 'Sir! Sir! A thief!', "Er... please don't."],
};

/**
 * A hand in a guard's pocket is noticed. The guard stops what it was doing, rounds on the thief and says so; the
 * thief is held for a moment. Thieving itself is not in the game yet, so nothing is ever taken.
 */
const pickpocket: npcInteractionActionHandler = async ({ player, npc }) => {
    const runner = ambientOf(npc);
    runner?.pause();
    npc.face(player, false);

    const lines = CAUGHT_LINES[npc.key] ?? CAUGHT_LINES[VETERAN];
    npc.say(lines[randomBetween(0, lines.length - 1)]);
    npc.playAnimation(EMOTE.angry);
    player.sendMessage('The guard catches your hand.');
    player.delayManager.applyDelay(CAUGHT_TICKS);

    try {
        await npc.tickQueue.requestTicks({ ticks: CAUGHT_TICKS });
    } catch {
        return;
    } finally {
        runner?.resume();
    }
};

export default {
    pluginId: 'promises:custom_guards',
    hooks: [
        {
            type: 'npc_init',
            npcs: npcs,
            handler: guardInitAction,
        },
        {
            type: 'npc_interaction',
            npcs: npcs,
            options: 'pickpocket',
            walkTo: true,
            handler: pickpocket,
        },
    ],
};
