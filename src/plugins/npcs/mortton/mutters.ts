import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * What Mort'ton's afflicted say, Razmire and Ulsquire among them until they are cured: one to six of their words at random, and what the
 * player makes of it (Lost City 289's afflicted.rs2; the words and the face as in OSRS 1846, t7395).
 */
const WORDS = [`ughugh`, `knows'is`, `nots`, `pirsl`, `wot's`, `zurgle`, `gurghl`, `mee's`, `seysyi`, `sfriess`, `says`];
const MOST_WORDS = 6;

export const mutters: npcInteractionActionHandler = async ({ player, npc }) => {
    const phrase = Array.from({ length: randomBetween(1, MOST_WORDS) }, () => WORDS[randomBetween(0, WORDS.length - 1)]).join(' ');
    await dialogue(
        [player, { npc, key: 'afflicted' }],
        [afflicted => [Mood.shock, phrase], afflicted => [Mood.shock, `<col=000080>~ This person doesn't make any sense at all. ~</col>`]],
    );
};
