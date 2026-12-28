import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import { PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { isDone as knowsHerbs } from '@plugins/quests/jungle-potion/stages';
import { Mood } from '@plugins/quests/mesanim';
import { Stage as TrioStage, stageOf as trioStageOf } from '@plugins/quests/tai-bwo-wannai-trio/stages';
import {
    aboutTemple,
    anythingThatHelps,
    askAboutItems,
    bronzeNecklace,
    fissure,
    fissuresAreDangerous,
    foundNothing,
    foundSonsTomb,
    fromZadimus,
    hasNoUseForIt,
    howGoesIt,
    madeFromShard,
    moreThanWelcome,
    noReason,
    onTheNecklace,
    quiteWelcome,
    sacredGround,
    takesRemains,
    whatElse,
    whatItOpens,
    whatWithRemains,
} from './advice';
import { hasSeriousNews, legend, rashiliyia } from './legend';
import { Item, QUEST_ID, Stage, carries, isDone, isUnderWay, notes, notesOf, stageOf } from './stages';

/** Trufitus Shakaya, once Mosol's belt has come to him: trufitus.rs2 and both games' transcripts. His herbs are Jungle Potion's. */

const HAS_BEEN_AWAY: DialogueTree = [
    player => [Mood.neutral, `Greetings...`],
    trufitus => [
        Mood.neutral,
        `Greetings Bwana, you have been away! The situation with Rashiliyia is worsening! I pray that you have some good news for me.`,
    ],
];

const AFTERWARDS: DialogueTree[] = [
    [
        player => [Mood.neutral, `Greetings.`],
        trufitus => [
            Mood.neutral,
            `Hello Bwana. I conclude that you have been successful. Mosol sent word that the village is clearing of zombies. You have done us all a great deed!`,
        ],
        // RuneScape's transcript alone
        trufitus => [
            Mood.neutral,
            `Why not go and visit him and have a look around Shilo village. You may find some interesting things there!`,
        ],
    ],
    [
        player => [Mood.neutral, `Hello!`],
        trufitus => [
            Mood.neutral,
            `Hello again Bwana! Well Done again for helping to defeat Rashiliyia. Hopefully things will return to normal around here now.`,
        ],
    ],
    [
        player => [Mood.neutral, `Hello Bwana!`],
        trufitus => [
            Mood.neutral,
            `Greetings! I hope things are going well for you now. I have no new information since last we spoke. Needless to say, that if something does come up I will certainly get in touch directly.`,
        ],
    ],
];

const talkOf = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (isDone(player)) {
        const told = notesOf(player).toldTrufitus ?? 0;
        return [
            ...AFTERWARDS[told],
            execute(() => {
                notes(player, { toldTrufitus: Math.min(told + 1, AFTERWARDS.length - 1) });
                player.sendQuestVarps(QUEST_ID);
            }),
        ];
    }
    if (stage >= Stage.enteredWithBeads) {
        return [
            player => [Mood.neutral, `Hello.`],
            trufitus => [
                Mood.neutral,
                `Greetings again Bwana. I hope that you have managed to locate Rashiliyia's Tomb. Again, if you found anything interesting, please show it to me.`,
            ],
            options => [
                `What should I do now?`,
                [
                    player => [Mood.neutral, `What should I do now?`],
                    text => `Trufitus scratches his head.`,
                    trufitus => [
                        Mood.neutral,
                        `Well Bwana, if you have Rashiliyia's remains, you need to find a way to put her spirit to rest. Perhaps there was a clue with one of the artefacts that you have?`,
                    ],
                    trufitus => [
                        Mood.neutral,
                        `Why not have a look through the artefacts that you have found and see if there is some clue that might help? If you do not have her remains, you will need to find them.`,
                    ],
                ],
                `Thanks!`,
                [leadTo(moreThanWelcome)],
            ],
        ];
    }
    if (stage >= Stage.inSonsTomb) {
        return [
            player => [Mood.neutral, `Greetings...`],
            trufitus => [Mood.neutral, `Greetings Bwana, did you find Bervirius' Tomb?`],
            options => [
                `I think I found Bervirius' Tomb.`,
                [leadTo(foundSonsTomb)],
                `I have some items that I need help with.`,
                [leadTo(askAboutItems)],
                `I need some help with the Temple of Ah Za Rhoon.`,
                [leadTo(aboutTemple)],
                `No, I didn't find a thing.`,
                [leadTo(foundNothing)],
            ],
        ];
    }
    if (stage >= Stage.inAhZaRhoon) {
        return [
            ...HAS_BEEN_AWAY,
            player => [Mood.happy, `I think I found the temple of Ah Za Rhoon.`],
            trufitus => [Mood.happy, `Well that sounds great Bwana. Tell me, what did you find?`],
            leadTo(whatElse),
        ];
    }
    if (stage >= Stage.litMound) {
        return [
            ...HAS_BEEN_AWAY,
            player => [
                Mood.neutral,
                `I think I have found the temple of Ah Za Rhoon. I excavated a hole and illuminated it, there is a fissure with a large drop.`,
            ],
            trufitus => [
                Mood.neutral,
                `Perhaps you should explore it? If it's the temple of Ah Za Rhoon, it may be our only chance against Rashiliyia. I implore you to investigate Bwana.`,
            ],
        ];
    }
    if (stage === Stage.dugMound) {
        return [
            ...HAS_BEEN_AWAY,
            player => [Mood.neutral, `I think I have found the temple of Ah Za Rhoon.`],
            player => [Mood.neutral, `I excavated a hole and found a fissure. Should I go through it?`],
            trufitus => [Mood.neutral, `Well, I would certainly investigate it..`],
            options => [`What's a fissure?`, [leadTo(fissure)], `Are fissures dangerous?`, [leadTo(fissuresAreDangerous)]],
        ];
    }
    if (stage === Stage.searchedMound) {
        return [
            ...HAS_BEEN_AWAY,
            player => [Mood.neutral, `I think I found something, but I am not sure what it is.`],
            trufitus => [Mood.neutral, `Well, investigate it further, you may find something interesting!`],
        ];
    }
    return howGoesIt(player);
};

/** Whoever has nothing of this quest to say to him talks of herbs, or of Timfraku's sons. */
export const talkToTrufitus: npcInteractionActionHandler = async ({ player, npc }) => {
    const both = [player, { npc, key: 'trufitus' }];
    if (isUnderWay(player) || isDone(player)) {
        await dialogue(both, talkOf(player));
        return;
    }
    // Before Timfraku has asked for help it is he one is sent to, belt or no belt (Lost City 289)
    if (!knowsHerbs(player) || !carries(player, Item.belt) || trioStageOf(player) < TrioStage.askedForHelp) {
        return PASS;
    }
    await dialogue(both, hasSeriousNews());
};

const showsBelt = (player: Player): DialogueTree =>
    stageOf(player) === Stage.notStarted
        ? [
              item => [Item.belt, `You show Trufitus the Wampum belt, he studies it for a long time.`],
              trufitus => [Mood.neutral, `Hello Bwana, this message from Mosol Rei bears bad news... Yes, things do look very bad indeed.`],
              options => [
                  `What do you know about Rashiliyia?`,
                  [leadTo(rashiliyia)],
                  `Mosol Rei said something about a legend?`,
                  [leadTo(legend)],
              ],
          ]
        : [trufitus => [Mood.neutral, `You've already given me one of these Bwana. I'm aware of the situation with Rashiliyia.`]];

/** What he makes of each thing, and whether he has lost interest in it once all is over. */
const SHOWN: Record<string, { says: (player: Player) => DialogueTree; ends?: boolean }> = {
    [Item.belt]: { says: showsBelt },
    [Item.remains]: {
        says: () => [
            text => `You show Trufitus the remains...`,
            player => [Mood.neutral, `Could you have a look at this..`],
            trufitus => [Mood.neutral, `This is truly incredible bwana... So these are the remains of the dread Queen Rashiliyia?`],
            player => [Mood.neutral, `Yes, I think so.`],
            options => [
                `What should I do with them?`,
                [leadTo(whatWithRemains)],
                `Can you take them off my hands?`,
                [leadTo(takesRemains)],
            ],
        ],
    },
    [Item.key]: {
        says: () => [
            player => [Mood.neutral, `Have a look at this!`],
            trufitus => [Mood.neutral, `This is amazing Bwana, the level of detail is incredible. Where did you find it?`],
            options => [
                `I made it from the bone shard that Zadimus gave me.`,
                [leadTo(madeFromShard)],
                `Do you know what it opens?`,
                [leadTo(whatItOpens)],
            ],
        ],
    },
    [Item.beads]: {
        ends: true,
        says: () => [
            text => `You show Trufitus the 'Beads of the Dead'.`,
            player => [Mood.neutral, `Take a look at this...`],
            trufitus => [
                Mood.neutral,
                `This is very impressive Bwana, I'm quite surprised at your ingenuity. This should be a good protection against Rashiliyia if you ever find her Tomb.`,
            ],
        ],
    },
    [Item.notes]: {
        ends: true,
        says: () => [
            text => `You hand the notes over to Trufitus.`,
            trufitus => [
                Mood.neutral,
                `Hmm, these notes are quite extraordinary Bwana. They give location details of Rashiliyia's tomb, and some information on how to use the crystal.`,
            ],
            trufitus => [Mood.neutral, `The information is quite specific, North of Ah Za Rhoon! That's a great place to start looking!`],
        ],
    },
    [Item.boneBeads]: {
        says: () => [
            text => `You show Trufitus the beads that you crafted.`,
            player => [Mood.neutral, `Take a look at these.`],
            trufitus => [
                Mood.neutral,
                `Hmm, very interesting Bwana, your abilities are much more focused than I had initially thought. I presume these are to be part of the ward to protect you from Rashiliyia?`,
            ],
        ],
    },
    [Item.shard]: {
        says: () => [
            text => `You show Trufitus the Bone Shard.`,
            player => [Mood.neutral, `Could you have a look at this please?`],
            text => `Trufitus looks at the object for a moment.`,
            trufitus => [Mood.neutral, `It looks like a simple shard of bone. Why do you think it is significant?`],
            options => [`It appeared when I buried Zadimus' corpse.`, [leadTo(fromZadimus)], `No reason really.`, [leadTo(noReason)]],
        ],
    },
    [Item.zadimus]: {
        says: () => [
            text => `You show Trufitus the corpse.`,
            player => [Mood.neutral, `What do you make of this?`],
            trufitus => [Mood.neutral, `! GASP ! That's incredible, where did you find it?`],
            player => [
                Mood.neutral,
                `I found the corpse in a decomposing gallows. I get a very strange feeling every time I try to bury the body.`,
            ],
            trufitus => [Mood.neutral, `Hmmm, that sounds very strange. I sense a spirit in torment, you should try to bury the remains.`],
            options => [
                `Is there any sacred ground around here?`,
                [leadTo(sacredGround)],
                `Can you dispose of this for me?`,
                [
                    player => [Mood.neutral, `Can you dispose of this for me?`],
                    text => `Trufitus pulls away from you...`,
                    trufitus => [
                        Mood.neutral,
                        `I dare not touch it. I am a spiritual man and the spirit of this being may possess me and turn me into a minion of Rashiliyia.`,
                    ],
                ],
            ],
        ],
    },
    [Item.plaque]: {
        ends: true,
        says: player => [
            text => `You hand over the Stone Plaque to Trufitus.`,
            player => [Mood.neutral, `Can you decipher this please?`],
            trufitus => [Mood.neutral, `This is an ancient artefact!`],
            text => `Trufitus looks at the item in awe.`,
            trufitus => [
                Mood.neutral,
                `I can certainly try! Hmm, incredible, it seems very ancient and mentions something about Zadimus and Ah Za Rhoon. It says, 'Here lies the traitor Zadimus, let his spirit be forever tormented'.`,
            ],
            execute(() => notes(player, { readPlaque: true })),
            text => `Trufitus hands the Stone Plaque back.`,
            // Both games, not Lost City
            trufitus => [Mood.neutral, `If you have found anything else that you need help with, please just let me know.`],
        ],
    },
    [Item.crystal]: {
        ends: true,
        says: () => [
            text => `You show Trufitus the Locating Crystal.`,
            trufitus => [Mood.neutral, `This is incredible Bwana.`],
            player => [Mood.neutral, `It is?`],
            trufitus => [
                Mood.neutral,
                `Absolutely! This will help you to locate the entrance to Rashiliyia's tomb. Simply activate it when you think you are near, and it should glow different colours to show how near you are.`,
            ],
        ],
    },
    [Item.tattered]: {
        ends: true,
        says: () => [
            text => `You hand the tattered scroll to Trufitus.`,
            player => [Mood.neutral, `What do you make of this?`],
            trufitus => [
                Mood.neutral,
                `Truly amazing Bwana, this scroll must be ancient. I'm not sure if I get more meaning from it than you though. Perhaps Bervirius' tomb is still accessible?`,
            ],
            text => `Trufitus hands the tattered scroll back to you.`,
        ],
    },
    [Item.crumpled]: {
        ends: true,
        says: () => [
            text => `You hand the crumpled scroll to Trufitus.`,
            player => [Mood.neutral, `Have a look at this, tell me what you think.`],
            trufitus => [Mood.neutral, `I am speechless Bwana, this is truly ancient. Where did you find it?`],
            player => [Mood.neutral, `In an underground building of some sort.`],
            trufitus => [
                Mood.neutral,
                `You must truly have found the temple of Ah Za Rhoon! The scroll gives some interesting details about Rashiliyia, some things I didn't know before.`,
            ],
            text => `Trufitus gives back the scroll.`,
            options => [`Anything that can help?`, [leadTo(anythingThatHelps)], `Ok, thanks!`, [leadTo(quiteWelcome)]],
        ],
    },
    [Item.pommel]: {
        says: () => [
            text => `You show Trufitus the sword pommel.`,
            trufitus => [
                Mood.neutral,
                `It is a very nice item Bwana. It may be just what you need to gain access to Rashiliyia's tomb. While you were away, I did some research.`,
            ],
            trufitus => [
                Mood.neutral,
                `Rashiliyia would spare the lives of those who wore bronze necklaces. This pommel may have some significance to Bervirius. Perhaps you can craft something from it that can help?`,
            ],
            trufitus => [Mood.neutral, `My guess is that you will need some protection from Rashiliyia if you intend to enter her tomb!`],
            options => [
                `How do I make a bronze necklace?`,
                [leadTo(bronzeNecklace)],
                `What should I put on the necklace?`,
                [leadTo(onTheNecklace)],
            ],
        ],
    },
};

/** Whether it is a thing of this quest, which he then has looked at. */
export const looksAtThing = async ({ player, npc, item }: Parameters<itemOnNpcActionHandler>[0]): Promise<boolean> => {
    const shown = Object.entries(SHOWN).find(([key]) => gameId(key) === item.itemId)?.[1];
    if (!shown) {
        return false;
    }
    await dialogue([player, { npc, key: 'trufitus' }], shown.ends && isDone(player) ? hasNoUseForIt() : shown.says(player));
    return true;
};
