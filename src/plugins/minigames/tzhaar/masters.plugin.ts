import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { CASTE_WORDS, casteName, casteOf } from './caste';
import { currentChampion } from './fight-pit';
import { MEJ_JAL } from './mej-jal';
import { MEJ_KAH } from './mej-kah';

/**
 * TzHaar-Mej-Jal by the Fight Cave and TzHaar-Mej-Kah by the Fight Pit, talked to: the OSRS wiki's transcripts of them, without what
 * came later (Mej-Jal's buying capes back, 2013, and the apprentice, 2015; Mej-Kah's switch for experience, 2026).
 *
 * UNVERIFIED (TZ-7): the faces, which the transcripts do not give. A recording of the talks would settle them.
 */
interface Master {
    place: string;
    rules: string;
    prize: string;
    /** Of the pit alone: the champion one may ask about. */
    champion?: () => string;
}

const MASTERS: Record<string, Master> = {
    [MEJ_JAL]: {
        place: "This is the fight cave, TzHaar-Xil made it for practice, but many JalYt come here to fight too. Just enter the cave and make sure you're prepared.",
        rules: 'Rules? Survival is the only rule in there.',
        prize: 'You ask a lot of questions. Might give you TokKul if you last long enough.',
    },
    [MEJ_KAH]: {
        place: 'This is the fight pit, TzHaar-Xil made it for their sport but many JalYt come here to fight too. If you are wanting to fight then enter the cage, you will be summoned when next round is ready to begin.',
        rules: 'No rules, you use whatever you want. Last person standing wins and is declared champion, they stay in the pit for next fight.',
        prize: 'You ask a lot of questions. Champion gets TokKul as reward, more fights the more TokKul they get.',
        champion: currentChampion,
    },
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const { place, rules, prize, champion } = MASTERS[npc.key];
    const caste = casteOf(player);
    const aboutThePlace: DialogueTree = [
        player => [Mood.quiz, 'What is this place?'],
        mej => [Mood.neutral, place],
        options => [
            'Are there any rules?',
            [
                player => [Mood.quiz, 'Are there any rules?'],
                mej => [Mood.neutral, rules],
                options => [
                    'Do I win anything?',
                    [
                        player => [Mood.quiz, 'Do I win anything?'],
                        mej => [Mood.neutral, prize],
                        player => [Mood.neutral, '...'],
                        mej => [Mood.neutral, 'Before you ask, TokKul is like your Coins.'],
                        mej => [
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
    ];
    const aboutTheName: DialogueTree = [
        player => [Mood.quiz, 'What did you call me?'],
        mej => [Mood.neutral, `Are you not ${casteName(player)}?`],
        options => [
            `What's a '${caste}'?`,
            [
                player => [Mood.quiz, `What's a '${caste}'?`],
                mej => [Mood.neutral, `That what you are... ${CASTE_WORDS[caste]}`],
                player => [Mood.neutral, 'Well yes I suppose I am...'],
                mej => [Mood.neutral, `Then you ${caste}!`],
                options => [
                    'What are you then?',
                    [
                        player => [Mood.quiz, 'What are you then?'],
                        mej => [Mood.neutral, 'Foolish JalYt, I am TzHaar-Mej, one of the mystics of this city.'],
                        options => [
                            'What other types are there?',
                            [
                                player => [Mood.quiz, 'What other types are there?'],
                                mej => [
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
            [player => [Mood.neutral, 'I guess so...'], mej => [Mood.neutral, 'Well then, no problems.']],
            "No I'm not!",
            [player => [Mood.angry, "No I'm not!"], mej => [Mood.neutral, 'What ever you say, crazy JalYt!']],
        ],
    ];
    const askTheChampion = champion
        ? [
              "Who's the current champion?",
              [
                  player => [Mood.quiz, "Who's the current champion?"],
                  mej => [Mood.neutral, `Ah that would be ${champion()}!`],
              ] as DialogueTree,
          ]
        : [];
    const tree: DialogueTree = [
        mej => [Mood.quiz, `You want help ${casteName(player)}?`],
        options => [
            'What is this place?',
            aboutThePlace,
            ...askTheChampion,
            'What did you call me?',
            aboutTheName,
            "No I'm fine thanks.",
            [player => [Mood.neutral, "No I'm fine thanks."]],
        ],
    ];
    await dialogue([player, { npc, key: 'mej' }], tree);
};

export default {
    pluginId: 'rs:tzhaar_masters',
    // Behind whatever a quest has them say
    hooks: [
        {
            type: 'npc_interaction',
            npcs: [MEJ_JAL, MEJ_KAH],
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: talk,
        },
    ],
} satisfies ContentPlugin;
