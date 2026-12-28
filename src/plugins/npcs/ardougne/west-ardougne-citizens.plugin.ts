import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { plainTalk } from '@plugins/npcs/talk/plain-talk';
import { Mood } from '@plugins/quests/mesanim';
import { isLookingForElena } from '@plugins/quests/plague-city/mourner';

/**
 * The men and women shut up in West Ardougne, who each have one conversation: the OSRS wiki's Transcript:Man (West Ardougne), Man (level 4)
 * and Woman (West Ardougne); who has which, and the moods, by Lost City 377's man.rs2 and woman.rs2. The choices about Elena, and to stand up
 * to the mourners, are there until Plague City's player has found her.
 */
const OUTSIDER: DialogueTree = [
    player => [Mood.happy, `Good day.`],
    npc => [Mood.shock, `An outsider! Can you get me out of this hell hole?`],
    player => [Mood.sad, `Sorry, that's not what I'm here to do.`],
];

const SHUT_IN: DialogueTree = [
    player => [Mood.happy, `Hello there.`],
    npc => [Mood.angry, `Go away. People from the outside shut us in like animals. I have nothing to say to you.`],
];

const kingTyras = (player: Player): DialogueTree => [
    player => [Mood.happy, `Good day.`],
    npc => [Mood.sad, `We don't have good days here anymore. Curse King Tyras.`],
    options => [
        `Oh okay, bad day then.`,
        [player => [Mood.confused, `Oh okay, bad day then.`]],
        `Why, what has he done?`,
        [
            player => [Mood.quiz, `Why, what has he done?`],
            npc => [Mood.angry, `His army curses our city with this plague then wanders off again, leaving us to clear up the pieces.`],
        ],
        ...(isLookingForElena(player)
            ? [
                  `I'm looking for a woman called Elena.`,
                  [player => [Mood.neutral, `I'm looking for a woman called Elena.`], npc => [Mood.neutral, `Not heard of her.`]],
              ]
            : []),
    ],
];

const mourners = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello, how's it going?`],
    npc => [
        Mood.shock,
        `Bah, those mourners... they're meant to be helping us, but I think they're doing more harm here than good. They won't even let me send a letter out to my family.`,
    ],
    ...(isLookingForElena(player)
        ? [
              options => [
                  `Have you seen a lady called Elena around here?`,
                  [
                      player => [Mood.quiz, `Have you seen a lady called Elena around here?`],
                      npc => [Mood.happy, `Yes, I've seen her. Very helpful person.`],
                      npc => [Mood.sad, `Not for the last few days though... I thought maybe she'd gone home.`],
                  ],
                  `You should stand up to them more.`,
                  [player => [Mood.neutral, `You should stand up to them more.`], npc => [Mood.sad, `Oh I'm not one to cause a fuss.`]],
              ],
          ]
        : []),
];

const toughLife = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello, how's it going?`],
    npc => [Mood.sad, `Life is tough.`],
    options => [
        `Yes, living in a plague city must be hard.`,
        [
            player => [Mood.sad, `Yes, living in a plague city must be hard.`],
            npc => [
                Mood.angry,
                `Plague? Pah, that's no excuse for the treatment we've received. It's obvious pretty quickly if someone has the plague.`,
            ],
            npc => [Mood.shifty, `I'm thinking about making a break for it. I'm perfectly healthy, not gonna infect anyone.`],
        ],
        `I'm sorry to hear that.`,
        [player => [Mood.sad, `I'm sorry to hear that.`], npc => [Mood.sad, `Well, ain't much either you or me can do about it.`]],
        ...(isLookingForElena(player)
            ? [
                  `I'm looking for a lady called Elena.`,
                  [
                      player => [Mood.neutral, `I'm looking for a lady called Elena.`],
                      npc => [
                          Mood.neutral,
                          `I've not heard of her. Old Jethick knows a lot of people, maybe he'll know where you can find her.`,
                      ],
                  ],
              ]
            : []),
    ],
];

export default {
    pluginId: 'rs:west_ardougne_citizens',
    hooks: [
        plainTalk(['rs:man:728', 'rs:woman:352'], OUTSIDER),
        plainTalk(['rs:man:729', 'rs:woman:354', 'rs:woman:362'], SHUT_IN),
        plainTalk(['rs:man:351', 'rs:woman:361'], kingTyras),
        plainTalk(['rs:woman:353', 'rs:woman:363'], mourners),
        plainTalk('rs:woman:360', toughLife),
    ],
} as ContentPlugin;
