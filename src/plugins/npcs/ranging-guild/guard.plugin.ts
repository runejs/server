import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Ranging Guild's guards (678). No OSRS transcript records them (Transcript:Guard is Falador's), so their talk is
 * Lost City 377's guard.rs2 (289's), moods and all.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'guard' }],
        [player => [Mood.happy, `Hello there.`], guard => [Mood.neutral, `Greetings, traveller. Enjoy your time at the Ranging Guild.`]],
    );
};

export default {
    pluginId: 'rs:ranging_guild_guard',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:guard:678', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
