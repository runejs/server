import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { ACROSS_THE_BOOTH, standsBehindBooth, talkToBanker } from '@plugins/objects/bank/bank.plugin';
import { understood } from './ghostspeak';

const GHOST_BANKER = 'rs:ghost_banker';
const talk = understood(talkToBanker);
standsBehindBooth(GHOST_BANKER, talk);

/** Port Phasmatys' banker: any banker's welcome to whoever understands ghosts, and a wail to the rest (OSRS's Transcript:Ghost banker). */
export default {
    pluginId: 'rs:ghost_banker',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: GHOST_BANKER,
            options: 'talk-to',
            walkTo: true,
            priority: -21,
            mayPass: true,
            approachRange: ACROSS_THE_BOOTH,
            handler: talk,
        },
    ],
} satisfies ContentPlugin;
