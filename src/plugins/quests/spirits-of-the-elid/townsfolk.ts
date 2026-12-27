import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { isWoman } from '@plugins/random-events/core/manners';
import { BALLAD, STATUETTE, Stage, carries, isDone, reaches, stageOf } from './stages';

/**
 * Ghaslor, who keeps the ballad (OSRS 1788, t4799 to t4813), Shiratti, who keeps the shrine, and what others of Nardah know of the curse. What is not recorded is the
 * OSRS wiki's transcript of the quest and of the two (December 2025 and 2026).
 *
 * UNVERIFIED (SE-A): the faces of what is not in the recording, which are ours. A recording or a film of those talks would settle them.
 */
export const GHASLOR = 'rs:ghaslor_the_elder';
export const SHIRATTI = 'rs:shiratti_the_custodian';
const CAUSE = "I am trying to find out the cause of this town's curse.";

const handsOverTheBallad = (player: Player): DialogueTree => [
    player => [Mood.quiz, 'River spirits, what are they?'],
    ghaslor => [
        Mood.neutral,
        "They're the guardians of the source of the river Elid, they'll know of our curse, seeing as it's related to water we bring from the river. It's said that nothing happens on the river that they don't know about.",
    ],
    player => [Mood.quiz, 'So would it be possible for me to find these spirits and ask them what is going on?'],
    ghaslor => [
        Mood.shifty,
        "Ahh now the spirits are something which no one from here have seen in a good long time, certainly not in my lifetime, I don't think even in my own grandfather's lifetime.",
    ],
    ghaslor => [Mood.shifty, "Most the younger people of this town don't even remember that the spirits even exist."],
    ghaslor => [Mood.neutral, 'Here I have something around here somewhere which may be of interest to you.'],
    ghaslor => [Mood.happy, 'Aha yes here it is, the ballad of Jareesh. This tells of a previous quest to try and find the spirits.'],
    execute(() => {
        if (!carries(player, BALLAD)) {
            giveOrDrop(player, { itemId: gameId(BALLAD), amount: 1 });
        }
        reaches(player, Stage.hasBallad);
    }),
    item => [BALLAD, 'Ghaslor hands you a scroll.'],
    player => [Mood.happy, 'Thank you very much for your help.'],
];

const knowsOfTheRiver = (player: Player): DialogueTree => [
    ghaslor => [Mood.happy, 'Good day to you.'],
    options => [
        CAUSE,
        [
            player => [Mood.quiz, CAUSE],
            ghaslor => [Mood.neutral, "Oh that's something which no one but the gods and the river spirits seem to know."],
            options => [
                'River spirits, what are they?',
                handsOverTheBallad(player),
                'Thanks for your help.',
                [player => [Mood.happy, 'Thanks for your help.']],
            ],
        ],
        'How are things?',
        [
            player => [Mood.quiz, 'How are things?'],
            ghaslor => [
                Mood.sad,
                "Lousy, young people have no respect for their elders, there's too many confusing newfangled magic carpets and snake charmers around these days and now we don't even have any water.",
            ],
            player => [Mood.neutral, 'Well I hope things pick up for you.'],
        ],
    ],
];

const hearsOfTheSpirits: DialogueTree = [
    ghaslor => [Mood.happy, 'Good day to you.'],
    ghaslor => [Mood.quiz, "Any progress on uncovering the town's curse yet?"],
    player => [Mood.happy, 'Yes some actually. I managed to speak to the river spirits you told me about.'],
    ghaslor => [Mood.shock, "You actually managed to find them? I'm impressed. As I say - no one has seen them in many many years."],
    player => [
        Mood.neutral,
        'Yes the spirits told me that the town is cursed because you guys have thrown away a statuette to the goddess Elidinis.',
    ],
    ghaslor => [
        Mood.sad,
        "Ah yes I heard a group led by that Saradominist priest went into the shrine and removed the Statuette. It all seemed a bit unnecessary to me. Didn't realise it would curse us though.",
    ],
    ghaslor => [Mood.neutral, 'I have no idea what they did with it afterwards.'],
];

const youngPerson = (player: Player): string => `Good day to you young ${isWoman(player) ? 'lady' : 'man'}.`;

/** RuneScape's transcript (15 June 2020): Old School's has nothing for it. */
const isNobodyYouKnow = (player: Player): DialogueTree => [
    ghaslor => [Mood.happy, youngPerson(player)],
    player => [Mood.neutral, "Hello, I'm an adventurer in search of err.. adventure."],
    ghaslor => [
        Mood.neutral,
        "Well I'm Ghaslor, the oldest person in this here town and keeper of some of the lores and histories of our village. If you're new around here I'd go talk to the mayor.",
    ],
    player => [Mood.neutral, 'Thanks, I might go and look him up then.'],
];

const isMostlyHappy = (player: Player): DialogueTree => [
    ghaslor => [Mood.happy, youngPerson(player)],
    ghaslor => [Mood.happy, "I'm happy that we have our water back, thanks for your help."],
    player => [Mood.happy, "Well it's good to see you happy."],
    ghaslor => [
        Mood.neutral,
        'Mostly happy, but young people have no respect for their elders, theres too many confusing newfangled magic carpets and snake charmers around these days. I remember when this used to be fields.',
    ],
    player => [Mood.quiz, 'It used to be fields?'],
    ghaslor => [Mood.neutral, 'Well no admittedly it used to be sand, just like it is now, but let an old man have his grumble.'],
];

export const talkToGhaslor: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const talk = isDone(player)
        ? isMostlyHappy(player)
        : stage >= Stage.heardTheSpirits
          ? hearsOfTheSpirits
          : stage >= Stage.started
            ? knowsOfTheRiver(player)
            : isNobodyYouKnow(player);
    await dialogue([player, { npc, key: 'ghaslor' }], talk);
};

const keepsTheShrine = (player: Player): DialogueTree => [
    options => [
        ...(stageOf(player) >= Stage.started
            ? [
                  CAUSE,
                  [
                      player => [Mood.quiz, CAUSE],
                      shiratti => [Mood.angry, "Well with the moral standards of this town lately, I'm hardly surprised."],
                      player => [Mood.quiz, 'Why, what have they been up to?'],
                      shiratti => [Mood.angry, 'Nothing someone like you would understand.'],
                  ],
              ]
            : []),
        'Good day to you.',
        [
            player => [Mood.happy, 'Good day to you.'],
            shiratti => [
                Mood.angry,
                "Be Careful in here and don't touch anything! There's some old and valuable artefacts around here. Careless outsiders.. you're always coming in and making a mess of things!",
            ],
            player => [Mood.neutral, "Ok calm down, I'm not going to touch anything."],
            shiratti => [Mood.angry, "Yes, good don't."],
        ],
        'What is this building?',
        [
            player => [Mood.quiz, 'What is this building?'],
            shiratti => [Mood.neutral, 'This is our local shrine to She.'],
            player => [Mood.quiz, 'What do you mean by She?'],
            shiratti => [
                Mood.angry,
                "Such ignorance! I suppose I should come to expect it. People are forgetting the old ways of the desert around here. But then.. What do those bureaucratic fools in Menaphos expect! If they're going to take so long to send us a new priestess of She. Do you know we haven't had one for five years now!",
            ],
            player => [Mood.confused, "Errm you still haven't told me what you mean by She."],
            shiratti => [
                Mood.angry,
                'She! Otherwise know as Elidinis, Goddess of growth and fertility, Lady of the river, Wife of Tumeken, Flower of the desert, Mother of Icthlarin.',
            ],
            player => [Mood.confused, 'That all sounds very confusing, I might just call her Elidinis for short.'],
        ],
        ...(stageOf(player) >= Stage.started
            ? [
                  'What is that key on display?',
                  [
                      player => [Mood.quiz, 'What is that key on display?'],
                      shiratti => [Mood.angry, "That's a very valuable artefact. Keep your hands off it."],
                      player => [Mood.neutral, '..I just wanted to know what it did.'],
                      shiratti => [
                          Mood.angry,
                          "That's the key to the holy chambers of the great and mighty Spirits of the Elid, and it's staying right there. There are other holy items about this building and keep your hands off them too, but most definitely keep your hands off the key. People already meddle too much with the affairs of the shrine.",
                      ],
                  ],
              ]
            : []),
    ],
];

const hearsSheWasRight: DialogueTree = [
    player => [Mood.neutral, "I'm told that a statuette was removed from this temple."],
    shiratti => [
        Mood.angry,
        "Yes, that Saradominist priest brought a group of the villagers in here. Took it by force as far as I'm concerned. I'm not at all happy, standards have been slipping here for a while, but that was going too far.",
    ],
    shiratti => [Mood.angry, "It's an insult to She!"],
    player => [Mood.quiz, 'Who?'],
    shiratti => [
        Mood.angry,
        'She! Elidinis! Goddess of growth and fertility! Lady of the River, Wife of Tumeken, Flower of the Desert. Mother of Icthlarin!',
    ],
    player => [
        Mood.neutral,
        "..Ah yes, that She. Well you're right, that would be an insult to Elidinis. In fact it seems that affront is what has brought the curse upon this village.",
    ],
    shiratti => [
        Mood.neutral,
        "Well you know I suspected that all along, but does anyone listen to me anymore? No! Well I'm impressed you've come to the same conclusion as me, maybe I underestimated you.",
    ],
    player => [Mood.quiz, "Er, why didn't you tell me about your suspicions when I was asking around about the curse then?"],
    shiratti => [
        Mood.sad,
        "I have to apologise. We've already had one outsider around stirring trouble, which caused this whole mess in the first place. I feared that you were coming to force your ways on us.",
    ],
    player => [Mood.neutral, "No I'm here to help."],
    shiratti => [Mood.happy, "Well I'm grateful, anything you can do to find the statuette would be appreciated."],
];

const seesTheStatuette: DialogueTree = [
    player => [Mood.happy, 'I have got the statuette.'],
    shiratti => [
        Mood.happy,
        "That is great news! I could kiss you, but they don't allow shrine custodians to engage in that sort of behaviour. You should put the statuette back on its plinth.",
    ],
];

const hearsItIsLost: DialogueTree = [
    player => [Mood.sad, 'Well I found the statuette, but I lost it again.'],
    shiratti => [Mood.sad, 'That is not good. I hope you find it again so that we can be freed from this awful curse.'],
];

const isThankful: DialogueTree = [
    shiratti => [
        Mood.happy,
        'Thanks for returning the statuette. You have freed us of our curse. May you forever be considered a friend of Elidinis and her followers.',
    ],
];

export const talkToShiratti: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const talk = isDone(player)
        ? isThankful
        : stage >= Stage.hasStatuette
          ? carries(player, STATUETTE)
              ? seesTheStatuette
              : hearsItIsLost
          : stage >= Stage.heardTheSpirits
            ? hearsSheWasRight
            : keepsTheShrine(player);
    await dialogue([player, { npc, key: 'shiratti' }], talk);
};

/** Those who have but a word to say of it, from the mayor's asking until it is over. */
export const NEIGHBOURS = ['rs:garai', 'rs:nkuku', 'rs:usi', 'rs:habibah', 'rs:meskhenet', 'rs:zahra'];
const FRIENDS_OF_THE_MAYOR = ['rs:habibah', 'rs:meskhenet', 'rs:zahra'];
const HI = 'Hi, I am trying to find the cause of the curse on your town.';

const word = (key: string, stage: number): DialogueTree => {
    if (FRIENDS_OF_THE_MAYOR.includes(key)) {
        return stage >= Stage.heardTheSpirits
            ? [
                  player => [Mood.neutral, 'I heard the people of Nardah threw their statue of Elidinis away.'],
                  neighbour => [Mood.quiz, "Yes that's correct. Why do you ask?"],
                  player => [Mood.neutral, "I've found out that action seems to have caused this town's curse."],
                  neighbour => [
                      Mood.neutral,
                      "Well, I guess that would be logical conclusion. I don't really know where the statue was thrown. Awusah might know.",
                  ],
              ]
            : [
                  player => [Mood.neutral, HI],
                  neighbour => [Mood.quiz, 'Ah I see. Awusah has enlisted your help?'],
                  player => [Mood.neutral, 'Yes he has.'],
                  neighbour => [
                      Mood.neutral,
                      "Well, I really don't know why it might have happened. Maybe Ghaslor has some ideas. He's very wise and old and is the town's archivist. He lives in the northeast corner of town.",
                  ],
              ];
    }
    switch (key) {
        case 'rs:garai':
            return [
                player => [Mood.neutral, HI],
                neighbour => [Mood.quiz, 'What curse is that?'],
                player => [
                    Mood.confused,
                    "Don't you know? The curse that has stopped your fountain working and made all the water dry up when you bring it back from the river?",
                ],
                neighbour => [Mood.confused, "Ohh that's because of a curse? I didn't think of that."],
                player => [Mood.quiz, 'So any ideas about the cause of the curse?'],
                neighbour => [Mood.neutral, 'Absolutely none.'],
            ];
        case 'rs:nkuku':
            return [
                player => [Mood.neutral, HI],
                neighbour => [Mood.sad, "It's terrible isn't it. Surely it is because we let the holy Saradominist priest die."],
            ];
        default:
            return [player => [Mood.neutral, HI], neighbour => [Mood.neutral, "Well I think that's what everyone wants to know."]];
    }
};

export const askNeighbour: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'neighbour' }], word(npc.key, stageOf(player)));
};
