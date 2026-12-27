import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { KEY, Stage, hasDone, isBridgeMended, isComplete, reaches, stageOf } from './stages';

/**
 * Larrissa, who waits on the causeway, and once the door is open within: horror_girlfriend.rs2. "Thirty steel nails" are OSRS's words, and what a
 * plank took by September 2006 (tip.it); Lost City 289, from before Construction, has four.
 */
export const LARRISSA = { outside: 'rs:larrissa', inside: 'rs:larrissa:1337' } as const;

const PASSING_THROUGH: DialogueTree = [
    player => [Mood.neutral, `Sorry, just passing through.`],
    larrissa => [Mood.sad, `Oh... my poor darling Jossik... I just know something terrible has happened...`],
];
const willSee = (): DialogueTree => [player => [Mood.neutral, `I'll see what I can do.`], larrissa => [Mood.neutral, `Thank you so much!`]];
const ofCousin = (): DialogueTree => [
    player => [Mood.quiz, `Where is your cousin?`],
    larrissa => [
        Mood.neutral,
        `My cousin was always interested in agility. He left our home in Rellekka many moons ago, so that he could pursue this interest.`,
    ],
    larrissa => [
        Mood.neutral,
        `I don't exactly know where he has gone, but I am sure he went somewhere to practise his agility. If you see him, his name is Gunnjorn. Mention my name, he will recognise it.`,
    ],
    options => [`How can I fix the bridge?`, [leadTo(ofBridge)], `I'll see what I can do`, [leadTo(willSee)]],
];
const ofBridge = (): DialogueTree => [
    player => [Mood.quiz, `How can I fix the bridge?`],
    larrissa => [
        Mood.neutral,
        `Well, I am not just some helpless girl! I have pretty good agility, so you will only need to use two planks to make a ledge that I can balance along.`,
    ],
    larrissa => [
        Mood.neutral,
        `Just use a plank on each side of the bridge. You will need a hammer, and thirty steel nails for each plank you use as well. I believe there are some planks near here...`,
    ],
    options => [`Where is your cousin?`, [leadTo(ofCousin)], `I'll see what I can do`, [leadTo(willSee)]],
];
const asksOf: DialogueTree = [
    options => [
        `Where is your cousin?`,
        [leadTo(ofCousin)],
        `How can I fix the bridge?`,
        [leadTo(ofBridge)],
        `I'll see what I can do`,
        [leadTo(willSee)],
    ],
];

const begins = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello there.`],
    larrissa => [Mood.sad, `Oh, thank Armadyl! I am in such a worry... please help me!`],
    options => [
        `With what?`,
        [
            player => [Mood.quiz, `With what?`],
            larrissa => [
                Mood.sad,
                `Oh... it is terrible... horrible... My boyfriend lives here in this lighthouse, but I haven't seen him the last few days! I think something terrible has happened!`,
            ],
            larrissa => [
                Mood.sad,
                `Look, you can see for yourself that the light has gone out, and the front door is locked up tight! He would NEVER do that!`,
            ],
            larrissa => [
                Mood.sad,
                `With the light off this coastline is terribly dangerous to ships! And to lock the front door so that nobody can turn the light back on?`,
            ],
            player => [Mood.quiz, `Maybe he just went on holiday or something? Must be pretty boring living in a lighthouse.`],
            larrissa => [
                Mood.sad,
                `That is terribly irresponsible! He is far too thoughtful for that! He would never leave it unattended! He would also never leave without telling me!`,
            ],
            larrissa => [
                Mood.sad,
                `Please, I know something terrible has happened to him... I can sense it! Please... please help me adventurer!`,
            ],
            options => [
                `But how can I help?`,
                [
                    player => [Mood.quiz, `But how can I help?`],
                    larrissa => [
                        Mood.neutral,
                        `Well, we have to do something to get the lighthouse working again! Also, as you may have noticed, the storm that knocked the bridge out`,
                    ],
                    larrissa => [
                        Mood.neutral,
                        `has trapped me on this causeway! You seem to have got here okay somehow, so if you could go and visit my cousin and get the spare key I left him,`,
                    ],
                    larrissa => [
                        Mood.neutral,
                        `as well as fix the bridge enough so that I can go and speak to my family in Rellekka and tell them whats happened, I will be eternally grateful!`,
                    ],
                    options => [
                        `Okay, I'll help!`,
                        [
                            execute(() => reaches(player, Stage.started)),
                            player => [Mood.neutral, `Okay, I'll help!`],
                            larrissa => [
                                Mood.neutral,
                                `OH! THANK YOU SO MUCH! I know my darling would never have left with the lighthouse lights off and without even telling me where he's gone!`,
                            ],
                            leadTo(() => asksOf),
                        ],
                        `Sorry, just passing through`,
                        [leadTo(() => PASSING_THROUGH)],
                    ],
                ],
                `Sorry, just passing through`,
                [leadTo(() => PASSING_THROUGH)],
            ],
        ],
        `Sorry, just passing through`,
        [leadTo(() => PASSING_THROUGH)],
    ],
];

const whileShutOut = (player: Player): DialogueTree => {
    const hasKey = hasDone(player, 'doorUnlocked') || player.inventory.has(KEY);
    if (isBridgeMended(player)) {
        return hasKey
            ? [
                  player => [Mood.happy, `I've got your key for you!`],
                  larrissa => [Mood.happy, `Oh, thank you so much!`],
                  larrissa => [Mood.neutral, `Quickly, we must go inside and find out what has happened to my beloved Jossik!`],
                  execute(() => reaches(player, Stage.entered)),
              ]
            : [
                  player => [Mood.happy, `I've fixed the bridge for you!`],
                  larrissa => [Mood.happy, `Oh, thank you so much!`],
                  larrissa => [Mood.sad, `Please find the key to the lighthouse for me though!`],
                  larrissa => [Mood.sad, `I cannot bear to think that something bad may have happened to my darling Jossik...`],
              ];
    }
    return hasDone(player, 'hasHadKey')
        ? [
              player => [Mood.happy, `I've got your key for you!`],
              larrissa => [
                  Mood.neutral,
                  `Thank you adventurer, but I need you to fix the bridge for me. The key to the lighthouse is of little comfort while I am trapped here on this causeway!`,
              ],
          ]
        : [
              player => [Mood.neutral, `Hello again.`],
              larrissa => [Mood.quiz, `Oh, please find my darling! I just know something horrible has happened!`],
              leadTo(() => asksOf),
          ];
};

const OF_THE_CAVERN: DialogueTree = [
    player => [Mood.happy, `I found Jossik! He's in a cavern underground...`],
    larrissa => [Mood.happy, `That is wonderful news! But why does he not come up out of there?`],
    player => [Mood.shifty, `Um... well, there's a big monster down there with him stopping him leaving.`],
    larrissa => [Mood.shock, `What?!?! You MUST save him! I beseech you, please! Do something!`],
    player => [Mood.neutral, `Okay, okay, sheesh, keep your hair on...`],
];

const outside = (player: Player): DialogueTree => {
    switch (stageOf(player)) {
        case Stage.notStarted:
            return begins(player);
        case Stage.started:
            return whileShutOut(player);
        case Stage.entered:
            return [larrissa => [Mood.sad, `Quickly, we must go inside and find out what has happened to my beloved Jossik!`]];
        case Stage.fixing:
            return [
                larrissa => [Mood.angry, `Adventurer! You MUST do something about the broken light!`],
                larrissa => [Mood.angry, `It is terribly important that ships coming round this coastline do not crash here!`],
                player => [Mood.neutral, `Okay, I will see what I can do.`],
            ];
        case Stage.repaired:
            return [
                larrissa => [Mood.quiz, `Have you found any sign of my darling Jossik yet?`],
                player => [Mood.neutral, `Not yet...`],
                larrissa => [Mood.neutral, `I came out here to see if I could find some sign of him...`],
                larrissa => [Mood.sad, `But there is nothing at all. I am so worried...`],
                player => [Mood.neutral, `Don't worry, I'm sure he's fine. I'll find him somehow.`],
                larrissa => [Mood.happy, `Oh, thank you so much!`],
            ];
        case Stage.beatenYoung:
            return OF_THE_CAVERN;
        default:
            return [
                larrissa => [Mood.happy, `Oh! Thank you so much for all of your help in rescuing my darling Jossik!`],
                larrissa => [Mood.happy, `I do not know what would have happened to him had you not chanced along this path!`],
                player => [Mood.happy, `Don't worry about it, I was glad to help out.`],
            ];
    }
};

/**
 * Lost City 289 never gets to its own third stage: what brings it there is asked of nobody. That it is this talk is OSRS's transcript's, where
 * whoever has had it is told the other lines, and hears her at the ladder.
 */
const inside = (player: Player): DialogueTree => {
    switch (stageOf(player)) {
        case Stage.entered:
            return [
                execute(() => reaches(player, Stage.fixing)),
                larrissa => [Mood.shock, `This is terrible...`],
                larrissa => [
                    Mood.sad,
                    `What can have happened here? Please, you must fix the light, we cannot let my darling Jossik take the blame for any shipwrecks!`,
                ],
                player => [Mood.neutral, `Okay, I will see what I can do.`],
            ];
        case Stage.fixing:
            return [
                player => [Mood.quiz, `What am I supposed to be doing again?`],
                larrissa => [
                    Mood.neutral,
                    `You MUST find a way to fix the lighthouse! The ships are in terrible danger as long as the light is not working properly!`,
                ],
                player => [Mood.quiz, `Do you have any idea how I could do that?`],
                larrissa => [Mood.sad, `I'm sorry adventurer, I do not know anything about lighthouses.`],
                larrissa => [Mood.neutral, `I'm sure there must be some kind of user's guide around here somewhere though.`],
                larrissa => [
                    Mood.neutral,
                    `My darling Jossik knew nothing about Lighthouses when he first came here, so the council must have left him some kind of manual or something.`,
                ],
            ];
        case Stage.repaired:
            return [
                player => [Mood.happy, `I have managed to fix the light!`],
                larrissa => [Mood.happy, `Excellent work, adventurer!`],
                larrissa => [
                    Mood.neutral,
                    `Now you can devote all of your energies to finding out what has happened to my darling Jossik!`,
                ],
            ];
        case Stage.beatenYoung:
            return OF_THE_CAVERN;
        default:
            return [];
    }
};

export const talkToLarrissa: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'larrissa' }], outside(player));
};
export const talkToLarrissaInside: npcInteractionActionHandler = async ({ player, npc }) => {
    if (!isComplete(player)) {
        await dialogue([player, { npc, key: 'larrissa' }], inside(player));
    }
};
