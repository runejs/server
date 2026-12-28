import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { byItself, pick, unturned } from '../by-itself';
import { snoresInSleep } from '../snoring';

/**
 * The guard asleep in Port Sarim's jail (2704, Jagex's jail_guard_sleeping; the lookout on its roof is 2705): heard every 5, 6 or 7 ticks,
 * one as often as another (OSRS, 718 snores in 11 recordings). What he mumbles to a click, and that he is let sleep, is the OSRS wiki's
 * Transcript:Guard (Port Sarim, sleeping).
 *
 * UNVERIFIED (MT-86): the mumbles in 2006, how often each, and the player's face. A film or a recording of a click on him would settle it.
 */
const SLEEPER = 'rs:guard:2704';
const SNORES_EVERY = [5, 7] as const;
const MUMBLES = ['Guh... mwww... zzzzz...', 'Hmph... heh heh heh...', 'Mmmm... big pint of beer... kebab...', 'Mmmmmm... donuts...'];

export default {
    pluginId: 'rs:sleeping_guard',
    hooks: [
        { type: 'npc_init', npcs: SLEEPER, handler: byItself(SNORES_EVERY, snoresInSleep) },
        unturned(SLEEPER, async ({ player, npc }) => {
            npc.say(pick(MUMBLES));
            await dialogue([player], [player => [Mood.neutral, 'Maybe I should let him sleep.']]);
        }),
    ],
} satisfies ContentPlugin;
