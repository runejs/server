import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Item, Stage, comesTo, hasOne, hasPommel, stageOf } from './stages';

/** What Trufitus says to one who is looking for Rashiliyia: trufitus.rs2, as both games still have it. */

export const howGoesIt = (player: Player): DialogueTree => [
    trufitus => [Mood.neutral, `Hello Bwana, how goes your quest to find Ah Za Rhoon?`],
    options => [
        `Well thanks...`,
        [
            player => [Mood.neutral, `Well thanks...`],
            trufitus => [Mood.neutral, `Well that's very good news. Let me know if you find anything useful, I may be able to help out.`],
        ],
        `Erm, I don't know where to look?`,
        [
            player => [Mood.neutral, `Erm, I don't know where to look?`],
            trufitus => [
                Mood.neutral,
                `Hmm, that doesn't surprise me. The only information I have refers to its name. Ah Za Rhoon, its name means 'Magnificence Floating on Water'.`,
            ],
            // He has said where it is, and that stands for finding the mound (Lost City)
            execute(() => comesTo(player, Stage.foundMound)),
            options => [`Do you think it was floating on water?`, [leadTo(floating)], `Ok thanks for your help.`, [leadTo(hopesItHelped)]],
        ],
    ],
];

const floating = (): DialogueTree => [
    player => [Mood.neutral, `Do you think it was floating on water?`],
    trufitus => [
        Mood.neutral,
        `It's very doubtful. I suspect it was built to 'appear' as if it was floating on water. Perhaps on an island or between large bodies of water.`,
    ],
    trufitus => [Mood.neutral, `If you search for somewhere like this, you may find something worth investigating.`],
];

const hopesItHelped = (): DialogueTree => [
    player => [Mood.neutral, `Ok thanks for your help.`],
    trufitus => [Mood.neutral, `You're welcome Bwana, I only hope it helped.`],
];

export const fissure = (): DialogueTree => [
    player => [Mood.neutral, `What's a fissure?`],
    trufitus => [
        Mood.neutral,
        `A fissure is a long, narrow crack, usually in rock. Just the kind of thing that adventurers love to find and explore.`,
    ],
    options => [`Are fissures dangerous?`, [leadTo(fissuresAreDangerous)], `Ok, thanks!`, [leadTo(quiteWelcome)]],
];

export const fissuresAreDangerous = (): DialogueTree => [
    player => [Mood.neutral, `Are fissures dangerous?`],
    trufitus => [
        Mood.neutral,
        `It most likely is, but that isn't normally a barrier to most adventurers! And it may very well lead to something very interesting.`,
    ],
    options => [`What's a fissure?`, [leadTo(fissure)], `Ok, thanks!`, [leadTo(quiteWelcome)]],
];

export const quiteWelcome = (): DialogueTree => [
    player => [Mood.neutral, `Ok, thanks!`],
    trufitus => [Mood.neutral, `You're quite welcome Bwana.`],
];

/** What he would see of the temple, by what of it they have. */
const whatToLookFor = (player: Player): DialogueTree => [
    trufitus => [
        Mood.neutral,
        hasOne(player, Item.plaque)
            ? `We need to identify that the place you have found is indeed Ah Za Rhoon.`
            : `Look for something that can identify the place. Leave no stone unturned.`,
    ],
    trufitus => [
        Mood.neutral,
        stageOf(player) >= Stage.inSonsTomb || hasOne(player, Item.tattered)
            ? `Any scrolls or information about Rashiliyia's kin would be helpful.`
            : `Look for details of Rashiliyia's kin, these may be well hidden.`,
    ],
    trufitus => [
        Mood.neutral,
        hasOne(player, Item.crumpled)
            ? `Have you got any items concerning Rashiliyia? If so, please show me them.`
            : `There is a legend about Rashiliyia, look for it in the temple.`,
    ],
    trufitus => [
        Mood.neutral,
        hasOne(player, Item.zadimus)
            ? `There must be something relating to Zadimus at the temple. Did you find anything? If so, let me see it.`
            : `Look for something relating to Zadimus at the temple. He was the Priest who built the temple.`,
    ],
];

export const askAboutItems = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I have some items that I need help with.`],
    trufitus => [Mood.neutral, `Well, just let me see the item and I'll help as much as I can.`],
    ...whatToLookFor(player),
    trufitus => [Mood.neutral, `And best of luck!`],
    leadTo(whatElse),
];

const aboutZadimus = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I need help with Zadimus.`],
    ...(hasOne(player, Item.zadimus)
        ? [
              trufitus => [Mood.neutral, `Zadimus is a spirit yearning for freedom. Bury him in a sacred place to release his spirit.`],
              options => [
                  `Is there any sacred ground around here?`,
                  [leadTo(sacredGround)],
                  `I need help with Bervirius.`,
                  [leadTo(aboutSon)],
                  `I need help with Rashiliyia.`,
                  [leadTo(aboutRashiliyia)],
                  `I need some help with the Temple of Ah Za Rhoon.`,
                  [leadTo(aboutTemple)],
                  `Ok, thanks!`,
                  [leadTo(quiteWelcome)],
              ],
          ]
        : [
              trufitus => [
                  Mood.neutral,
                  `All I know is that Zadimus was a high priest of Zamorak. Rashiliyia loved him, but he did not return her affections.`,
              ],
              trufitus => [
                  Mood.neutral,
                  `When she became a more powerful sorceress she attacked Ah Za Rhoon, reducing it to rubble. What Zadimus' fate was, I do not know.`,
              ],
              trufitus => [Mood.neutral, `If you find anything relating to him at the temple of Ah Za Rhoon, please let me see it.`],
              leadTo(whatElseThanZadimus),
          ]),
];

const aboutRashiliyia = (): DialogueTree => [
    player => [Mood.neutral, `I need help with Rashiliyia.`],
    trufitus => [
        Mood.neutral,
        `We need to find Rashiliyia's resting place and learn how to put her spirit to rest. You may find some clues to her resting place in Ah Za Rhoon or Bervirius' Tomb.`,
    ],
    leadTo(whatElse),
];

export const aboutTemple = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I need some help with the Temple of Ah Za Rhoon.`],
    trufitus => [
        Mood.neutral,
        `If you have found the temple, you should search it thoroughly and see if there are any clues about Rashiliyia.`,
    ],
    ...whatToLookFor(player),
    trufitus => [Mood.happy, `And best of luck!`],
    leadTo(whatElse),
];

export const foundSonsTomb = (): DialogueTree => [
    player => [Mood.neutral, `I think I found Bervirius' Tomb.`],
    trufitus => [Mood.neutral, `Congratulations Bwana. Show me any items you have found though. I may be able to help.`],
    options => [
        `I actually need help with something else.`,
        [leadTo(somethingElse)],
        `I didn't find anything in the tomb.`,
        [leadTo(foundNothingInTomb)],
    ],
];

const somethingElse = (): DialogueTree => [
    player => [Mood.neutral, `I actually need help with something else.`],
    trufitus => [Mood.neutral, `What could I possibly help you with Bwana?`],
    options => [
        `I need help with Rashiliyia.`,
        [leadTo(aboutRashiliyia)],
        `I need help with Zadimus.`,
        [leadTo(aboutZadimus)],
        `I have some items that I need help with.`,
        [leadTo(askAboutItems)],
        `I need help with Bervirius.`,
        [leadTo(aboutSon)],
        `Ok, thanks!`,
        [leadTo(quiteWelcome)],
    ],
];

export const foundNothing = (): DialogueTree => [
    player => [Mood.neutral, `No, I didn't find a thing.`],
    trufitus => [
        Mood.neutral,
        `That is a shame Bwana. We really do need to act against Rashiliyia soon if we are ever to stand a chance of defeating her.`,
    ],
    options => [
        `Actually I did find the tomb, I was just joking.`,
        [leadTo(joking)],
        `I actually need help with something else.`,
        [leadTo(somethingElse)],
        `I didn't find anything in the tomb.`,
        [leadTo(foundNothingInTomb)],
    ],
];

const joking = (): DialogueTree => [
    player => [Mood.neutral, `Actually I did find the tomb, I was just joking.`],
    trufitus => [
        Mood.angry,
        `Well, Bwana, this is no laughing matter. We need to take this very seriously and act now! If you have found any items at the tomb that you need help with please let me see them and I will help as much as I can.`,
    ],
    options => [
        `I didn't find anything in the tomb.`,
        [leadTo(foundNothingInTomb)],
        `I actually need help with something else.`,
        [leadTo(somethingElse)],
    ],
];

const foundNothingInTomb = (): DialogueTree => [
    player => [Mood.neutral, `I didn't find anything in the tomb.`],
    trufitus => [Mood.neutral, `Maybe you need to look around a little more. There must be some small detail at least that can help us.`],
    options => [
        `I have some items that I need some help with.`,
        [
            player => [Mood.neutral, `I have some items that I need some help with.`],
            trufitus => [Mood.neutral, `Well, just show me the items and I'll help as much as I can.`],
            options => [`I actually need help with something else.`, [leadTo(somethingElse)], `Thanks!`, [leadTo(moreThanWelcome)]],
        ],
        `I actually need help with something else.`,
        [leadTo(somethingElse)],
    ],
];

export const moreThanWelcome = (): DialogueTree => [
    player => [Mood.neutral, `Thanks!`],
    trufitus => [Mood.neutral, `You're more than welcome Bwana! Good luck for the rest of your quest.`],
];

export const bronzeNecklace = (): DialogueTree => [
    player => [Mood.neutral, `How do I make a bronze necklace?`],
    trufitus => [
        Mood.neutral,
        `Well, Bwana, I would guess that you would need to get some bronze metal and work it into something that could be turned into a necklace?`,
    ],
    options => [`What should I put on the necklace?`, [leadTo(onTheNecklace)], `Thanks!`, [leadTo(moreThanWelcome)]],
];

export const onTheNecklace = (): DialogueTree => [
    player => [Mood.neutral, `What should I put on the necklace?`],
    trufitus => [
        Mood.neutral,
        `Perhaps Zadimus' clue has the answer? Now, what was it that he said again? Something about kin and keys? That sword pommel belonged to Bervirius didn't it?`,
    ],
    options => [`How do I make a bronze necklace?`, [leadTo(bronzeNecklace)], `Thanks!`, [leadTo(moreThanWelcome)]],
];

export const anythingThatHelps = (): DialogueTree => [
    player => [Mood.neutral, `Anything that can help?`],
    trufitus => [Mood.neutral, `Hmmm, well just that part about the wards...`],
    text => `Trufitus seems to drift off in thought.`,
    trufitus => [
        Mood.neutral,
        `It may be possible to make a ward like that... But what is the best thing to make it from? Perhaps something close to Bervirius, an item of some significance to him.`,
    ],
];

const aboutSon = (): DialogueTree => [
    player => [Mood.neutral, `I need help with Bervirius.`],
    trufitus => [Mood.neutral, `Bervirius is the son of Rashiliyia. His tomb may hold some clues as to how Rashiliyia may be defeated.`],
    leadTo(whatElse),
];

export const fromZadimus = (): DialogueTree => [
    player => [Mood.neutral, `It appeared when I buried Zadimus' corpse.`],
    trufitus => [Mood.neutral, `Ah, interesting, so you think that Zadimus gave you the bone? What makes you say that?`],
    options => [`He said something after he gave it to me.`, [leadTo(spiritSpoke)], `I'm not sure.`, [leadTo(notSure)]],
];

const spiritSpoke = (): DialogueTree => [
    player => [Mood.neutral, `He said something after he gave it to me.`],
    trufitus => [Mood.neutral, `What did he say?`],
    leadTo(whatItSaid),
];

const whatItSaid = (player: Player): DialogueTree => [
    options => [
        `The spirit said something about keys and kin?`,
        [
            player => [Mood.neutral, `The spirit said something about keys and kin?`],
            trufitus => [Mood.neutral, `Hmmm, maybe it's a clue of some kind?`],
            trufitus => [
                Mood.neutral,
                `Rashiliyia's only kin was a son, 'Bervirius'. His remains were entombed on a small island which lies to the South West. I will do some research into this to see if I can find any other details.`,
            ],
            trufitus => [
                Mood.neutral,
                hasPommel(player)
                    ? `I still think we need to take this clue quite literally. Perhaps you found something at Bervirius' Tomb that could help to protect you from Rashiliyia's attacks?`
                    : `But I think we must take Zadimus' clue literally and get some item that belonged to Bervirius as it may be the only way to approach Rashiliyia. Perhaps something like this exists in his tomb?`,
            ],
        ],
        `The spirit rambled on about some nonsense.`,
        [
            player => [Mood.neutral, `The spirit rambled on about some nonsense.`],
            trufitus => [Mood.neutral, `Oh, so it most likely was not very important then.`],
        ],
    ],
];

export const noReason = (): DialogueTree => [
    player => [Mood.neutral, `No reason really.`],
    trufitus => [Mood.neutral, `Well why are you showing it to me then?`],
    options => [`It appeared when I buried Zadimus' corpse.`, [leadTo(fromZadimus)], `I'm not sure.`, [leadTo(notSure)]],
];

const notSure = (): DialogueTree => [
    player => [Mood.neutral, `I'm not sure.`],
    trufitus => [Mood.neutral, `Oh, right. Come back and talk with me if you get an idea.`],
];

export const sacredGround = (): DialogueTree => [
    player => [Mood.neutral, `Is there any sacred ground around here?`],
    trufitus => [Mood.neutral, `The ground in the centre of the village is very sacred to us. Maybe you could try there?`],
];

export const whatItOpens = (): DialogueTree => [
    player => [Mood.neutral, `Do you know what it opens?`],
    trufitus => [
        Mood.neutral,
        `You must already know what it opens to have carved it so pefectly. Perhaps in your travels you have come across some unique doors with a unique lock? I hope this helps with your quest.`,
    ],
];

export const madeFromShard = (): DialogueTree => [
    player => [Mood.neutral, `I made it from the bone shard that Zadimus gave me.`],
    trufitus => [Mood.neutral, `How very inventive Bwana. You must have seen the lock to have crafted it so well. Does the key work?`],
    options => [
        `Yes and I explored inside some sort of cavern.`,
        [leadTo(exploredCavern)],
        `I don't know, I haven't tried it yet.`,
        [leadTo(notTriedYet)],
    ],
];

const notTriedYet = (): DialogueTree => [
    player => [Mood.neutral, `I don't know, I haven't tried it yet.`],
    trufitus => [
        Mood.neutral,
        `It may be an idea to try it and then scout out the area. If it relates to Rashiliyia, it might help us to defeat her.`,
    ],
];

const exploredCavern = (): DialogueTree => [
    player => [Mood.neutral, `Yes and I explored inside some sort of cavern.`],
    trufitus => [Mood.neutral, `How interesting Bwana, did you find anything?`],
    options => [
        `Not really.`,
        [
            player => [Mood.neutral, `Not really.`],
            trufitus => [Mood.neutral, `Maybe you should go back and try to find some more things.`],
            // Both games; Lost City: "Maybe there are more items to be found at Ah Za Rhoon?"
            trufitus => [Mood.neutral, `Show me any other items that you may have. We need any clue to locate Rashiliyia's resting place.`],
        ],
        `Yes, I found lots of things.`,
        [
            player => [Mood.neutral, `Yes, I found lots of things.`],
            trufitus => [Mood.neutral, `If you let me see them Bwana, perhaps I can offer you some extra information.`],
        ],
    ],
];

const buriedZadimus = (): DialogueTree => [
    player => [Mood.neutral, `I have just buried Zadimus' corpse.`],
    trufitus => [Mood.neutral, `Something seems different about you. You look like you have seen a ghost?`],
    player => [Mood.neutral, `It just so happens that I have!`],
    trufitus => [Mood.neutral, `Oh! So you managed to bury Zadimus's corpse?`],
    player => [Mood.neutral, `Yes, it was pretty grisly!`],
    leadTo(whatItSaid),
];

export const takesRemains = (): DialogueTree => [
    player => [Mood.neutral, `Can you take them off my hands?`],
    trufitus => [Mood.neutral, `I dare not take them, I may be taken over by the evil spirit of Rashiliyia!`],
    options => [`What should I do with them?`, [leadTo(whatWithRemains)], `Thanks!`, [leadTo(moreThanWelcome)]],
];

export const whatWithRemains = (): DialogueTree => [
    player => [Mood.neutral, `What should I do with them?`],
    trufitus => [Mood.neutral, `Hmm, I'm not exactly sure... Perhaps there is a clue in one of the artefacts you have found?`],
    options => [`Can you take them off my hands?`, [leadTo(takesRemains)], `Thanks!`, [leadTo(moreThanWelcome)]],
];

/** What one may ask him next, by how far one is; `isOfZadimus` where he has just answered about him. */
const asksOn = (player: Player, isOfZadimus: boolean): DialogueTree => {
    const burial = [`I have just buried Zadimus' corpse.`, [leadTo(buriedZadimus)]];
    const son = [`I need help with Bervirius.`, [leadTo(aboutSon)]];
    const things = [`I have some items that I need help with.`, [leadTo(askAboutItems)]];
    const priest = [`I need help with Zadimus.`, [leadTo(aboutZadimus)]];
    const her = [`I need help with Rashiliyia.`, [leadTo(aboutRashiliyia)]];
    const temple = [`I need some help with the Temple of Ah Za Rhoon.`, [leadTo(aboutTemple)]];
    const hasShard = hasOne(player, Item.shard);
    if (stageOf(player) >= Stage.inSonsTomb) {
        return [
            options =>
                hasShard
                    ? [...burial, ...son, ...things, ...temple, ...(isOfZadimus ? her : priest)]
                    : [...son, ...things, ...priest, ...her, ...temple],
        ];
    }
    return [options => (hasShard ? [...burial, ...things, ...temple, ...priest, ...her] : [...things, ...priest, ...her, ...temple])];
};
export const whatElse = (player: Player): DialogueTree => asksOn(player, false);
const whatElseThanZadimus = (player: Player): DialogueTree => asksOn(player, true);

export const hasNoUseForIt = (): DialogueTree => [
    player => [Mood.neutral, `Have a look at this.`],
    trufitus => [Mood.neutral, `Hmmm, I'm not sure you will get much use out of this. Why not see if you can sell it in Shilo Village.`],
];
