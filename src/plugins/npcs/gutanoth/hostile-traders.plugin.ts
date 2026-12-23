import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Gu'Tanoth's two ogre traders who sell nothing: asked to talk or trade, each threatens the player and goes for them. Lost City 377's
 * ogre_trader.rs2, whose words the OSRS wiki's Transcript:Ogre trader (rev 15033336) has too. The one at the food stall (875) says
 * the same to both. That the other two ogres there keep shops is the wiki's Ogre trader page.
 */
const threatens = (npcs: string, options: string[], threat: string): NpcInteractionActionHook & { type: 'npc_interaction' } => ({
    type: 'npc_interaction',
    npcs,
    options,
    walkTo: true,
    // A quest that speaks through them answers alone
    priority: -20,
    mayPass: true,
    handler: async ({ player, npc }) => {
        const heard = await dialogue([player, { npc, key: 'ogre' }], [ogre => [Mood.angry, threat]]);
        if (heard && npc.exists) {
            turnOn(npc, player);
        }
    },
});

export default {
    pluginId: 'rs:gutanoth_hostile_traders',
    hooks: [
        threatens(
            'rs:ogre_trader:875',
            ['talk-to', 'trade'],
            `Arr, small thing wants my food, does it? I'll teach you to deal with ogres!`,
        ),
        threatens('rs:ogre_trader:876', ['talk-to'], `Grrr, little animal; I shall destroy you!`),
        threatens('rs:ogre_trader:876', ['trade'], `Trade with me? Who do you think you are?`),
    ],
} satisfies ContentPlugin;
