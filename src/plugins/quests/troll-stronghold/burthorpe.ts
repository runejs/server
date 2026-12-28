import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { ownsAny } from '@plugins/combat/core/drop-for';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { LAW_TALISMAN, QUEST_ID, Stage, begins, hasMark, isDone, stageOf } from './stages';

/** What Denulth and Dunstan say of Godric: denulth.rs2 and death_smithy.rs2. They are Death Plateau's people, whose files ask here. */
export const isAfterGodric = (player: Player): boolean => stageOf(player) !== Stage.notStarted && !isDone(player);
export const hasFreedGodric = (player: Player): boolean => stageOf(player) === Stage.freedGodric;
export const hasWonTheirWar = isDone;

export const AFTER_THE_RESCUE: DialogueTree = [
    denulth => [
        Mood.angry,
        `We are busy preparing for an attack by night. Godric knows of a secret entrance to the stronghold. Once we destroy the stronghold Burthorpe will be safe! Friend, we are indebted to you!`,
    ],
    player => [Mood.happy, `Good luck!`],
];

const SORRY = `I'm sorry to hear that.`;
const HELP = `Is there anything I can do to help?`;
/** Both boxes break as on two pictures of 2006 (runeweb.net, by Lost City's own note). */
export const newsOfGodric = (player: Player): DialogueTree => [
    denulth => [Mood.sad, `I'm afraid I have bad news.\nWe made our attack as planned,\nbut we met unexpected resistance.`],
    player => [Mood.neutral, `What happened?`],
    denulth => [
        Mood.sad,
        `We were ambushed by trolls coming from the north.\nThey captured Dunstan's son, Godric, who we enlisted\nat your request; we tried to follow but we were\nrepelled at the foot of their stronghold.`,
    ],
    options => [
        SORRY,
        [player => [Mood.sad, SORRY]],
        HELP,
        [
            player => [Mood.neutral, HELP],
            denulth => [
                Mood.sad,
                `The way to the stronghold is treacherous, friend. Even if you manage to climb your way up, there will be many trolls defending the stronghold.`,
            ],
            options => [
                `I'll get Godric back!`,
                [
                    execute(() => begins(player)),
                    player => [Mood.angry, `I'll get Godric back!`],
                    denulth => [
                        Mood.happy,
                        `God speed friend! I would send some of my men with you, but none of them are brave enough to follow.`,
                    ],
                ],
                `I'm sorry, there's nothing I can do.`,
                [player => [Mood.sad, `I'm sorry, there's nothing I can do.`]],
            ],
        ],
    ],
];

const HURRY = `Hurry, friend! What are you still doing here?`;
export const denulthOnGodric = (player: Player): DialogueTree => {
    switch (stageOf(player)) {
        case Stage.freedGodric:
            return [
                player => [Mood.happy, `I have freed Godric!`],
                denulth => [Mood.happy, `Oh, what great news! You should hurry to tell Dunstan, he will be overjoyed!`],
            ];
        case Stage.enteredPrison:
            return [
                player => [Mood.happy, `I've found my way into the prison.`],
                denulth => [Mood.confused, `...and?`],
                player => [Mood.neutral, `That's all.`],
                denulth => [Mood.sad, `Hurry, friend! Find a way to free Godric!`],
            ];
        case Stage.beatDad:
            return [
                player => [
                    Mood.happy,
                    hasMark(player, 'enteredStronghold') ? `I've found my way into the stronghold!` : `I've defeated the troll champion!`,
                ],
                denulth => [Mood.sad, HURRY],
            ];
        default:
            return [
                denulth => [Mood.neutral, `How are you getting on with rescuing Godric?`],
                ...(ownsAny(player, 'rs:climbing_boots')
                    ? [
                          player => [Mood.happy, `I've got some climbing boots.`],
                          denulth => [Mood.sad, `Then hurry, friend! What are you still doing here?`],
                      ]
                    : [
                          player => [Mood.neutral, `I haven't found a way to climb up yet.`],
                          denulth => [Mood.sad, `Hurry, friend! Who knows what they'll do with Godric?`],
                      ]),
            ];
    }
};

export const ASKS_AFTER_GODRIC: DialogueTree = [
    dunstan => [Mood.neutral, `Have you managed to rescue Godric yet?`],
    player => [Mood.sad, `Not yet.`],
    dunstan => [Mood.sad, `Please hurry! Who knows what they will do to him? Is there anything I can do in the meantime?`],
];

/** He has thanked them, in whole or not: the rest is theirs. */
const thanked = new WeakSet<Player>();
export const thanksForGodric = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Has Godric returned home?`],
    dunstan => [Mood.happy, `He is safe and sound, thanks to you my friend!`],
    player => [Mood.happy, `I'm glad to hear it.`],
    execute(() => thanked.add(player)),
    dunstan => [
        Mood.happy,
        `I have very little to offer you in way of thanks, but perhaps you will accept this family heirloom. It was found by my great-great-grandfather, but we still don't have any idea what it does.`,
    ],
];
export const handsHeirloom = (player: Player): void => {
    if (thanked.delete(player) && hasFreedGodric(player)) {
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};

export const IS_SERGEANT: DialogueTree = [
    dunstan => [Mood.happy, `He is getting on fine! He has just been promoted to Sergeant! I'm really proud of him!`],
    player => [Mood.happy, `I'm happy for you!`],
];

export const ANOTHER_TALISMAN = `Can I have another law talisman?`;
export const mayHaveTalisman = (player: Player): boolean => isDone(player) && !ownsAny(player, LAW_TALISMAN);
/**
 * "You can get your law talisman back from Dunstan" (the RuneScape wiki, 1 August 2007), and for nothing: Old School's 1,000 coins came with a patch of
 * 23 May 2013.
 */
export const givesTalisman = (player: Player): DialogueTree => [
    player => [Mood.neutral, ANOTHER_TALISMAN],
    dunstan => [Mood.neutral, `Well, I've got one here you can have if you'd like it?`],
    player => [Mood.happy, `Yes, I'll take it.`],
    ...(player.inventory.hasSpace()
        ? [
              execute(() => {
                  if (mayHaveTalisman(player) && player.giveItem({ itemId: gameId(LAW_TALISMAN), amount: 1 })) {
                      player.sendMessage('Dunstan hands you a law talisman.');
                  }
              }),
              item => [LAW_TALISMAN, `Dunstan hands you a law talisman.`, { scale: 250 }],
              player => [Mood.neutral, `Thanks.`],
          ]
        : [dunstan => [Mood.sad, `Looks like you don't have any room to carry it just now, come back when you do.`]]),
];
export const givesHeirloom = (player: Player): void => giveOrDrop(player, { itemId: gameId(LAW_TALISMAN), amount: 1 });
