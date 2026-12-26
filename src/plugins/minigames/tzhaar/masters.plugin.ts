import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { casteName } from './caste';
import { MEJ_EXPLAINS, castesExplained } from './caste-talk';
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
    const aboutThePlace: DialogueTree = [
        player => [Mood.quiz, 'What is this place?'],
        keeper => [Mood.neutral, place],
        options => [
            'Are there any rules?',
            [
                player => [Mood.quiz, 'Are there any rules?'],
                keeper => [Mood.neutral, rules],
                options => [
                    'Do I win anything?',
                    [
                        player => [Mood.quiz, 'Do I win anything?'],
                        keeper => [Mood.neutral, prize],
                        player => [Mood.neutral, '...'],
                        keeper => [Mood.neutral, 'Before you ask, TokKul is like your Coins.'],
                        keeper => [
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
    const aboutTheName = castesExplained(player, MEJ_EXPLAINS);
    const askTheChampion = champion
        ? [
              "Who's the current champion?",
              [
                  player => [Mood.quiz, "Who's the current champion?"],
                  keeper => [Mood.neutral, `Ah that would be ${champion()}!`],
              ] as DialogueTree,
          ]
        : [];
    const tree: DialogueTree = [
        keeper => [Mood.quiz, `You want help ${casteName(player)}?`],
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
    await dialogue([player, { npc, key: 'keeper' }], tree);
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
