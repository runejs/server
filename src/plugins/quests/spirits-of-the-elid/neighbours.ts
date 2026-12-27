import { PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, isDone, stageOf } from './stages';

/**
 * What the rest of Nardah has to say of the curse, of the statue and of the end of it: the OSRS wiki's transcripts of the quest (16 December 2026) and of each of them
 * (August 2025 to September 2026), which are RuneScape's word for word; Usi and Nkuku on the statue by RuneScape's alone. Before the quest they have everyday words, elsewhere.
 *
 * UNVERIFIED (SE-A): all the faces, which are ours. A recording or a film of any of these talks would settle them.
 */
interface OfTheCurse {
    asked: DialogueTree;
    /** Once the spirits have said why. */
    ofTheStatue: DialogueTree;
    lifted: DialogueTree;
}
const HI = 'Hi, I am trying to find the cause of the curse on your town.';
const THREW_IT_AWAY = 'I heard the people of Nardah threw their statue of Elidinis away.';
const HOWS_LIFE = "How's life now the curse has been lifted?";

const friendOfTheMayor: OfTheCurse = {
    asked: [
        player => [Mood.neutral, HI],
        neighbour => [Mood.quiz, 'Ah I see. Awusah has enlisted your help?'],
        player => [Mood.neutral, 'Yes he has.'],
        neighbour => [
            Mood.neutral,
            "Well, I really don't know why it might have happened. Maybe Ghaslor has some ideas. He's very wise and old and is the town's archivist. He lives in the northeast corner of town.",
        ],
    ],
    ofTheStatue: [
        player => [Mood.neutral, THREW_IT_AWAY],
        neighbour => [Mood.quiz, "Yes that's correct. Why do you ask?"],
        player => [Mood.neutral, "I've found out that action seems to have caused this town's curse."],
        neighbour => [
            Mood.neutral,
            "Well, I guess that would be logical conclusion. I don't really know where the statue was thrown. Awusah might know.",
        ],
    ],
    lifted: [player => [Mood.quiz, HOWS_LIFE], neighbour => [Mood.happy, "Much better thanks to you. We're all very impressed."]],
};

const WORDS: Record<string, OfTheCurse> = {
    'rs:habibah': friendOfTheMayor,
    'rs:meskhenet': friendOfTheMayor,
    'rs:zahra': friendOfTheMayor,
    'rs:garai': {
        asked: [
            player => [Mood.neutral, HI],
            neighbour => [Mood.quiz, 'What curse is that?'],
            player => [
                Mood.confused,
                "Don't you know? The curse that has stopped your fountain working and made all the water dry up when you bring it back from the river?",
            ],
            neighbour => [Mood.confused, "Ohh that's because of a curse? I didn't think of that."],
            player => [Mood.quiz, 'So any ideas about the cause of the curse?'],
            neighbour => [Mood.neutral, 'Absolutely none.'],
        ],
        ofTheStatue: [
            player => [Mood.neutral, THREW_IT_AWAY],
            neighbour => [Mood.quiz, 'Did they? What did they want to go and do a thing like that for?'],
            player => [Mood.neutral, 'A Saradominist priest who was staying here told them too.'],
            neighbour => [Mood.quiz, 'There was a Saradominist priest here?'],
            player => [Mood.confused, "You don't seem to notice much. Do you even live here?"],
            neighbour => [Mood.neutral, "Yes, I just don't get out that much."],
        ],
        lifted: [
            player => [Mood.quiz, HOWS_LIFE],
            neighbour => [Mood.shock, "It's been lifted? I hadn't realised. I've still been buying water from Ali the Carter!"],
        ],
    },
    'rs:nkuku': {
        asked: [
            player => [Mood.neutral, HI],
            neighbour => [Mood.sad, "It's terrible isn't it. Surely it is because we let the holy Saradominist priest die."],
        ],
        ofTheStatue: [
            player => [Mood.neutral, THREW_IT_AWAY],
            neighbour => [Mood.neutral, 'Yes, we did. We follow Saradomin now, so we had no use for it.'],
            player => [Mood.quiz, 'But the spirits of the Elid have cursed Nardah for throwing the statue away. Where did you throw it?'],
            neighbour => [Mood.angry, "I don't believe you. I am not going to be swayed into thinking that was the wrong thing to do."],
        ],
        lifted: [
            neighbour => [
                Mood.sad,
                'It still shocks me that the spirits of the river would put such a nasty curse on us for something so small.',
            ],
            player => [Mood.neutral, 'Well strange are the ways of ancient beings such as them.'],
        ],
    },
    'rs:usi': {
        asked: [player => [Mood.neutral, HI], neighbour => [Mood.neutral, "Well I think that's what everyone wants to know."]],
        ofTheStatue: [
            player => [Mood.neutral, THREW_IT_AWAY],
            neighbour => [Mood.neutral, 'Yep we did. Bit of spring cleaning.'],
            player => [Mood.quiz, 'Where did it go?'],
            neighbour => [Mood.neutral, "I don't remember exactly now. Awusah might know."],
        ],
        lifted: [
            neighbour => [Mood.happy, 'The curse has been removed. Word around the town is that you were the one who helped remove it.'],
            player => [
                Mood.happy,
                'Yes that is correct. The spirits of the Elid cursed the town for throwing away a statue to Elidinis. I got it back',
            ],
            neighbour => [Mood.happy, "Well we thank you. You're pretty much a local hero now."],
        ],
    },
};
export const NEIGHBOURS = Object.keys(WORDS);

export const askNeighbour: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (stage < Stage.started) {
        return PASS;
    }
    const { asked, ofTheStatue, lifted } = WORDS[npc.key];
    await dialogue([player, { npc, key: 'neighbour' }], isDone(player) ? lifted : stage >= Stage.heardTheSpirits ? ofTheStatue : asked);
};

const looksIntoIt = (player: Player): boolean => stageOf(player) >= Stage.started && !isDone(player);
const CAUSE = "I am trying to find out the cause of this town's curse.";
const HOWS_BUSINESS = "How's business, now that the curse has gone?";

/** The choice Rokuh's stall has more while the player looks into the curse, and the other it has afterwards. */
export const askRokuh = (player: Player): unknown[] => {
    if (looksIntoIt(player)) {
        return [
            CAUSE,
            [
                player => [Mood.quiz, CAUSE],
                keeper => [
                    Mood.neutral,
                    "I really have no idea. It's most regrettable. Fortunately my innovation with my choc ice invention is helping people stay at least slightly cool.",
                ],
            ] as DialogueTree,
        ];
    }
    return isDone(player)
        ? [
              HOWS_BUSINESS,
              [
                  player => [Mood.quiz, HOWS_BUSINESS],
                  keeper => [
                      Mood.happy,
                      "Ohh as good as ever. The people of Nardah seem to have taken well to the taste of chocolate and iced cream combined and, with the curse gone, all my friends are much happier too, so it's all good.",
                  ],
              ] as DialogueTree,
          ]
        : [];
};

/** What Ali the Carter answers besides, whose business it is that the fountain is dry. */
export const askCarter = (player: Player): DialogueTree =>
    looksIntoIt(player)
        ? [
              player => [Mood.quiz, 'Would you happen to know anything about the curse?'],
              npc => [
                  Mood.neutral,
                  "Yes the people round here can't seem to get the water themselves. It's an ideal business opportunity for one such as myself.",
              ],
              player => [Mood.angry, 'It does seem to be slightly exploiting their unfortunate situation.'],
              npc => [
                  Mood.neutral,
                  "I don't see it like that. Without me they'd be in even more of a mess. I'm doing them a favour and in true Pollnivneachian spirit making a profit along the way.",
              ],
          ]
        : [];

export const isCurseLifted = (player: Player): boolean => isDone(player);
