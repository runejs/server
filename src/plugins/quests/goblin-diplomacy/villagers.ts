import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The armed goblins of the village, who each swear by their general's colour. The words are the OSRS wiki's transcript;
 * it has only the red ones' reason, so the green ones' is Lost City 377's (goblin_armed_green.rs2), as are the moods.
 */
const REASONS = {
    red: `Cos General Bentnoze says so, and he bigger than me.`,
    green: `I forgot now, but General Wartface says it is. So it must be.`,
};

type Colour = keyof typeof REASONS;

/** By the colour of their mail in the 435 cache. */
const VILLAGERS: Record<string, Colour> = {
    'rs:goblin_red_with_sprear': 'red',
    'rs:goblin_red_with_shield': 'red',
    'rs:goblin_green_with_sprear': 'green',
    'rs:goblin_green_with_shield': 'green',
};
export const ARMED_GOBLINS = Object.keys(VILLAGERS);

export const talkToArmedGoblin: npcInteractionActionHandler = async ({ player, npc }) => {
    const colour = VILLAGERS[npc.key];
    await dialogue(
        [player, { npc, key: 'goblin' }],
        [
            goblin => [Mood.goblinchat, colour === 'red' ? `Red armour best!` : `Green armour best.`],
            options => [
                `Why is ${colour} best?`,
                [player => [Mood.confused, `Why is ${colour} best?`], goblin => [Mood.goblinchat, REASONS[colour]]],
                `Err, okay.`,
                [player => [Mood.confused, `Err, okay.`]],
            ],
        ],
    );
};
