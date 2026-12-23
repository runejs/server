import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Mort'ton's afflicted, Razmire and Ulsquire among them until they are cured: one to six of their words at random, and what the
 * player makes of it (the OSRS wiki's Transcript:Afflicted, rev 15318039). The cure comes with Shades of Mort'ton.
 *
 * UNVERIFIED (MT-20): no source gives the face, so it is neutral. A recording would settle it.
 */
const WORDS = [`ughugh`, `knows'is`, `nots`, `pirsl`, `wot's`, `zurgle`, `gurghl`, `mee's`, `seysyi`, `sfriess`, `says`];
const MOST_WORDS = 6;

const mutter: npcInteractionActionHandler = async ({ player, npc }) => {
    const phrase = Array.from({ length: randomBetween(1, MOST_WORDS) }, () => WORDS[randomBetween(0, WORDS.length - 1)]).join(' ');
    await dialogue(
        [player, { npc, key: 'afflicted' }],
        [afflicted => [Mood.neutral, `${phrase} @blu@~ This person doesn't make any sense at all. ~`]],
    );
};

export default {
    pluginId: 'rs:mortton_afflicted',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: [
                'rs:afflicted_razmire',
                'rs:afflicted_ulsquire',
                'rs:afflicted',
                'rs:afflicted:1258',
                'rs:afflicted:1261',
                'rs:afflicted:1262',
            ],
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: mutter,
        },
    ],
};
