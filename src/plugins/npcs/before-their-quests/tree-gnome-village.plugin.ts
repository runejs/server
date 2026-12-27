import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The Khazard warlord west of West Ardougne, who goes for whoever speaks to him: Lost City 377's khazard_warlord.rs2, as he is to somebody who does not
 * look for the gnomes' orbs; OSRS's transcript matches.
 */
export default {
    pluginId: 'rs:before_tree_gnome_village',
    hooks: [
        plainTalk(
            'rs:khazard_warlord',
            [
                player => [Mood.happy, `Hello, how are you?`],
                npc => [Mood.angry, `Don't speak to me you insignificant wretch! Die in the name of Khazard!`],
            ],
            ({ player, npc }) => npc.exists && turnOn(npc, player),
        ),
    ],
} satisfies ContentPlugin;
