import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { FEED, QUEST_ID, Stage, allAreBurnt, goesFrom, isDone, stageOf } from './stages';

/**
 * Councillor Halgrive before East Ardougne's church: Lost City 377's councillor_halgrive.rs2.
 *
 * UNVERIFIED (MF-186): OSRS has a question more of him, whether it is the plague at all. A film of 2006 of him would settle it.
 */
export const HALGRIVE = 'rs:councillor_halgrive';

const givesFeed = (player: Player): void => giveOrDrop(player, { itemId: gameId(FEED), amount: 1 });

const meets = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello. How are you?`],
    halgrive => [Mood.sad, `I've been better.`],
    options => [
        `What's wrong?`,
        [
            player => [Mood.quiz, `What's wrong?`],
            halgrive => [
                Mood.confused,
                `You may or may not be aware, but a plague has spread across West Ardougne. Now, so far, our efforts to contain it have been largely successful, for the most part.`,
            ],
            halgrive => [
                Mood.confused,
                `However, four sheep recently escaped from a farm near the city. When they were found, we noticed that they were strangely discoloured, so we asked the mourners to examine them.`,
            ],
            halgrive => [Mood.sad, `They believe that the sheep have become infected with the plague.`],
            halgrive => [
                Mood.confused,
                `As the councillor responsible for public health and safety here in East Ardougne, I am looking for someone to herd these sheep into a safe enclosure, kill them quickly and cleanly and then dispose of the remains hygienically in a special incinerator.`,
            ],
            halgrive => [
                Mood.neutral,
                `Unfortunately nobody wants to risk catching the plague, and I am unable to find someone willing to undertake this mission for me.`,
            ],
            options => [
                `I can do that for you.`,
                [
                    player => [Mood.neutral, `I can do that for you.`],
                    halgrive => [
                        Mood.happy,
                        `Y-you will??? That is excellent news! Head to the enclosure we have set up on Farmer Brumty's land to the north of the city; the four infected sheep should still be somewhere in that vicinity.`,
                    ],
                    halgrive => [
                        Mood.neutral,
                        `Before you will be allowed to enter the enclosure, however, you must ensure you have some kind of protective clothing to prevent contagion.`,
                    ],
                    player => [Mood.quiz, `Where can I find some protective clothing then?`],
                    halgrive => [
                        Mood.neutral,
                        `Doctor Orbon wears it when conducting mercy missions to the infected parts of the city. You should be able to find him in the chapel just north of here.`,
                    ],
                    halgrive => [
                        Mood.neutral,
                        `Please also take this poisoned sheep feed; we believe poisoning the sheep will minimise the risk of airborne contamination, and is of course also more humane to the sheep.`,
                    ],
                    text => `The councillor gives you some poisoned sheep feed.`,
                    execute(() => {
                        if (stageOf(player) === Stage.notStarted) {
                            givesFeed(player);
                            goesFrom(player, Stage.notStarted, Stage.needsSuit);
                        }
                    }),
                    player => [Mood.neutral, `How will I know which sheep are infected?`],
                    halgrive => [
                        Mood.sad,
                        `The poor creatures have developed strangely discoloured wool and flesh. You should have no trouble spotting them.`,
                    ],
                ],
                `That's not a job for me.`,
                [
                    player => [Mood.shock, `That's not a job for me.`],
                    halgrive => [
                        Mood.sad,
                        `I do not blame you adventurer. It is not particularly pleasant work. My problem remains however. If you know anyone suitable please send them this way; time is of the essence.`,
                    ],
                ],
            ],
        ],
        `That's life for you.`,
        [
            player => [Mood.neutral, `That's life for you.`],
            halgrive => [Mood.sad, `That's what concerns me... There might not be much life around here soon.`],
        ],
    ],
];

const givesMoreFeed = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Some more sheep poison would be appreciated...`],
    halgrive => [Mood.neutral, `Certainly adventurer. Please hurry!`],
    text => `The councillor gives you some more poisoned sheep feed.`,
    execute(() => givesFeed(player)),
];
const urges: DialogueTree = [
    halgrive => [
        Mood.sad,
        `Please... please find and dispose of those four diseased sheep as quickly as possible. Every second the risk of contamination grows!`,
    ],
    halgrive => [Mood.neutral, `If you need some more protective clothing, speak to Doctor Orbon in the chapel just north of here.`],
];
const asks: DialogueTree = [halgrive => [Mood.quiz, `Have you managed to find and dispose of those four sheep yet?`]];
const notYet: DialogueTree = [
    ...asks,
    player => [Mood.confused, `Uh... yeah... not quite just yet...`],
    halgrive => [
        Mood.angry,
        `Not quite's not good enough. It is vital you catch, kill, and incinerate all four sheep as quickly as possible. Each second they are free, the risk of further contagion increases.`,
    ],
    player => [Mood.neutral, `Ok, I'll get to it.`],
];
const pays: DialogueTree = [
    ...asks,
    player => [Mood.neutral, `Yes, I have.`],
    halgrive => [
        Mood.neutral,
        `Excellent work adventurer! Please let me reimburse you the 100 gold it cost you to purchase your protective clothing.`,
    ],
    halgrive => [
        Mood.neutral,
        `And in recognition of your service to the public health of Ardougne please accept this further 3000 coins as a reward.`,
    ],
];
/**
 * OSRS's (Transcript:Councillor Halgrive). Lost City has RuneScape Classic's end here, which is older than the quest's words: they were rewritten on
 * 18 April 2005, with Mourning's End Part I, whose sheep these are. UNVERIFIED (MF-194): the faces.
 */
const afterwards: DialogueTree = [
    player => [Mood.neutral, `Hello again sir.`],
    halgrive => [Mood.happy, `Well hello again adventurer! How are you today?`],
    player => [Mood.happy, `Fine thank you. And yourself?`],
    halgrive => [Mood.sad, `I'm okay. Sadly some more diseased sheep have appeared so I have them to deal with.`],
    player => [Mood.quiz, `Do you need me to help again?`],
    halgrive => [Mood.neutral, `Thank you for the kind offer. You've done enough though. We'll find someone else to deal with these ones.`],
];

export const talkToHalgrive = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const talks = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'halgrive' }], tree);
    const hasFeed = player.inventory.has(FEED);
    switch (stageOf(player)) {
        case Stage.notStarted:
            await talks(meets(player));
            break;
        case Stage.needsSuit:
            await talks([
                ...urges,
                ...(hasFeed ? [player => [Mood.neutral, `I'll do my best sir.`]] : givesMoreFeed(player)),
            ] as DialogueTree);
            break;
        case Stage.herdsSheep:
            if (!allAreBurnt(player)) {
                await talks(hasFeed ? notYet : givesMoreFeed(player));
            } else if ((await talks(pays)) && !isDone(player)) {
                player.setQuestProgress(QUEST_ID, 'complete');
            }
            break;
        default:
            await talks(afterwards);
    }
};
