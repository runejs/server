import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { LOGS, Stage, drawsX, goesFrom, stageOf } from './stages';

/** Commander Montai on the battlefield, who wants six logs, and then to know where to aim: commander_montai.rs2. UNVERIFIED (CQ-120). */
export const LOGS_WANTED = 6;

const wantsLogs = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    ...(player.inventory.amount(gameId(LOGS)) < LOGS_WANTED
        ? [
              montai => [Mood.neutral, `Hello again, we're still desperate for wood soldier. We need six loads of normal logs.`],
              player => [Mood.neutral, `I'll see what I can do.`],
              montai => [Mood.neutral, `Thank you.`],
          ]
        : [
              montai => [Mood.neutral, `Hello again, we're still desperate for wood soldier.`],
              execute(() => {
                  for (let log = 0; log < LOGS_WANTED; log++) {
                      player.removeFirstItem(gameId(LOGS));
                  }
                  goesFrom(player, Stage.heardMontai, Stage.gaveLogs);
              }),
              player => [Mood.happy, `I have some here.\n@whi@(You give six loads of logs to the commander.)`],
              montai => [
                  Mood.happy,
                  `That's excellent, now we can make more defensive battlements.  Give me a moment to organise the troops and then come speak to me. I'll inform you of our next phase of attack.`,
              ],
          ]),
];

const sendsAfterTrackers = (player: Player): DialogueTree => [
    player => [Mood.neutral, `How are you doing Montai?`],
    montai => [Mood.bored, `We're hanging in there soldier.\nFor the next phase of our attack\nwe need to breach their stronghold.`],
    montai => [Mood.bored, `The ballista can break through the stronghold wall,\nand then we can advance and seize back the orb.`],
    player => [Mood.quiz, `So what's the problem?`],
    montai => [
        Mood.bored,
        `From this distance we can't get an accurate enough shot. We need the correct coordinates of the stronghold for a direct hit. I've sent out three tracker gnomes to gather them.`,
    ],
    player => [Mood.quiz, `Have they returned?`],
    montai => [
        Mood.sad,
        `I'm afraid not, and we're running out of time.\nI need you to go into the heart of the battlefield,\nfind the trackers, and bring back the coordinates.`,
    ],
    montai => [Mood.quiz, `Do you think you can do it?`],
    options => [
        `No, I've had enough of your battle.`,
        [player => [Mood.sad, `No, I've had enough of your battle.`], montai => [Mood.sad, `I understand, this isn't your fight.`]],
        `I'll try my best.`,
        [
            player => [Mood.neutral, `I'll try my best.`],
            montai => [Mood.happy, `Thank you, you're braver than most.`],
            execute(() => {
                drawsX(player);
                goesFrom(player, Stage.gaveLogs, Stage.seeksTrackers);
            }),
            montai => [
                Mood.bored,
                `I don't know how long I will be able to hold out.\nOnce you have the coordinates\ncome back and fire the ballista\nright into those monsters.`,
            ],
            montai => [
                Mood.bored,
                `If you can retrieve the orb and bring safety back to my people, none of the blood spilled on this field will be in vain.`,
            ],
        ],
    ],
];

const asksForHelp = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    montai => [Mood.neutral, `Hello traveller, are you here to help or just to watch?`],
    player => [Mood.neutral, `I've been sent by King Bolren to retrieve the orb of protection.`],
    montai => [Mood.happy, `Excellent we need all the help we can get.`],
    montai => [
        Mood.neutral,
        `I'm commander Montai.\nThe orb is in the Khazard stronghold to the north,\nbut until we weaken their defences\nwe can't get close.`,
    ],
    player => [Mood.quiz, `What can I do?`],
    montai => [
        Mood.neutral,
        `Firstly we need to strengthen our own defences. We desperately need wood to make more battlements, once the battlements are gone it's all over. Six loads of normal logs should do it.`,
    ],
    options => [
        `Ok, I'll gather some wood.`,
        [
            player => [Mood.neutral, `Ok, I'll gather some wood.`],
            execute(() => goesFrom(player, Stage.started, Stage.heardMontai)),
            montai => [Mood.neutral, `Please be as quick as you can, I don't know how much longer we can hold out.`],
        ],
        `Sorry, I no longer want to be involved.`,
        [
            player => [Mood.sad, `Sorry I no longer want to be involved.`],
            montai => [Mood.sad, `That's a shame, we could have done with your help.`],
        ],
    ],
];

const says = (player: Player): DialogueTree => {
    switch (stageOf(player)) {
        case Stage.notStarted:
            return [
                player => [Mood.neutral, `Hello.`],
                montai => [
                    Mood.angry,
                    `I can't talk now.\nCan't you see we're trying to win a battle here?\nIf we can't hold back Khazard's men\nwe're all doomed.`,
                ],
            ];
        case Stage.started:
            return asksForHelp(player);
        case Stage.heardMontai:
            return wantsLogs(player);
        case Stage.gaveLogs:
            return sendsAfterTrackers(player);
        case Stage.seeksTrackers:
            return [
                player => [Mood.neutral, `Hello.`],
                montai => [
                    Mood.bored,
                    `Hello warrior. We need the coordinates\nfor a direct hit from the ballista.\nOnce you have a direct hit you will be able\nto enter the stronghold and retrieve the orb.`,
                ],
            ];
        case Stage.firedBallista:
            return [
                player => [Mood.happy, `I've breached the stronghold.`],
                montai => [Mood.happy, `I saw, that was a beautiful sight. The Khazard troops didn't know what hit them.`],
                montai => [Mood.neutral, `Now is the time to retrieve the orb. It's all in your hands. I'll be praying for you.`],
            ];
        case Stage.foundOrb:
            return [
                player => [Mood.happy, `I have the orb of protection.`],
                montai => [Mood.happy, `Incredible, for a human you really are something.`],
                player => [Mood.confused, `Thanks... I think!`],
                montai => [
                    Mood.neutral,
                    `I'll stay here with my troops and try and hold Khazard's men back. You return the orb to the gnome village. Go as quick as you can, the village is still unprotected.`,
                ],
            ];
        default:
            return [
                player => [Mood.quiz, `Hello Montai, how are you?`],
                montai => [
                    Mood.bored,
                    `I'm ok, this battle is going\nto take longer to win than I expected.\nThe Khazard troops won't give up even without the orb.`,
                ],
                player => [Mood.happy, `Hang in there.`],
            ];
    }
};

export const talkToMontai = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue([player, { npc, key: 'montai' }], says(player));
};
