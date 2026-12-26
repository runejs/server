import type { DialogueTree } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { CASTE_WORDS, casteName, casteOf } from './caste';

/**
 * "What did you call me?", which every TzHaar who talks can be asked: what the player's own caste is, and what the one asked is. The OSRS
 * wiki's transcripts of them; whoever answers is `keeper` in the dialogue.
 */

/** One of the mystics (TzHaar-Mej-Jal, -Kah and -Roh), who has to be asked for the rest. */
export const MEJ_EXPLAINS: DialogueTree = [
    keeper => [Mood.neutral, 'Foolish JalYt, I am TzHaar-Mej, one of the mystics of this city.'],
    options => [
        'What other types are there?',
        [
            player => [Mood.quiz, 'What other types are there?'],
            keeper => [
                Mood.neutral,
                'There are the mighty TzHaar-Ket who guard us, the swift TzHaar-Xil who hunt for our food, and the skilled TzHaar-Hur who craft our homes and tools.',
            ],
        ],
        'Ah ok then.',
        [player => [Mood.neutral, 'Ah ok then.']],
    ],
];

/** One of the crafters (TzHaar-Hur-Tel and -Lek). */
export const HUR_EXPLAINS: DialogueTree = [
    keeper => [Mood.neutral, 'Silly JalYt, I am TzHaar-Hur, one of the crafters for this city.'],
    keeper => [
        Mood.neutral,
        'There are the wise TzHaar-Mej who guide us, the mighty TzHaar-Ket who guard us, and the swift TzHaar-Xil who hunt for our food.',
    ],
];

/** One of the guardians: the banker calls the player daft, the guards silly. */
export const ketExplains = (jalYt: 'Daft' | 'Silly'): DialogueTree => [
    keeper => [Mood.neutral, `${jalYt} JalYt, I am TzHaar-Ket, one of the guardians of our city.`],
    keeper => [
        Mood.neutral,
        'There are the wise TzHaar-Mej who guide us, the swift TzHaar-Xil who hunt for our food, and the skilled TzHaar-Hur who craft our homes and tools.',
    ],
];

export const castesExplained = (player: Player, whatIAm: DialogueTree): DialogueTree => {
    const caste = casteOf(player);
    return [
        player => [Mood.quiz, 'What did you call me?'],
        keeper => [Mood.neutral, `Are you not ${casteName(player)}?`],
        options => [
            `What's a '${caste}'?`,
            [
                player => [Mood.quiz, `What's a '${caste}'?`],
                keeper => [Mood.neutral, `That what you are... ${CASTE_WORDS[caste]}`],
                player => [Mood.neutral, 'Well yes I suppose I am...'],
                keeper => [Mood.neutral, `Then you ${caste}!`],
                options => [
                    'What are you then?',
                    [player => [Mood.quiz, 'What are you then?'], ...whatIAm],
                    'Thanks for explaining it.',
                    [player => [Mood.neutral, 'Thanks for explaining it.']],
                ],
            ],
            'I guess so...',
            [player => [Mood.neutral, 'I guess so...'], keeper => [Mood.neutral, 'Well then, no problems.']],
            "No I'm not!",
            [player => [Mood.angry, "No I'm not!"], keeper => [Mood.neutral, 'What ever you say, crazy JalYt!']],
        ],
    ];
};
