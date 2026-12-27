import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';
import { Mood } from '@plugins/quests/mesanim';
import {
    CERTIFICATE,
    COMBINATION,
    HALF_LOW_IN_BOX,
    IN_BOX,
    SECRET_WAY_MAP,
    Stage,
    WayUp,
    comesFrom,
    completes,
    goesFrom,
    handsIn,
    hasHandedIn,
    isDone,
    owns,
    stageOf,
    wayUpOf,
} from './stages';

/** Denulth, commander of the Imperial Guard: denulth.rs2. What he says of Troll Stronghold is that quest's. */
const QUESTS = `Do you have any quests for me?`;
const PLACE = `What is this place?`;
const REMIND = `Can you remind me of the quest I am on?`;
const KNIGHTS = `I thought the White Knights controlled Asgarnia?`;
const TROLLS = `How goes your fight with the trolls?`;

const accepts = (player: Player): DialogueTree => [
    player => [Mood.happy, `No but perhaps I could try and find one?`],
    denulth => [Mood.happy, `Citizen you would be well rewarded!`],
    denulth => [Mood.neutral, `If you go up to Death Plateau be very careful as the trolls will attack you on sight!`],
    player => [Mood.neutral, `I'll be careful.`],
    denulth => [Mood.neutral, `One other thing.`],
    player => [Mood.neutral, `What's that?`],
    denulth => [Mood.neutral, `All of our equipment is kept in the castle on the hill.`],
    denulth => [
        Mood.angry,
        `The stupid guard that was on duty last night lost the combination to the lock! I told the Prince that the Imperial Guard should've been in charge of security!`,
    ],
    player => [Mood.neutral, `No problem, what does the combination look like?`],
    denulth => [
        Mood.neutral,
        `The equipment room is unlocked when the stone balls are placed in the correct order on the stone mechanism outside it. The right order is written on a piece of paper the guard had.`,
    ],
    player => [Mood.confused, `A stone what...?!`],
    execute(() => goesFrom(player, Stage.notStarted, Stage.started)),
    denulth => [Mood.angry, `Well citizen, the Prince is fond of puzzles. Why we couldn't just have a key is beyond me!`],
    player => [Mood.neutral, `I'll get on it right away!`],
];

const quests = (): DialogueTree => [
    player => [Mood.neutral, QUESTS],
    denulth => [Mood.sad, `I don't know if you can help us!`],
    denulth => [
        Mood.sad,
        `The trolls have taken up camp on Death Plateau! They are using it to launch raids at night on the village. We have tried to attack the camp but the main path is heavily guarded!`,
    ],
    player => [Mood.neutral, `Perhaps there is a way you can sneak up at night?`],
    denulth => [Mood.sad, `If there is another way I do not know of it.`],
    denulth => [Mood.confused, `Do you know of such a path?`],
    options => [
        `No but perhaps I could try and find one?`,
        [leadTo(accepts)],
        `No, sorry.`,
        [player => [Mood.neutral, `No, sorry.`], denulth => [Mood.sad, `Never mind citizen.`], leadTo(anythingElse)],
    ],
];

const place = (): DialogueTree => [
    player => [Mood.neutral, PLACE],
    denulth => [Mood.happy, `Welcome to the Principality of Burthorpe!`],
    denulth => [Mood.neutral, `We are the Imperial Guard for his Royal Highness Prince Anlaf of Burthorpe.`],
    leadTo(anythingElse),
];

const knights = (): DialogueTree => [
    player => [Mood.confused, KNIGHTS],
    denulth => [
        Mood.sad,
        `You are right citizen. The White Knights have taken advantage of the old and weak king, they control most of Asgarnia, including Falador. However they do not control Burthorpe!`,
    ],
    denulth => [Mood.angry, `We are the prince's elite troops! We keep Burthorpe secure!`],
    denulth => [
        Mood.sad,
        `The White Knights have overlooked us, until now! They are pouring money into their war against the Black Knights, they are looking for an excuse to stop our funding and I'm afraid they may have found it!`,
    ],
    denulth => [
        Mood.sad,
        `If we can not destroy the troll camp on Death Plateau then the Imperial Guard will be disbanded and Burthorpe will come under control of the White Knights. We can not let this happen!`,
    ],
    leadTo(anythingElse),
];

const reminder = (player: Player): DialogueTree => [
    player => [Mood.confused, REMIND],
    denulth => [
        Mood.neutral,
        `You offered to see if you could find another way up Death Plateau. We could then use it to sneak up and attack the trolls by night.`,
    ],
    player => [Mood.neutral, `Ah yes, and the guard had lost the combination to your equipment room in the castle on the hill?`],
    denulth => [Mood.neutral, `That's right citizen, you offered to recover the combination and unlock the door.`],
    ...(stageOf(player) === Stage.unlockedDoor
        ? [
              player => [Mood.happy, `I've unlocked the equipment room so I just need to find an alternate route up Death Plateau!`],
              denulth => [Mood.happy, `Good work citizen!`],
          ]
        : wayUpOf(player) === WayUp.walked
          ? [
                player => [
                    Mood.happy,
                    `I've found a secret way up Death Plateau so I just need to find the combination and unlock the door.`,
                ],
                denulth => [Mood.happy, `Good work citizen!`],
            ]
          : []),
    leadTo(anythingElse),
];

/**
 * UNVERIFIED (CB-106): that he tells the news and asks for nothing. His next words send the player after Godric, in Troll Stronghold, which the
 * server does not have yet; building it goes on from here.
 */
const trolls = (): DialogueTree => [
    player => [Mood.neutral, TROLLS],
    denulth => [Mood.sad, `I'm afraid I have bad news.\nWe made our attack as planned,\nbut we met unexpected resistance.`],
    player => [Mood.neutral, `What happened?`],
    denulth => [
        Mood.sad,
        `We were ambushed by trolls coming from the north.\nThey captured Dunstan's son, Godric, who we enlisted\nat your request; we tried to follow but we were\nrepelled at the foot of their stronghold.`,
    ],
    player => [Mood.sad, `I'm sorry to hear that.`],
];

const chooses = (player: Player): DialogueTree => {
    if (isDone(player)) {
        return [
            options => [
                TROLLS,
                [leadTo(trolls)],
                KNIGHTS,
                [leadTo(knights)],
                `See you about Denulth!`,
                [player => [Mood.happy, `See you about Denulth!`], denulth => [Mood.happy, `God speed friend!`]],
            ],
        ];
    }
    if (stageOf(player) === Stage.notStarted) {
        return [
            options => [
                QUESTS,
                [leadTo(quests)],
                PLACE,
                [leadTo(place)],
                `You can't, thanks.`,
                [player => [Mood.neutral, `You can't, thanks.`]],
            ],
        ];
    }
    return [
        options => [
            REMIND,
            [leadTo(reminder)],
            KNIGHTS,
            [leadTo(knights)],
            PLACE,
            [leadTo(place)],
            `That's all, thanks.`,
            [player => [Mood.neutral, `That's all, thanks.`], denulth => [Mood.neutral, `God speed citizen.`]],
        ],
    ];
};

const anythingElse = (player: Player): DialogueTree =>
    isDone(player)
        ? [leadTo(chooses)]
        : [
              denulth => [
                  Mood.neutral,
                  stageOf(player) === Stage.notStarted
                      ? `Can I assist you with anything else?`
                      : `Is there anything else you would like to know?`,
              ],
              leadTo(chooses),
          ];

const givesCertificate = (player: Player): void => {
    giveOrDrop(player, { itemId: gameId(CERTIFICATE), amount: 1 });
    player.sendMessage('Denulth has given you a certificate.');
};

/** Dunstan wants his son in the Guard before he puts spikes on anything. */
const ofDunstansSon = (player: Player): DialogueTree => [
    denulth => [Mood.neutral, `Hello citizen, have you found another way up Death Plateau?`],
    ...(wayUpOf(player) !== WayUp.hasCertificate
        ? [
              player => [Mood.happy, `Yes there is another way up Death Plateau!`],
              denulth => [Mood.happy, `We are saved!`],
              player => [Mood.neutral, `There's one thing...`],
              denulth => [Mood.confused, `And what is that citizen?`],
              player => [
                  Mood.confused,
                  `There is a Sherpa who will only show me the secret way if I first get some spikes for his climbing boots. The smith will only do this for me if you sign up his son for the Imperial Guard!`,
              ],
              denulth => [Mood.neutral, `Hmm...this is very irregular.`],
              player => [Mood.sad, `Will you not do this?`],
              denulth => [
                  Mood.neutral,
                  `I have heard of Dunstan's son, he is a very promising young man. For the sake of your mission we can make an exception!`,
              ],
              execute(() => {
                  if (wayUpOf(player) === WayUp.metDunstan) {
                      comesFrom(player, WayUp.metDunstan, WayUp.hasCertificate);
                      givesCertificate(player);
                  }
              }),
              item => [CERTIFICATE, `Denulth has given you a certificate.`, IN_BOX],
              denulth => [Mood.neutral, `This certificate proves that we have accepted Dunstan's son for training in the Imperial Guard!`],
              player => [Mood.happy, `Thank you Denulth, I shall be back shortly!`],
          ]
        : owns(player, CERTIFICATE)
          ? [player => [Mood.happy, `I'm working on it, I just need to give the certificate to Dunstan.`]]
          : [
                player => [Mood.neutral, `I'm working on it but I've lost the certificate!`],
                denulth => [Mood.neutral, `No problem, I have a duplicate.`],
                execute(() => {
                    if (!owns(player, CERTIFICATE)) {
                        givesCertificate(player);
                    }
                }),
                item => [CERTIFICATE, `Denulth has given you a certificate.`, IN_BOX],
            ]),
];

const takesMap = (player: Player): DialogueTree =>
    hasHandedIn(player, 'denulthHasMap')
        ? // "citzen": the script's own
          [denulth => [Mood.neutral, `Hello citzen, I have the map of the secret way you gave me earlier.`], leadTo(takesCombination)]
        : [
              denulth => [Mood.neutral, `Hello citizen, have you found another way up Death Plateau?`],
              player => [
                  Mood.happy,
                  `Yes! There is a path that runs from a Sherpa's hut around the back of Death Plateau. The trolls haven't found it yet. The Sherpa made a map I can give you.`,
              ],
              leadTo(player => {
                  if (!takeOne(player, SECRET_WAY_MAP)) {
                      return [player => [Mood.neutral, `I don't have the map on me.`], leadTo(takesCombination)];
                  }
                  handsIn(player, 'denulthHasMap');
                  player.sendMessage('You give Denulth the map of the secret way.');
                  return [
                      item => [SECRET_WAY_MAP, `You give Denulth the map of the secret way.`, HALF_LOW_IN_BOX],
                      denulth => [Mood.happy, `Excellent, this looks perfect. They will never see us coming.`],
                      leadTo(takesCombination),
                  ];
              }),
          ];

const takesCombination = (player: Player): DialogueTree =>
    hasHandedIn(player, 'denulthHasCombination')
        ? [denulth => [Mood.neutral, `I have the combination to the equipment room that you recovered for me.`], leadTo(rewards)]
        : [
              denulth => [Mood.neutral, `Have you managed to open the equipment room?`],
              leadTo(player =>
                  player.inventory.has(COMBINATION)
                      ? [
                            player => [Mood.neutral, `Yes! The door is open and here is the combination.`],
                            leadTo(player => {
                                if (!takeOne(player, COMBINATION)) {
                                    return [];
                                }
                                handsIn(player, 'denulthHasCombination');
                                player.sendMessage('You give Denulth the combination to the equipment room.');
                                return [
                                    item => [COMBINATION, `You give Denulth the combination to the equipment room.`, HALF_LOW_IN_BOX],
                                    leadTo(rewards),
                                ];
                            }),
                        ]
                      : [player => [Mood.neutral, `I have opened the door but I don't have the combination on me.`]],
              ),
          ];

const rewards = (player: Player): DialogueTree =>
    hasHandedIn(player, 'denulthHasMap') && hasHandedIn(player, 'denulthHasCombination')
        ? [
              denulth => [Mood.happy, `Well done citizen! We will reward you by training you in attack!`],
              denulth => [
                  Mood.happy,
                  `I shall present you with some steel fighting claws. In addition I shall show you the knowledge of creating the fighting claws for yourself.`,
              ],
              denulth => [Mood.happy, `You are now an honorary member of the Imperial Guard!`],
          ]
        : [];

const greets = (player: Player): DialogueTree => {
    const wayUp = wayUpOf(player);
    if (isDone(player)) {
        return [denulth => [Mood.happy, `Welcome back friend!`], leadTo(chooses)];
    }
    if (stageOf(player) === Stage.notStarted) {
        return [denulth => [Mood.happy, `Hello citizen, how can I help?`], leadTo(chooses)];
    }
    if (stageOf(player) === Stage.unlockedDoor && wayUp === WayUp.walked) {
        return [leadTo(takesMap)];
    }
    if (wayUp >= WayUp.metDunstan && wayUp < WayUp.gaveCertificate) {
        return ofDunstansSon(player);
    }
    return [denulth => [Mood.happy, `Hello citizen, is there anything you'd like to know?`], leadTo(chooses)];
};

export const talkToDenulth: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'denulth' }], [player => [Mood.happy, `Hello!`], leadTo(greets)]);
    // The script queues its end before his thanks: whoever walks off from them has it all the same
    if (hasHandedIn(player, 'denulthHasMap') && hasHandedIn(player, 'denulthHasCombination')) {
        completes(player);
    }
};
