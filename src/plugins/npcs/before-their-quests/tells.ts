import type { TalkHook } from '../talk/plain-talk';

/** Somebody who will not talk: a line in the chatbox, and no more. A quest that speaks through them answers alone. */
export const tells = (npcs: string | string[], line: string): TalkHook => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    priority: -20,
    mayPass: true,
    handler: ({ player }) => player.sendMessage(line),
});
