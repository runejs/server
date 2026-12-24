import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Velrak the explorer, in the Black Knights' jail under Taverley, who gives whoever gets to him the dusty key to the dungeon's
 * deep half. His words are recorded (OSRS 3279, ticks 4498 to 4518), but for his refusal and what he says to one who carries the
 * key, which are the OSRS wiki's transcript; Lost City 377 has them all, and the faces.
 */
const VELRAK = 'rs:velrak_the_explorer';
const DUSTY_KEY = 'rs:dusty_key';

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'velrak' }];
    if (player.inventory.has(DUSTY_KEY)) {
        await dialogue(participants, [
            player => [Mood.quiz, `Are you still here?`],
            velrak => [Mood.sad, `Yes... I'm still plucking up the courage to run out past those Black Knights...`],
        ]);
        return;
    }
    await dialogue(participants, [
        velrak => [Mood.happy, `Thank you for rescuing me! It isn't very comfy in this cell!`],
        options => [
            `So... do you know anywhere good to explore?`,
            [
                player => [Mood.quiz, `So... do you know anywhere good to explore?`],
                velrak => [
                    Mood.sad,
                    `Well, this dungeon was quite good to explore ...until I got captured, anyway. I was given a key to an inner part of this dungeon by a mysterious cloaked stranger!`,
                ],
                velrak => [
                    Mood.sad,
                    `It's rather tough for me to get that far into the dungeon however... I just keep getting captured! Would you like to give it a go?`,
                ],
                options => [
                    `Yes please!`,
                    [
                        player => [Mood.happy, `Yes please!`],
                        execute(() => giveOrDrop(player, { itemId: gameId(DUSTY_KEY), amount: 1 })),
                        item => [DUSTY_KEY, `Velrak reaches somewhere mysterious and passes you a key.`],
                    ],
                    `No, it's too dangerous for me too.`,
                    [player => [Mood.confused, `No, it's too dangerous for me too.`], velrak => [Mood.neutral, `I don't blame you!`]],
                ],
            ],
            `Do I get a reward for freeing you?`,
            [
                player => [Mood.quiz, `Do I get a reward? For freeing you and all...`],
                velrak => [Mood.sad, `Well... not really... The Black Knights took all of my stuff before throwing me in here to rot!`],
            ],
        ],
    ]);
};

export default {
    pluginId: 'rs:velrak_the_explorer',
    hooks: [{ type: 'npc_interaction', npcs: VELRAK, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
} as ContentPlugin;
