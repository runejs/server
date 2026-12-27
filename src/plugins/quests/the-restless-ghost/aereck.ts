import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { QUEST_ID, SKULL, Stage, stageOf } from './stages';

/**
 * Father Aereck in Lumbridge church. The quest's lines are the 2006 rework's (OSRS wiki transcript); his talk about
 * Saradomin and the church, which the transcript folds away, is 2004scape's father_aereck.rs2.
 */
const whoIsSaradomin: DialogueTree = [
    player => [Mood.quiz, `Who's Saradomin?`],
    aereck => [Mood.shock, `Surely you have heard of the god, Saradomin?`],
    aereck => [Mood.neutral, `He who creates the forces of goodness and purity in this world? I cannot believe your ignorance!`],
    aereck => [Mood.neutral, `This is the God with more followers than any other!.. At least in this part of the world.`],
    aereck => [Mood.neutral, `He who created this world along with his brothers Guthix and Zamorak?`],
    options => [
        `Oh, THAT Saradomin...`,
        [player => [Mood.neutral, `Oh, THAT Saradomin...`], aereck => [Mood.confused, `There... is only one Saradomin...`]],
        `Oh, sorry. I'm not from this world.`,
        [
            player => [Mood.neutral, `Oh, sorry. I'm not from this world.`],
            aereck => [Mood.shock, `...`],
            aereck => [Mood.neutral, `That's... strange.`],
            // UNVERIFIED (CQ-121): "you know" and "tentacles" are both games', so of August 2007, the stops Old School's; Lost City 377 has "were all slime and tenticles."
            aereck => [Mood.neutral, `I thought things not from this world were all... You know. Slime and tentacles.`],
            options => [
                `You don't understand. This is a computer game!`,
                [
                    player => [Mood.neutral, `You don't understand. This is a computer game!`],
                    aereck => [Mood.confused, `I... beg your pardon?`],
                    player => [Mood.neutral, `Never mind.`],
                ],
                `I am - do you like my disguise?`,
                [
                    player => [Mood.happy, `I am - do you like my disguise?`],
                    aereck => [Mood.shock, `Aargh! Begone foul creature from another dimension!`],
                    player => [Mood.happy, `Ok, ok, I was only joking...`],
                ],
            ],
        ],
    ],
];

const nicePlace: DialogueTree = [
    player => [Mood.happy, `Nice place you've got here.`],
    aereck => [Mood.happy, `It is, isn't it? It was built over 230 years ago.`],
];

const lookingForAQuest = (player: Player): DialogueTree => [
    player => [Mood.happy, `I'm looking for a quest.`],
    aereck => [Mood.happy, `That's lucky, I need someone to do a quest for me.`],
    // The two answers as on 7_wYkNHq8rs (12 December 2006, 0:43); OSRS has "Okay", under a "Start The Restless Ghost quest?" of its own
    options => [
        `Ok, let me help then.`,
        [
            player => [Mood.happy, `Ok, let me help then.`],
            execute(() => player.setQuestProgress(QUEST_ID, Stage.started)),
            aereck => [
                Mood.happy,
                `Thank you. The problem is, there is a ghost in the church graveyard. I would like you to get rid of it.`,
            ],
            aereck => [Mood.happy, `If you need any help, my friend Father Urhney is an expert on ghosts.`],
            aereck => [
                Mood.happy,
                // 7_wYkNHq8rs (12 December 2006), 1:01, and 0gnD-YXAF3U (3 November 2007), 0:26; Old School's transcript has "the far west"
                `I believe he is currently living as a hermit in Lumbridge swamp. He has a little shack in the south-west of the swamps.`,
            ],
            aereck => [
                Mood.happy,
                `Exit the graveyard through the south gate to reach the swamp. I'm sure if you told him that I sent you he'd be willing to help.`,
            ],
            aereck => [Mood.happy, `My name is Father Aereck by the way. Pleased to meet you.`],
            player => [Mood.happy, `Likewise.`],
            aereck => [Mood.neutral, `Take care travelling through the swamps, I have heard they can be quite dangerous.`],
            player => [Mood.happy, `I will, thanks.`],
        ],
        `Sorry, I don't have time right now.`,
        [
            player => [Mood.neutral, `Sorry, I don't have time right now.`],
            aereck => [Mood.neutral, `Oh well. If you do have some spare time on your hands, come back and talk to me.`],
        ],
    ],
];

const underWay = (player: Player, stage: number): DialogueTree => {
    const asked: DialogueTree = [aereck => [Mood.neutral, `Have you got rid of the ghost yet?`]];
    if (stage === Stage.started) {
        return [
            ...asked,
            player => [Mood.sad, `I can't find Father Urhney at the moment.`],
            aereck => [Mood.happy, `Well, you can get to the swamp he lives in by going south through the cemetery.`],
            aereck => [
                Mood.happy,
                `You'll have to go right into the far western depths of the swamp, near the coastline. That is where his house is.`,
            ],
        ];
    }
    if (stage === Stage.spokenUrhney) {
        return [
            ...asked,
            player => [Mood.neutral, `I had a talk with Father Urhney. He has given me this funny amulet to talk to the ghost with.`],
            aereck => [
                Mood.confused,
                `I always wondered what that amulet was... Well, I hope it's useful. Tell me when you get rid of the ghost!`,
            ],
        ];
    }
    if (stage === Stage.spokenGhost) {
        return [
            ...asked,
            player => [
                Mood.neutral,
                `I've found out that the ghost's corpse has lost its skull. If I can find the skull, the ghost should leave.`,
            ],
            aereck => [Mood.neutral, `That WOULD explain it.`],
            aereck => [Mood.neutral, `Hmmmmm. Well, I haven't seen any skulls.`],
            player => [Mood.confused, `Yes, I think a warlock has stolen it.`],
            aereck => [Mood.angry, `I hate warlocks.`],
            aereck => [Mood.happy, `Ah well, good luck!`],
        ];
    }
    if (!player.inventory.has(SKULL)) {
        // The transcript has no lost-skull case: 2004scape's
        return [
            ...asked,
            // 2004scape's branch, from before the 2006 rework; RuneScape's transcript has the line word for word
            player => [Mood.sad, `Well, I found the ghost's skull but then lost it.`],
            aereck => [Mood.neutral, `Don't worry, I'm sure you'll find it again.`],
        ];
    }
    return [
        ...asked,
        player => [Mood.happy, `I've finally found the ghost's skull!`],
        aereck => [Mood.happy, `Great! Put it in the ghost's coffin and see what happens!`],
    ];
};

export const talkToAereck: npcInteractionActionHandler = ({ player, npc }) => {
    const stage = stageOf(player);
    let tree: DialogueTree;
    if (stage === 'complete') {
        tree = [
            // Recording 1858 (rune-js-research): his greeting once the ghost is gone
            aereck => [Mood.happy, `Thank you for getting rid of that awful ghost for me! May Saradomin always smile upon you!`],
            // UNVERIFIED (ST-8): these two are the OSRS transcript's. In Lost City 377 he still welcomes one to the church, and gives the same
            // answer to "I'm looking for a quest!". A film of him after the quest would settle it.
            player => [Mood.happy, `I'm looking for a new quest.`],
            aereck => [Mood.happy, `Sorry, I only had the one quest.`],
        ];
    } else if (stage === Stage.notStarted) {
        tree = [
            aereck => [Mood.happy, `Welcome to the church of holy Saradomin.`],
            options => [
                `Who's Saradomin?`,
                whoIsSaradomin,
                `Nice place you've got here.`,
                nicePlace,
                `I'm looking for a quest!`,
                lookingForAQuest(player),
            ],
        ];
    } else {
        tree = underWay(player, stage);
    }
    dialogue([player, { npc, key: 'aereck' }], tree);
};
