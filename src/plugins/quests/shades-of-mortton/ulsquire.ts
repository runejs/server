import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { greets } from './cures';
import { LOAR_REMAINS, QUEST_ID, Stage, reach, setStage, stageOf, stateOf, update } from './stages';

/** Ulsquire Shauncy, Mort'ton's teacher and priest: ulsquire_shauncy.rs2, and OSRS 1846, t7450 to 7472 and 10395 to 10424. */
const GIVES = 'rs:olive_oil_3';

const thanks: DialogueTree = [player => [Mood.neutral, `Ok, thanks`]];

const who = (then: () => DialogueTree): DialogueTree => [
    player => [Mood.neutral, `Who are you?`],
    ulsquire => [
        Mood.sad,
        `My name is Ulsquire Shauncy, I'm the local teacher and priest around here. You've really come at a time when Mort'ton is in a terrible state.`,
    ],
    ulsquire => [
        Mood.sad,
        `The emanations from the rest of Morytania affect the people here terribly turning them into mindless creatures. And, as if that wasn't enough, we get picked off by the evil Shades that exist in this area.`,
    ],
    player => [Mood.neutral, `Wow, you guys seem to be really at the bottom of the food chain around here.`],
    leadTo(then),
];

const place = (then: () => DialogueTree): DialogueTree => [
    player => [Mood.neutral, `What is this place?`],
    ulsquire => [
        Mood.sad,
        `This sad and afflicted little town is called 'Mort'ton'. In it's heyday it was a busy and bustling market town with a speciality for interring the dead.`,
    ],
    ulsquire => [
        Mood.sad,
        `The vile emanations from the Sanguinesti area started to spread and the town hasn't been the same since. The serum you made was the one that Herbi Flax was working on. Unfortunately the serum isn't permanent.`,
    ],
    player => [Mood.neutral, `Do you know how I could make the serum permanent?`],
    ulsquire => [
        Mood.neutral,
        `I remember Herbi Flax talking about the serum. He said it worked on what he called the 'biological' effects of the affliction but that some other secondary effect was at work which he didn't quite understand.`,
    ],
    ulsquire => [
        Mood.neutral,
        `He was interested in 'Flaemtaer', the ruined temple to the North. I found this odd. A man of science studying a structure dedicated to faith and the struggle of good verus evil, another concept he didn't understand.`,
    ],
    leadTo(then),
];

const goingOn = (then: () => DialogueTree): DialogueTree => [
    player => [Mood.neutral, `What's going on around here?`],
    ulsquire => [
        Mood.sad,
        `The people are affected by the emanations from the rest of Morytania and the dead from the tombs have manifested into shadow creatures.`,
    ],
    leadTo(then),
];

const creatures = (then: () => DialogueTree): DialogueTree => [
    player => [Mood.neutral, `What are all these shadowy creatures?`],
    ulsquire => [
        Mood.sad,
        `They are the disturbed spirits of those interred in the earth beneath Mort'ton. Their eternal spirits have been poisoned by the close vicinity to the evil nature of the inhabitants of the Sanguinesti area.`,
    ],
    leadTo(then),
];

const worthTalkingTo: DialogueTree = [
    player => [Mood.neutral, `Is there anyone else worth talking to around here?`],
    ulsquire => [
        Mood.sad,
        `Well, there's my good friend Razmire Keelgan. He's a prominent shop owner in Mort'ton, at least he was before he was affected by the area.`,
    ],
    ulsquire => [
        Mood.sad,
        `I know he tried to gather the militia together to fight the shades. He might know something about the temple. Razmire lives in the building to the west just over there, go and talk to him.`,
    ],
];

function questions(): DialogueTree {
    return [
        options => [
            `Who are you?`,
            who(questions),
            `What is this place?`,
            place(questions),
            `What's going on around here?`,
            goingOn(questions),
            `What are all these shadowy creatures?`,
            creatures(questions),
            // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 289 has "anything else"
            `Is there anyone else worth talking to around here?`,
            worthTalkingTo,
        ],
    ];
}

/** While the shades are being killed: each answer leads to the same menu as before them, as Lost City has it. */
const whileKilling: DialogueTree = [
    player => [Mood.neutral, `How's it going? I talked to Razmire and he's asked me to slay five shades.`],
    ulsquire => [
        Mood.neutral,
        `I can't say that I'm surprised, Razmire hates them, but it would be interesting to see the remains of one and investigate it somehow. I might find something useful!`,
    ],
    options => [
        `Who are you?`,
        who(questions),
        `What is this place?`,
        place(questions),
        `What's going on around here?`,
        goingOn(questions),
        `What are all these shadowy creatures?`,
        creatures(questions),
        `Ok, thanks`,
        thanks,
    ],
];

const seesRemains = (player: Player): DialogueTree => {
    const sent: DialogueTree = [
        player => [Mood.neutral, `Razmire said to come and talk to you.`],
        ulsquire => [Mood.sad, `Oh yes, well, that's very nice.`],
    ];
    if (!player.inventory.has(LOAR_REMAINS)) {
        return [
            ...sent,
            player => [
                Mood.neutral,
                `I just slayed five shades for Razmire. He said that you might be interested in seeing the shade remains. Unfortunately I don't have any with me at the moment...`,
            ],
            ulsquire => [
                Mood.sad,
                `That is a shame, I would have liked to have seen the remains. Razmire was right. I'm keen to study them and perhaps see if I can work out a way to put their spirits to rest.`,
            ],
        ];
    }
    return [
        ...sent,
        player => [Mood.neutral, `I just slayed 5 shades for Razmire, he said you might be interested in seeing some shade remains?`],
        ulsquire => [Mood.neutral, `Oh yes, that would be interesting!`],
        execute(() => {
            if (player.removeFirstItem(LOAR_REMAINS) !== -1) {
                setStage(player, Stage.remainsToUlsquire);
            }
        }),
        item => [LOAR_REMAINS, `You show the shade remains to the priest. He wanders off to study the bones.`],
    ];
};

const ofTemple = (player: Player): DialogueTree => [
    player => [Mood.neutral, `What can you tell me about that temple?`],
    ulsquire => [
        Mood.neutral,
        `Hmm, interesting question. It is an ancient pagan temple referred to as Flaemtaer. I've studied it quite a lot, one day I hope to be able to rebuild it, who knows what ancient power it could unleash?`,
    ],
    player => [Mood.neutral, `How can you rebuild a totally destroyed temple?`],
    execute(() => reach(player, Stage.knowsOfTemple)),
    ulsquire => [
        Mood.neutral,
        `I couldn't do it alone, I'd need a few expert artisans to help with the construction. I'd also need a good supply of limestone bricks, swamp paste and timber beams. Thankfully Razmire stocks all these items. (Sigh)`,
    ],
    leadTo(ofRemains),
];

function ofRemains(): DialogueTree {
    return [
        options => [
            `What did you find out about the remains?`,
            [
                // A full stop, here and in every film Lost City has seen of it
                player => [Mood.neutral, `What did you find out about the remains.`],
                ulsquire => [
                    Mood.neutral,
                    `The shade remains are made of a strange substance which I've not come across before. I believe we should put these tormented spirits to rest.`,
                ],
                // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 289 has "How do we"
                player => [Mood.neutral, `How can we do that? You can't even bury the remains!`],
                ulsquire => [
                    Mood.neutral,
                    `Quite right...I was thinking that a holy cremation would do the trick, but the funeral pyres need specially prepared 'pyre logs' - normal logs that have been treated with 'sacred oil' to give it a nice holy touch.`,
                ],
                player => [Mood.neutral, `How would I make some sacred oil?`],
                ulsquire => [
                    Mood.neutral,
                    `You won't! It's a pagan secret lost a long time ago. Normally I would try to bless some commonly found vegetable oil, but I'm so weak from this illness that I know I just won't be able to do it.`,
                ],
                ulsquire => [
                    Mood.happy,
                    `Huh! I used to joke with Herbi Flax that if 'Flaemtaer temple' was still standing, we could practice some ancient pagan rituals and incite the sacred flame! Huh, I'm not surprised that he never took me seriously!`,
                ],
                leadTo(ofRemains),
            ],
            `What can you tell me about that temple?`,
            [leadTo(ofTemple)],
            `Do you know how I could make this serum permanent?`,
            [
                player => [Mood.neutral, `Do you know how I could make this serum permanent?`],
                ulsquire => [
                    Mood.neutral,
                    `The serum is a product of science. Herbi was a clever man to have made it, but he didn't integrate anything from the spiritual world into his work - and for all of his hard science there is still something missing.`,
                ],
                player => [Mood.neutral, `So, you don't know then!`],
                ulsquire => [
                    Mood.neutral,
                    `I'm a man of faith...that's all I know. Sometimes I feel that we should experiment with the sacred and the holy, not just the crude matter we find around us everyday.`,
                ],
                leadTo(ofRemains),
            ],
            `What should I do now?`,
            [
                player => [Mood.neutral, `What should I do now?`],
                ulsquire => [
                    Mood.neutral,
                    `That's up to you my friend! I once heard someone say that making your own decisions is the only real freedom you have. Exercise your freedom my friend, while you still can.`,
                ],
                leadTo(ofRemains),
            ],
            `Ok, thanks`,
            thanks,
        ],
    ];
}

const whenBuilt = (player: Player): DialogueTree => {
    const built: DialogueTree = [
        player => [Mood.neutral, `What should I do when the temple is built?`],
        ulsquire => [
            Mood.neutral,
            `I've researched this much, it seems that the temple was dedicated to the worship of elemental flame or fire. The sacred flame was said to be very holy and was used somehow to sanctify oil for use in cremations.`,
        ],
    ];
    if (stateOf(player).hasOil || !player.inventory.hasSpace()) {
        return [
            ...built,
            ulsquire => [
                Mood.neutral,
                `The pagans believed that sacred oil sanctified the cremation ceremony and thus helped the deceased pass onto the next life, and it helped the logs to burn! You can buy olive oil from Razmire, it's quite cheap.`,
            ],
            leadTo(ofBuilding),
        ];
    }
    return [
        ...built,
        ulsquire => [
            Mood.neutral,
            `The pagans believed that sacred oil sanctified the cremation ceremony and thus helped the deceased pass onto the next life, and it helped the logs to burn! In case there's any truth in the story, have this!`,
        ],
        execute(() => {
            if (player.giveItem(gameId(GIVES))) {
                update(player, { hasOil: true });
            }
        }),
        item => [GIVES, `Ulsquire gives you some olive oil.`],
        player => [Mood.neutral, `Thanks!`],
        leadTo(ofBuilding),
    ];
};

const outOfThings: DialogueTree = [
    player => [Mood.neutral, `I keep running out of building materials!`],
    ulsquire => [Mood.neutral, `I'd go and see Razmire, perhaps he has some items in stock?`],
    leadTo(ofBuilding),
];

function ofBuilding(): DialogueTree {
    return [
        options => [
            `What should I do when the temple is built?`,
            [leadTo(whenBuilt)],
            `The Shades keep knocking the temple down!`,
            [
                player => [Mood.neutral, `The Shades keep knocking the temple down!`],
                ulsquire => [
                    Mood.neutral,
                    `I'm not surprised. The temple represents holiness. They may feel that it has power over them in some way. My advice is to carry on and finish the temple if you can, and see what happens. You may need help though!`,
                ],
                player => [Mood.neutral, `How do you mean?`],
                ulsquire => [
                    Mood.neutral,
                    `You may need help building the temple or defending yourself against the Shades. I'm sure if you ask around nicely you would be able to get some help.`,
                ],
                options => [
                    `Tell me more about the Shades.`,
                    [
                        player => [Mood.neutral, `Tell me more about the Shades.`],
                        ulsquire => [
                            Mood.neutral,
                            `All undead hate mortal spirituality. It's a symbol of mortal hope in the face of death and the unknown. The temple represents the finality of true death where all ties to the mortal world are lost.`,
                        ],
                        ulsquire => [
                            Mood.neutral,
                            `The Shades wish to forever possess the value of their tomb treasures and jealously guard them in death as they did in life. They are afraid of true death and so try to destroy anything which reminds them of it.`,
                        ],
                        leadTo(ofBuilding),
                    ],
                    `What should I do when the temple is built?`,
                    [leadTo(whenBuilt)],
                    `I keep running out of building materials!`,
                    outOfThings,
                    `Ok, thanks.`,
                    thanks,
                ],
            ],
            `I keep running out of building materials!`,
            outOfThings,
            `Ok, thanks.`,
            thanks,
        ],
    ];
}

/** What he says to each step with the oil, by the stage it has brought the player to. */
const NEXT_STEP: Record<number, DialogueTree> = {
    [Stage.hasSacredOil]: [
        player => [Mood.neutral, `Hello there, I used the olive oil on the flame and it gave me sacred oil! What should I do now?`],
        ulsquire => [
            Mood.happy,
            `From what I've learned, the ancients used to use the sacred oil on logs in order to make pyre logs for cremation. You could try that!`,
        ],
    ],
    [Stage.hasPyreLogs]: [
        player => [Mood.neutral, `Hello there, I used the sacred oil on the logs and I made pyre logs! What should I do now?`],
        ulsquire => [
            Mood.happy,
            `Now you need to place the sacred logs on the pyre, then add the remains of a shade, then set fire to the pyre. This should release the Shade from it's eternal damnation and help it pass on to the other side.`,
        ],
    ],
    [Stage.logsOnPyre]: [
        player => [Mood.neutral, `I've placed the logs on the pyre. What do I do now?`],
        ulsquire => [Mood.happy, `You need to place the remains of the shade on top of the logs and then set alight to it.`],
    ],
};

const saysByStage = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage < Stage.killsShades) {
        return questions();
    }
    if (stage < Stage.remainsToRazmire) {
        return whileKilling;
    }
    if (stage === Stage.remainsToRazmire) {
        return seesRemains(player);
    }
    if (stage <= Stage.knowsOfTemple) {
        return ofRemains();
    }
    if (stage <= Stage.mayLightAltar) {
        return [
            player => [Mood.neutral, `Hello there, I've started repairing the temple.`],
            ulsquire => [
                Mood.happy,
                `That's great, carry on the good work. I'm sure that the temple is the key to unlocking a better life for all of us in Mort'ton.`,
            ],
            ...ofBuilding(),
        ];
    }
    return (
        NEXT_STEP[stage] ?? [
            player => [Mood.neutral, `Hello there.`],
            ulsquire => [
                Mood.happy,
                `Hello again! Many thanks for helping us to solve the riddle with the Shades, we can start to work now putting all those Shade spirits to rest and get a little bit of a reward to go along with it!`,
            ],
        ]
    );
};

export const talkToUlsquire = async ({ player, npc }: Pick<NpcInteractionAction, 'player' | 'npc'>): Promise<void> => {
    const talk = (tree: DialogueTree): Promise<boolean> =>
        dialogue([player, { npc, key: 'ulsquire' }, { npc, key: 'npc' }], [...greets(player, 'ulsquire'), ...tree]);
    if (stageOf(player) !== Stage.litPyre) {
        await talk([leadTo(saysByStage)]);
        return;
    }
    const isHeardOut = await talk([
        player => [Mood.neutral, `I've put the Shade's spirit to rest!`],
        // So sad a face to it: t10423, and Lost City
        ulsquire => [Mood.sad, `Great! Well done my friend!`],
    ]);
    if (isHeardOut && stageOf(player) === Stage.litPyre) {
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};
