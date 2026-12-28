import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import {
    COMPLETE,
    HAMMER,
    MOULD,
    NOTES,
    QUEST_ID,
    RAILING,
    RAILINGS_NEEDED,
    REMAINS,
    Stage,
    TOOLKIT,
    allAreMended,
    goesFrom,
    stageOf,
} from './stages';

/** Captain Lawgof of the Black Guard, by his outpost south of the Coal Trucks. */

const gives = (player: Player, itemKey: string): void => giveOrDrop(player, { itemId: gameId(itemKey), amount: 1 });

/** One Captain, spoken to: whether they will join. Their two answers are what the player says next, as wherever a quest's start is on film. */
const wantsHero = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    lawgof => [
        Mood.happy,
        `Guthix be praised, the cavalry has arrived! Hero, how would you like to be made an honorary member of the Black Guard?`,
    ],
    player => [Mood.quiz, `The Black Guard? What's that?`],
    lawgof => [
        Mood.laugh,
        `Hawhaw! 'What's that' ${player.appearance.gender === 0 ? 'he' : 'she'} asks, what a sense of humour! The Black Guard is the finest regiment in the dwarven army. Only the best of the best are allowed to join it and then they receive months of rigorous training.`,
    ],
    lawgof => [
        Mood.happy,
        `However, we are currently in need of a hero, so for a limited time only I'm offering you, a human, a chance to join this prestigious regiment. What do you say?`,
    ],
    options => [
        `Sure, I'd be honoured to join.`,
        [
            player => [Mood.happy, `Sure, I'd be honoured to join.`],
            lawgof => [
                Mood.happy,
                `That's the spirit! Now trooper, we have no time to waste - the goblins are attacking from the forests to the South. There are so many of them, they are overwhelming my men and breaking through our`,
            ],
            lawgof => [
                Mood.neutral,
                `perimeter defences; could you please try to fix the stockade by replacing the broken rails with these new ones?`,
            ],
            player => [Mood.neutral, `Sure, sounds easy enough...`],
            leadTo(joins),
        ],
        `I'm sorry, I'm too busy mining.`,
        [
            player => [Mood.neutral, `I'm sorry, I'm too busy mining.`],
            lawgof => [
                Mood.sad,
                `Well best make the most of it while you can, if the goblins over-run us they'll descend on the mines like a plague of locusts!`,
            ],
        ],
    ],
];

const joins = (player: Player): DialogueTree => {
    const lacksHammer = !player.inventory.has(HAMMER);
    return [
        execute(() => {
            goesFrom(player, Stage.notStarted, Stage.fixesRailings);
            for (let given = 0; given < RAILINGS_NEEDED; given++) {
                gives(player, RAILING);
            }
            // With the railings, for whoever walks off before he speaks of it: he never does again
            if (lacksHammer) {
                gives(player, HAMMER);
            }
        }),
        text => `The Dwarf Captain gives you six railings.`,
        ...((lacksHammer ? [lawgof => [Mood.neutral, `You'll need this hammer too.`]] : []) as DialogueTree),
        lawgof => [Mood.neutral, `Report back to me once you've fixed the railings.`],
        player => [Mood.happy, `Yes Sir, Captain!`],
    ];
};

const awaitsRailings = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    lawgof => [Mood.quiz, `Hello, trooper, how are you doing with those railings?`],
    player => [Mood.neutral, `I'm getting there.`],
    lawgof => [Mood.neutral, `The goblins are still getting in, so there must still be some broken railings.`],
    ...((player.inventory.has(RAILING)
        ? [player => [Mood.neutral, `Don't worry, I'll find them soon enough.`]]
        : [
              player => [Mood.sad, `But I'm out of railings...`],
              lawgof => [Mood.happy, `That's okay, we've got plenty, here you go.`],
              leadTo(player =>
                  player.inventory.hasSpace()
                      ? [
                            execute(() => {
                                player.giveItem(RAILING);
                                player.sendMessage('The Dwarf Captain gives you another railing.');
                            }),
                        ]
                      : [lawgof => [Mood.neutral, `There's no room in your backpack, so I can't give you anymore.`]],
              ),
          ]) as DialogueTree),
];

const sendsToTower = (player: Player): DialogueTree => [
    lawgof => [Mood.happy, `Well done, trooper! The goblins seems to have stopped getting in. I think you've done the job!`],
    player => [Mood.happy, `Great, I'll be getting on then.`],
    lawgof => [Mood.angry, `What? I'll have you jailed for desertion!`],
    lawgof => [
        Mood.neutral,
        `Besides, I have another commission for you. Just before the goblins over-ran us we lost contact with our watch tower to the South, that's why the goblins managed to catch us unawares. I'd like you to perform`,
    ],
    lawgof => [Mood.neutral, `a covert operation into enemy territory, to check up on the guards we have stationed there.`],
    lawgof => [Mood.neutral, `They should have reported in by now ...`],
    player => [Mood.neutral, `Okay, I'll see what I can find out.`],
    execute(() => goesFrom(player, Stage.fixesRailings, Stage.checksTower)),
    lawgof => [
        Mood.happy,
        `Excellent! I have two men there, the dwarf-in-charge is called Gilob, find him and tell him that I'll send him a relief guard just as soon as we mop up these remaining goblins.`,
    ],
];

const awaitsNews: DialogueTree = [
    player => [Mood.neutral, `Hello.`],
    lawgof => [Mood.quiz, `Hello, any news from the watchman?`],
    player => [Mood.neutral, `Not yet.`],
    lawgof => [Mood.neutral, `Well, as quick as you can then.`],
];

const hearsOfTower = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    lawgof => [Mood.quiz, `Have you been to the watch tower yet?`],
    ...((player.inventory.has(REMAINS)
        ? [
              player => [
                  Mood.sad,
                  `I have some terrible news for you Captain, the goblins over ran the tower, your guards fought well but were overwhelmed.`,
              ],
              execute(() => {
                  if (player.removeFirstItem(REMAINS) !== -1) {
                      goesFrom(player, Stage.hasBeenUp, Stage.seeksBase);
                  }
              }),
              item => [REMAINS, `You give the Dwarf Captain his subordinate's remains...`],
              lawgof => [
                  Mood.sad,
                  `I can't believe it, Gilob was the finest lieutenant I had! We'll give him a fitting funeral, but what of his command? His son, Lollk, was with him. Did you find his body too?`,
              ],
              player => [Mood.neutral, `No, there was only one body there, I searched pretty well.`],
              lawgof => [
                  Mood.sad,
                  `The goblins must have taken him. Please traveler, seek out the goblins' hideout and return the lad to us. They always attack from the South-east, so they must be based down there.`,
              ],
              player => [Mood.neutral, `Okay, I'll see if I can find their hideout.`],
          ]
        : [
              player => [Mood.neutral, `Yes, I went up but there was no one there.`],
              lawgof => [
                  Mood.confused,
                  `That's strange, Gilob would never leave his post... His son was also with him, something doesn't smell right. Can you return and look for clues?`,
              ],
              player => [Mood.neutral, `Of course, I'll do what I can.`],
          ]) as DialogueTree),
];

/** RuneScape's transcript alone has the two talks on the way to Lollk, and 2009scape the first; Old School's has nothing for either stage. */
const awaitsLollk = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello again.`],
    lawgof => [Mood.quiz, `Trooper, have you managed to find the goblins' base?`],
    ...((stageOf(player) === Stage.seeksBase
        ? [player => [Mood.sad, `Not yet I'm afraid, but I'll keep looking...`]]
        : [
              player => [Mood.neutral, `I think so, I found a cave near the fishing guild...`],
              lawgof => [Mood.quiz, `Sounds like that could be it, any sign of the boy?`],
              player => [Mood.sad, `Not yet, but I'm still looking.`],
              lawgof => [Mood.sad, `Please find him, for Gilob's sake.`],
              player => [Mood.neutral, `Certainly, I'll do my best.`],
          ]) as DialogueTree),
];

const asksForCannon = (): DialogueTree => [
    player => [Mood.quiz, `Hello, has Lollk returned yet?`],
    lawgof => [Mood.happy, `He has, and I thank you from the bottom of my heart - without you he'd be a goblin barbecue!`],
    player => [Mood.happy, `Always a pleasure to help.`],
    lawgof => [Mood.neutral, `In that case could I ask one more favour of you...`],
    lawgof => [
        Mood.neutral,
        `When the goblins attacked us some of them managed to slip past my guards and sabotage our cannon. I don't have anybody who understands how it works, could you have a look at it and see if you could get it working for`,
    ],
    lawgof => [Mood.neutral, `us, please?`],
    options => [
        `Okay, I'll see what I can do.`,
        [
            player => [Mood.neutral, `Okay, I'll see what I can do.`],
            lawgof => [Mood.happy, `Thank you, take this toolkit, you'll need it...`],
            leadTo(player =>
                player.inventory.hasSpace()
                    ? [
                          execute(() => {
                              goesFrom(player, Stage.freedLollk, Stage.hasToolkit);
                              player.giveItem(TOOLKIT);
                              player.sendMessage('The Dwarf Captain gives you a tool kit.');
                          }),
                          lawgof => [Mood.neutral, `Report back to me if you manage to fix it.`],
                      ]
                    : [lawgof => [Mood.neutral, `You don't have room to take this, report back to me when you do.`]],
            ),
        ],
        `Sorry, I've done enough for today.`,
        [
            player => [Mood.neutral, `Sorry, I've done enough for today.`],
            lawgof => [
                Mood.sad,
                `Fair enough, didn't think you'd be able to help anyway, not much chance for a human to be able to fix it when the best dwarven engineers have failed.`,
            ],
        ],
    ],
];

const awaitsCannon = (player: Player): DialogueTree => [
    lawgof => [
        Mood.quiz,
        `How are you doing in there, trooper? We've been trying our best with that thing, but I just haven't got the patience.`,
    ],
    player => [Mood.neutral, `It's not an easy job, but I'm getting there.`],
    lawgof => [
        Mood.happy,
        `Good stuff, let me know if you have any luck. If we manage to get that thing working, those goblins will be no trouble at all.`,
    ],
    ...((player.inventory.has(TOOLKIT)
        ? []
        : [
              player => [Mood.sad, `I'm afraid I lost the toolkit...`],
              leadTo(player =>
                  player.inventory.hasSpace()
                      ? [
                            lawgof => [Mood.neutral, `That was silly... never mind, here you go.`],
                            execute(() => {
                                gives(player, TOOLKIT);
                                player.sendMessage('The Dwarf Captain gives you another toolkit.');
                            }),
                        ]
                      : [
                            lawgof => [
                                Mood.neutral,
                                `That was silly... never mind, I can give you another, but you'll have to free up some space in your backpack first.`,
                            ],
                        ],
              ),
          ]) as DialogueTree),
];

const sendsToNulodion = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello again.`],
    lawgof => [Mood.quiz, `Hello there trooper, how's things?`],
    player => [Mood.happy, `Well, I think I've done it, take a look...`],
    lawgof => [Mood.happy, `That's fantastic, well done!`],
    lawgof => [Mood.happy, `Well I don't believe it, it seems to be working perfectly! I seem to have underestimated you, trooper!`],
    player => [Mood.happy, `Not bad for an adventurer eh?`],
    execute(() => {
        if (player.removeFirstItem(TOOLKIT) !== -1) {
            player.sendMessage('You give the toolkit back to Captain Lawgof.');
        }
    }),
    lawgof => [Mood.happy, `Not bad at all, your effort is appreciated, my friend. Now, if I could figure what the thing uses as ammo...`],
    lawgof => [Mood.neutral, `The Black Guard forgot to send instructions. I know I said that was the last favour, but...`],
    player => [Mood.bored, `What now?`],
    lawgof => [Mood.neutral, `I can't leave this post, could you go to the Black Guard base and find out what this thing actually shoots?`],
    options => [
        `Sorry, I've really done enough.`,
        [player => [Mood.bored, `Sorry, I've really done enough.`], lawgof => [Mood.sad, `Fair enough, fair enough.`]],
        `Okay then, just for you!`,
        [
            player => [Mood.happy, `Okay then, just for you!`],
            execute(() => goesFrom(player, Stage.mendedCannon, Stage.seeksNulodion)),
            lawgof => [
                Mood.happy,
                `That's great, we were lucky you came along when you did. The base is located just South of the Ice Mountain.`,
            ],
            lawgof => [
                Mood.neutral,
                `You'll need to speak to Nulodion, the Dwarf Cannon engineer. He's the Weapons Development Chief for the Black Guard, so if anyone knows how to fire this thing, it'll be him.`,
            ],
            player => [Mood.neutral, `Okay, I'll see what I can do.`],
        ],
    ],
];

const awaitsNulodion: DialogueTree = [
    player => [Mood.neutral, `Hi again.`],
    lawgof => [Mood.quiz, `Hello trooper, any word from the Cannon Engineer?`],
    player => [Mood.neutral, `Not yet.`],
    lawgof => [
        Mood.neutral,
        `The Black Guard camp is South of the Ice Mountain, the quicker we can get some ammo for this thing the quicker those Goblins will leave us be.`,
    ],
    player => [Mood.neutral, `I'll get to it.`],
];

const hasBoth = (player: Player): boolean => player.inventory.has(MOULD) && player.inventory.has(NOTES);
const learnsToFire = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hi.`],
    lawgof => [Mood.quiz, `Hello trooper, any word from the Cannon Engineer?`],
    player => [Mood.neutral, `Yes, I have spoken to him.`],
    ...((hasBoth(player)
        ? [
              player => [Mood.neutral, `He gave me an ammo mould and some notes to give to you...`],
              lawgof => [
                  Mood.happy,
                  `Aah, of course, we make the ammo! This is great, now we will be able to defend ourselves. I don't know how to thank you...`,
              ],
              player => [Mood.happy, `You could give me a cannon...`],
              lawgof => [Mood.laugh, `Hah! You'd be lucky, those things are worth a fortune.`],
              lawgof => [
                  Mood.neutral,
                  `I'll tell you what though, I'll write to the Cannon Engineer requesting him to sell you one. He controls production of the cannons.`,
              ],
              lawgof => [Mood.neutral, `He won't be able to give you one, but for the right price, I'm sure he'll sell one to you.`],
              player => [Mood.neutral, `Hmmm... sounds interesting, I might take you up on that.`],
              execute(() => {
                  if (stageOf(player) === Stage.hasNotes && hasBoth(player)) {
                      player.removeFirstItem(MOULD);
                      player.removeFirstItem(NOTES);
                      player.setQuestProgress(QUEST_ID, 'complete');
                  }
              }),
          ]
        : [
              player => [Mood.sad, `He gave me some items to give you... but I seem to have lost something.`],
              lawgof => [Mood.neutral, `If you could go back and get another, I'd appreciate it.`],
              player => [Mood.sad, `Oh, okay then.`],
          ]) as DialogueTree),
];

const isSafe: DialogueTree = [
    player => [Mood.neutral, `Hello.`],
    lawgof => [Mood.happy, `Well hello there, how you doing?`],
    player => [Mood.neutral, `Not bad, yourself?`],
    lawgof => [Mood.happy, `I'm great now, those goblins can't get close with this cannon blasting at them!`],
];

const TALKS: Record<number, (player: Player) => DialogueTree> = {
    [Stage.notStarted]: wantsHero,
    [Stage.fixesRailings]: player => (allAreMended(player) ? sendsToTower(player) : awaitsRailings(player)),
    [Stage.checksTower]: () => awaitsNews,
    [Stage.hasBeenUp]: hearsOfTower,
    [Stage.seeksBase]: awaitsLollk,
    [Stage.seeksLollk]: awaitsLollk,
    [Stage.freedLollk]: asksForCannon,
    [Stage.hasToolkit]: awaitsCannon,
    [Stage.mendedCannon]: sendsToNulodion,
    [Stage.seeksNulodion]: () => awaitsNulodion,
    [Stage.hasNotes]: learnsToFire,
    [COMPLETE]: () => isSafe,
};

export const talkToLawgof = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue([player, { npc, key: 'lawgof' }], TALKS[stageOf(player)](player));
};
