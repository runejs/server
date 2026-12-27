import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { SOLE, STATUETTE, Stage, carries, isDone, reaches, stageOf } from './stages';

/**
 * The crevice genie of Nardah, who collects soles: OSRS 1788, t5439 to t5489, with its faces, and 3199, t9941 to t10260; what was asked in neither is the OSRS wiki's transcript of the quest (16
 * December 2026).
 *
 * UNVERIFIED (SE-A): the faces of what is not in the recordings, which are ours. A recording or a film of those talks would settle them.
 */
export const GENIE = 'rs:genie:3022';

const wantsTheStatue = (player: Player): boolean =>
    !isDone(player) && stageOf(player) >= Stage.knowsOfTheCrevice && stageOf(player) < Stage.hasStatuette;

const mustBeOff: DialogueTree = [
    player => [Mood.neutral, 'Well I must be off now.'],
    genie => [Mood.laugh, 'Yes, run. Ruuuun in fear of.. The crevice genie of Nardah! Muhahaha!'],
];

const removesSoles: DialogueTree = [
    player => [Mood.quiz, "How am I meant to remove someone's soul?"],
    genie => [Mood.neutral, "Oh that's easy. In my experience soles are very easy to remove with just a knife."],
];

const names = (player: Player): DialogueTree => [
    options => [
        "Isn't that a little harsh?",
        [
            player => [Mood.quiz, "Isn't that a little harsh?"],
            genie => [
                Mood.neutral,
                "I wouldn't have said so. It seems a perfectly reasonable thing to request to me. I can think of many things a lot worse I could have asked for.",
            ],
            leadTo(names),
        ],
        "How am I meant to remove someone's soul?",
        [...removesSoles, leadTo(names)],
        'Ok I agree to the deal.',
        [execute(() => reaches(player, Stage.dealt)), player => [Mood.neutral, 'Ok I agree to the deal.']],
        'No way am I agreeing to that.',
        [
            player => [Mood.angry, 'No way am I agreeing to that.'],
            genie => [Mood.neutral, "Ah well it's your loss. No sole, then no statuette."],
        ],
    ],
];

const bargains = (player: Player): DialogueTree => [
    player => [Mood.quiz, 'Maybe I can make a deal for the statuette?'],
    genie => [
        Mood.shifty,
        "Hmm a deal eh? I think we can come to some sort of arrangement. I'll give you the valuable statuette in return for, let me think ....",
    ],
    genie => [Mood.laugh, 'How about I give you the statue in exchange for the sole of the mayor of Nardah?'],
    ...names(player),
];

const AFTER_A_STATUE = "I'm after a statue that was thrown down here.";
const afterTheStatue = (player: Player): unknown[] =>
    wantsTheStatue(player)
        ? [
              AFTER_A_STATUE,
              [
                  player => [Mood.quiz, AFTER_A_STATUE],
                  genie => [
                      Mood.shifty,
                      "Ahh yes someone did drop a statue on my head recently. Very nice workmanship, looks quite old and valuable too. I'm surprised someone threw it away!",
                  ],
                  genie => [
                      Mood.happy,
                      'I have accepted it as a gift as they clearly respect my terrible powers. They seek to keep me at bay by giving me valuables.',
                  ],
                  options => [
                      'Maybe I can make a deal for it?',
                      bargains(player),
                      "I'm not sure they know you're down here.",
                      [
                          player => [Mood.shifty, "I'm not sure they know you're down here."],
                          genie => [Mood.angry, "Silence cur! They fear and respect me and that's an end to it."],
                          ...bargains(player),
                      ],
                  ],
              ],
          ]
        : [];

const A_WISH = "You're a genie, grant me a wish.";
const grantsNone = (player: Player): DialogueTree => [
    player => [Mood.happy, A_WISH],
    genie => [
        Mood.angry,
        "Not all genies are goody two shoes who go round granting wishes. It's something that my pathetic brother does to make people like him, but that's not my style.",
    ],
    genie => [
        Mood.shifty,
        'I like to think of myself more as an evil and scary sort of genie, who people talk about in hushed and fearful tones.',
    ],
    options => [
        'Well you seem quite scary.',
        [
            player => [Mood.happy, 'Well you seem quite scary.'],
            genie => [Mood.happy, 'Why thank you, I put a lot of effort into my terrifyingness.'],
            genie => [Mood.angry, "Wait! Did you say quite scary? I'll have you know I am VERY scary!"],
            player => [Mood.confused, "Erm yes that's what I meant."],
            options => [
                ...afterTheStatue(player),
                'Why are you sitting here in the dark.',
                [leadTo(sitsInTheDark)],
                'Well I must be off now.',
                mustBeOff,
            ],
        ],
        ...afterTheStatue(player),
        'Why are you sitting here in the dark.',
        [leadTo(sitsInTheDark)],
        'Well I must be off now.',
        mustBeOff,
    ],
];

const sitsInTheDark = (player: Player): DialogueTree => [
    player => [Mood.quiz, 'Why are you sitting here in the dark?'],
    genie => [Mood.shifty, 'Two reasons really. Firstly, I can see in the dark, so light or dark makes little difference to me.'],
    genie => [
        Mood.happy,
        "Lastly, I gather it's normal for powerful terrifying creatures to lurk around in dark caves, so I found this one to lurk in myself, nice isn't it?",
    ],
    ...likesTheDark(player, true),
];

const likesTheDark = (player: Player, withSnakes: boolean): DialogueTree => [
    options => [
        ...(withSnakes
            ? [
                  'Very pleasant, the snakes are a nice touch.',
                  [
                      player => [Mood.happy, 'Very pleasant, the snakes are a nice touch.'],
                      genie => [
                          Mood.shifty,
                          "Why do I get the sense that I'm not being taken seriously here? Please try to remember I am very dangerous and not to be trifled with.",
                      ],
                      leadTo(player => likesTheDark(player, false)),
                  ],
              ]
            : []),
        ...afterTheStatue(player),
        A_WISH,
        [leadTo(grantsNone)],
        'Well I must be off now.',
        mustBeOff,
    ],
];

const threatens = (player: Player): DialogueTree => [
    genie => [
        Mood.angry,
        "I am a mighty and powerful genie. Why do you come here? Speak now or I'll have to think of something exceedingly nasty to do to you.",
    ],
    options => [
        ...afterTheStatue(player),
        A_WISH,
        [leadTo(grantsNone)],
        'Why are you sitting here in the dark?',
        [leadTo(sitsInTheDark)],
        "I'm just looking around.",
        [
            player => [Mood.happy, "I'm just looking around."],
            genie => [
                Mood.neutral,
                "I don't know about that. I can't have just anybody traipsing in here. I have a reputation to keep you see.",
            ],
            genie => [
                Mood.shifty,
                "Actually I'll tell you what, you can hang around here for a bit, but be sure to spread the word about what a terrifying experience you had when you ran into... The crevice genie of Nardah!",
            ],
            player => [Mood.confused, '...Ok I think I can manage that.'],
        ],
    ],
];

/** The sole goes and the statuette comes, told in one box. */
const trades = (player: Player): DialogueTree => [
    execute(() => {
        player.removeFirstItem(SOLE);
        giveOrDrop(player, { itemId: gameId(STATUETTE), amount: 1 });
        reaches(player, Stage.hasStatuette);
    }),
    item => [STATUETTE, 'You trade the sole for the statuette.'],
];

const waitsForTheSole = (player: Player): DialogueTree => [
    genie => [Mood.quiz, 'Do you have the sole of Awusah, so that we can make our trade?'],
    ...(carries(player, SOLE)
        ? [
              player => [Mood.happy, 'Yes I have it here.'],
              genie => [Mood.happy, "Ah excellent, here's the statuette then."],
              ...trades(player),
              player => [
                  Mood.quiz,
                  "So um, why do you need part of Awusah's footwear anyway? I hope you're not going to do some nasty magic on his feet or something.",
              ],
              genie => [
                  Mood.neutral,
                  "I hadn't thought of that. I just read that a lot of the most powerful beings are collecting soles these days. I haven't really got many yet though. You provided me with an opportunity to expand my collection.",
              ],
          ]
        : [
              options => [
                  "How am I meant to remove someone's soul?",
                  removesSoles,
                  "I'm still working on it.",
                  [
                      player => [Mood.neutral, "I'm still working on it."],
                      genie => [Mood.neutral, 'Well no rush, I quite like the statuette too.'],
                  ],
                  "No, it's not an easy thing to get.",
                  [
                      player => [Mood.sad, "No, it's not an easy thing to get."],
                      genie => [Mood.laugh, "Haha, even a pathetic human should be able to manage to get another human's sole."],
                  ],
              ],
          ]),
];

const hasItBack = (player: Player): DialogueTree => [
    player => [Mood.sad, 'I have lost my statuette.'],
    genie => [
        Mood.happy,
        'Well fortunately for you, I am a mighty and powerful genie and managed to reacquire it. I will give it to you for another sole.',
    ],
    ...(carries(player, SOLE)
        ? [
              player => [Mood.happy, 'Yes I have one here.'],
              genie => [Mood.happy, "Ah excellent here's the statuette then."],
              ...trades(player),
              genie => [Mood.happy, "It's good doing business with you again."],
          ]
        : [player => [Mood.neutral, 'I will go and get one then.'], genie => [Mood.happy, 'Great! Another one for my collection.']]),
];

export const talkToGenie: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    const isLost = !isDone(player) && stage >= Stage.hasStatuette && !carries(player, STATUETTE) && !player.bank.has(STATUETTE);
    const talk = isLost ? hasItBack(player) : !isDone(player) && stage === Stage.dealt ? waitsForTheSole(player) : threatens(player);
    await dialogue([player, { npc, key: 'genie' }], talk);
};
