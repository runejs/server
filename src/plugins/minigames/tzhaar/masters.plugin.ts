import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { CASTE_WORDS, casteName, casteOf } from './caste';
import { MEJ_JAL } from './mej-jal';

/**
 * TzHaar-Mej-Jal talked to, by the Fight Cave: the OSRS wiki's transcript of him, without what came later (buying capes back, 2013;
 * the apprentice, 2015).
 *
 * UNVERIFIED (TZ-7): the faces, which the transcript does not give. A recording of the talk would settle them.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const caste = casteOf(player);
    const tree: DialogueTree = [
        jal => [Mood.quiz, `You want help ${casteName(player)}?`],
        options => [
            'What is this place?',
            [
                player => [Mood.quiz, 'What is this place?'],
                jal => [
                    Mood.neutral,
                    "This is the fight cave, TzHaar-Xil made it for practice, but many JalYt come here to fight too. Just enter the cave and make sure you're prepared.",
                ],
                options => [
                    'Are there any rules?',
                    [
                        player => [Mood.quiz, 'Are there any rules?'],
                        jal => [Mood.neutral, 'Rules? Survival is the only rule in there.'],
                        options => [
                            'Do I win anything?',
                            [
                                player => [Mood.quiz, 'Do I win anything?'],
                                jal => [Mood.neutral, 'You ask a lot of questions. Might give you TokKul if you last long enough.'],
                                player => [Mood.neutral, '...'],
                                jal => [Mood.neutral, 'Before you ask, TokKul is like your Coins.'],
                                jal => [
                                    Mood.neutral,
                                    'Gold is like you JalYt, soft and easily broken, we use hard rock forged in fire like TzHaar!',
                                ],
                            ],
                            'Sounds good.',
                            [player => [Mood.happy, 'Sounds good.']],
                        ],
                    ],
                    'Ok thanks.',
                    [player => [Mood.neutral, 'Ok thanks.']],
                ],
            ],
            'What did you call me?',
            [
                player => [Mood.quiz, 'What did you call me?'],
                jal => [Mood.neutral, `Are you not ${casteName(player)}?`],
                options => [
                    `What's a '${caste}'?`,
                    [
                        player => [Mood.quiz, `What's a '${caste}'?`],
                        jal => [Mood.neutral, `That what you are... ${CASTE_WORDS[caste]}`],
                        player => [Mood.neutral, 'Well yes I suppose I am...'],
                        jal => [Mood.neutral, `Then you ${caste}!`],
                        options => [
                            'What are you then?',
                            [
                                player => [Mood.quiz, 'What are you then?'],
                                jal => [Mood.neutral, 'Foolish JalYt, I am TzHaar-Mej, one of the mystics of this city.'],
                                options => [
                                    'What other types are there?',
                                    [
                                        player => [Mood.quiz, 'What other types are there?'],
                                        jal => [
                                            Mood.neutral,
                                            'There are the mighty TzHaar-Ket who guard us, the swift TzHaar-Xil who hunt for our food, and the skilled TzHaar-Hur who craft our homes and tools.',
                                        ],
                                    ],
                                    'Ah ok then.',
                                    [player => [Mood.neutral, 'Ah ok then.']],
                                ],
                            ],
                            'Thanks for explaining it.',
                            [player => [Mood.neutral, 'Thanks for explaining it.']],
                        ],
                    ],
                    'I guess so...',
                    [player => [Mood.neutral, 'I guess so...'], jal => [Mood.neutral, 'Well then, no problems.']],
                    "No I'm not!",
                    [player => [Mood.angry, "No I'm not!"], jal => [Mood.neutral, 'What ever you say, crazy JalYt!']],
                ],
            ],
            "No I'm fine thanks.",
            [player => [Mood.neutral, "No I'm fine thanks."]],
        ],
    ];
    await dialogue([player, { npc, key: 'jal' }], tree);
};

export default {
    pluginId: 'rs:tzhaar_masters',
    // Behind whatever a quest has them say
    hooks: [{ type: 'npc_interaction', npcs: MEJ_JAL, options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talk }],
} satisfies ContentPlugin;
