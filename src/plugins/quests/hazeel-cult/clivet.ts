import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { COMPLETE, MARK, POISON, SCROLL, Stage, goesFrom, isForHazeel, manOrLady, stageOf, takesSide } from './stages';

/**
 * Clivet, by the raft in the cave, where the player takes a side: clivet.rs2. The words are in the two later games' transcripts too, so of August 2007 at
 * the latest; the faces are Lost City's.
 */
const gives = (player: Player, key: string): void => giveOrDrop(player, { itemId: gameId(key), amount: 1 });

const talksOfRubbish = (): DialogueTree => [
    player => [Mood.angry, `I've heard enough of your rubbish!`],
    clivet => [Mood.angry, `Then leave, fool!`],
];

const calledFool = (player: Player, leaves: () => void): DialogueTree => [
    clivet => [
        Mood.neutral,
        `Then you are a fool. Go back to your small minded mundane little life; you will never know the glories you could have tasted as one of us!`,
    ],
    text => `The man jumps onto the raft and pushes off down into the sewer system.`,
    execute(() => {
        takesSide(player, 'ceril');
        leaves();
    }),
];

const theTruth =
    (leaves: () => void) =>
    (player: Player): DialogueTree => [
        player => [Mood.quiz, `What do you mean?`],
        clivet => [
            Mood.neutral,
            `The Carnillean home does not belong to them. The builder of the house was Lord Hazeel, one of the Mahjarrat followers of Zamorak. Many years ago there was a civil war`,
        ],
        clivet => [
            Mood.neutral,
            `in this land, and the hateful Saradominists declared war upon all Zamorakians who lived here. Lord Hazeel nobly would not repent his beliefs, and the Carnilleans harrassed`,
        ],
        clivet => [
            Mood.neutral,
            `Hazeel and his followers for many decades. One fateful night, under cover of darkness, they stormed his home in an angry mob torturing and butchering all loyal`,
        ],
        clivet => [
            Mood.neutral,
            `Zamorakians they encountered inside. The following morning, the Carnillean forefathers moved into the empty household and claimed it as their own.`,
        ],
        clivet => [
            Mood.neutral,
            `They have grown fat on the hard work of Lord Hazeel ever since. Unluckily for them Lord Hazeel as a Mahjarrat had access to powers and enchantments they knew nothing`,
        ],
        clivet => [
            Mood.neutral,
            `about, and made preparations for his return when first they began to storm his home. Soon the day will come when he will return to wreak his vengeance upon the thieves!`,
        ],
        player => [
            Mood.neutral,
            `The politics and histories of Ardougne do not concern me. I have been given a job and intend to see it through to the end.`,
        ],
        clivet => [
            Mood.neutral,
            `Well then friend, perhaps I can offer you a different job then? Sooner or later Our master WILL return to this land; those faithful to him will be well rewarded.`,
        ],
        clivet => [
            Mood.neutral,
            `Join our cult and assist us in his restoration, and you will be well rewarded; try and prevent his return and suffer the wrath of Zamorak and the Mahjarrat.`,
        ],
        options => [
            `You're crazy, I'd never help you.`,
            [player => [Mood.angry, `You're crazy, I'd never help you.`], leadTo(player => calledFool(player, leaves))],
            `So what would I have to do?`,
            [
                player => [Mood.quiz, `So what would I have to do?`],
                clivet => [
                    Mood.neutral,
                    `You must prove your loyalty to our cause. Killing one of the Carnillean household should be sufficient proof of your dedication to resurrecting our master Lord Hazeel.`,
                ],
                clivet => [Mood.quiz, `So what say you adventurer? Join our side against the Carnillean thieves?`],
                options => [
                    `No. I won't do it.`,
                    [player => [Mood.angry, `No. I won't do it.`], leadTo(player => calledFool(player, leaves))],
                    `Ok, count me in.`,
                    [
                        player => [Mood.neutral, `Ok, count me in.`],
                        clivet => [
                            Mood.neutral,
                            `Excellent. It takes a rare character to see through the cursed Carnillean lies. I can tell you are a ${manOrLady(player)} of exactly the right character to join the followers of Hazeel.`,
                        ],
                        clivet => [
                            Mood.neutral,
                            `Here. Take this poison. Pour it into their food, and once the deed is done, return here and speak to me once more.`,
                        ],
                        execute(() => {
                            gives(player, POISON);
                            takesSide(player, 'hazeel');
                        }),
                    ],
                ],
            ],
        ],
    ];

const asks = (leaves: () => void): DialogueTree => [
    options => [`What do you mean?`, [leadTo(theTruth(leaves))], `I've heard enough of your rubbish.`, [leadTo(talksOfRubbish)]],
];

const says = (player: Player, leaves: () => void): DialogueTree => {
    const forHazeel = isForHazeel(player);
    switch (stageOf(player)) {
        case Stage.notStarted:
            return [
                player => [Mood.neutral, `Hello there.`],
                clivet => [Mood.shifty, `What do you want adventurer?`],
                player => [Mood.neutral, `Just passing by.`],
                clivet => [Mood.neutral, `You have no business here. Leave.... now.`],
            ];
        case Stage.started:
            return [
                player => [Mood.quiz, `Do you know the Carnilleans?`],
                clivet => [Mood.angry, `You mind your business, I'll mind mine.`],
                player => [Mood.angry, `Look, I KNOW you're hiding something. I've heard theres a cult hideout down here.`],
                clivet => [Mood.angry, `If you want to stay healthy you'll leave now.`],
                player => [Mood.angry, `I have my orders.`],
                clivet => [Mood.neutral, `So... that two faced cold hearted snob has made you fall for his propaganda eh?`],
                player => [Mood.angry, `Sir Ceril Carnillean is a man of honour!`],
                clivet => [Mood.neutral, `Is he now? Is he REALLY? There is a lot more to the Carnilleans than meets the eye you fool...`],
                clivet => [Mood.angry, `And none of it is honourable.`],
                execute(() => goesFrom(player, Stage.started, Stage.metClivet)),
                ...asks(leaves),
            ];
        case Stage.metClivet:
            return [
                player => [Mood.neutral, `Hello.`],
                clivet => [Mood.neutral, `So. You've returned. Now do you want to know the truth about the 'honourable' Carnilleans?`],
                ...asks(leaves),
            ];
        case Stage.tookSide:
            return [
                player => [Mood.neutral, `Hello there.`],
                ...(!forHazeel
                    ? [
                          clivet => [Mood.angry, `Oh no... not you again.`],
                          player => [Mood.quiz, `WHERE is the cult hideout?`],
                          clivet => [
                              Mood.angry,
                              `You're more of a fool than you look if you think you will ever find it. When Lord Hazeel is revived you will be first to grovel for his mercy!`,
                          ],
                      ]
                    : [
                          clivet => [
                              Mood.neutral,
                              `You have a mission for us adventurer. Go to the Carnilliean household and poison their meal to prove your loyalty.`,
                          ],
                          ...(player.inventory.has(POISON)
                              ? []
                              : [
                                    player => [Mood.sad, `I lost the poison you gave me...`],
                                    execute(() => gives(player, POISON)),
                                    clivet => [
                                        Mood.angry,
                                        `Useless. Take this and don't mess up this time. Lord Hazeel is depending on you.`,
                                    ],
                                ]),
                      ]),
            ];
        case Stage.pouredPoison:
            return [
                player => [Mood.neutral, `Hello.`],
                player => [
                    Mood.neutral,
                    `I poured the poison into the Carnillean's meal as requested. It didn't quite go to plan however.`,
                ],
                clivet => [
                    Mood.neutral,
                    `Yes, we heard all about it from one of our sources. Hazeel has eyes everywhere! You have now proved your loyalty and will be rewarded when Hazeel is revived!`,
                ],
                player => [Mood.neutral, `Ok. So what's next?`],
                clivet => [
                    Mood.neutral,
                    `Here. Wear this amulet; it is called The Sign Of Hazeel. Not only will it identify you as one of our brotherhood to other followers but it is also key to finding our hideout.`,
                ],
                ...(player.inventory.has(MARK)
                    ? [clivet => [Mood.neutral, `But of course, you already knew that, as you already have The Sign Of Hazeel.`]]
                    : [
                          execute(() => gives(player, MARK)),
                          player => [Mood.quiz, `How does this amulet help do that then?`],
                          clivet => [
                              Mood.neutral,
                              `Hazeel in his wisdom when he built this lair did so by making it inaccessible unless the flow of the sewers is controlled exactly by the sewer valves above ground.`,
                          ],
                          clivet => [
                              Mood.neutral,
                              `Each sewer valve must be correctly set before the water level is such that you may enter. The secret of the correct settings is contained in these amulets which honour him.`,
                          ],
                          clivet => [
                              Mood.neutral,
                              `Starting from left to right, follow the design of the amulet to locate each sewer valve, and then turn each so as to follow the amulet design.`,
                          ],
                          clivet => [
                              Mood.neutral,
                              `When you solve the sequence you may enter our hideout where our leader, Alomone, awaits you.`,
                          ],
                      ]),
            ];
        case Stage.didTask:
            return forHazeel
                ? [
                      player => [Mood.neutral, `Hello.`],
                      clivet => [
                          Mood.neutral,
                          `Hello once more adventurer. All we need is Hazeels' magical scroll to bring him forth once more to this world.`,
                      ],
                  ]
                : [
                      player => [Mood.neutral, `Hello again.`],
                      clivet => [
                          Mood.angry,
                          `You again! You meddle in our affairs too much! When Lord Hazeel returns to this realm he will lay a mighty vengeance upon you!`,
                      ],
                  ];
        case Stage.gaveOrFound:
            if (!forHazeel) {
                return [
                    player => [Mood.neutral, `Hello again.`],
                    clivet => [
                        Mood.angry,
                        `You again. Mark my words meddler; when Lord Hazeel returns you will be punished most severely for your interference in our schemes.`,
                    ],
                ];
            }
            return [
                player => [Mood.neutral, `Hello again.`],
                clivet => [Mood.quiz, `Have you acquired the enchanted scroll required to resurrect Hazeel yet?`],
                ...(player.inventory.has(SCROLL)
                    ? [
                          player => [Mood.neutral, `Yes, it was in the house all along. Jones can't have looked that hard for it.`],
                          clivet => [
                              Mood.happy,
                              `At last! The pieces are all in place for the glorious resurrection of Lord Hazeel! Now is the starting point for a new page in history, and our chance for vengeance!`,
                          ],
                          clivet => [
                              Mood.happy,
                              `Quickly now! Take the scroll to Alomone so that we may begin the ritual... and when Lord Hazeel returns I promise you that you shall be well rewarded!`,
                          ],
                      ]
                    : [
                          player => [Mood.confused, `Uh... yeah... about that... I seem to have, errm, misplayed it somewhere...`],
                          clivet => [
                              Mood.angry,
                              `Incompetent cretin! Return to the Carnillean household and do not return again without it!`,
                          ],
                      ]),
            ];
        case COMPLETE:
        default:
            return [
                player => [Mood.neutral, `Hello.`],
                ...(forHazeel
                    ? [
                          clivet => [
                              Mood.happy,
                              `It is good to see you once more. Did I not tell you how glorious Lord Hazeel is? With each day his power grows, and soon, very soon, we shall rule these lands!`,
                          ],
                          clivet => [Mood.happy, ` In the meantime I await his return here patiently until he calls upon me.`],
                      ]
                    : [
                          clivet => [
                              Mood.angry,
                              `You may have won this battle meddler, but the war rages on. Go bother some goblins or something for when Hazeel returns your destruction is assured.`,
                          ],
                      ]),
            ];
    }
};

export const talkToClivet = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const leaves = (): void => {
        if (npc.exists) {
            // For everybody, until he is back
            npc.kill();
        }
        player.sendMessage(`Clivet: You'll never find us...`);
    };
    await dialogue([player, { npc, key: 'clivet' }], says(player, leaves));
};
