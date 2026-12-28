import { type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { COMPLETE, ORB, Stage, stageOf } from './stages';

/** The village's people round the King: remsai.rs2, local_gnome.rs2, bolkoy.rs2 and kalron.rs2. UNVERIFIED (CQ-120). */
const says =
    (tree: (player: Player, stage: number) => DialogueTree): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        await dialogue([player, { npc, key: 'npc' }], tree(player, stageOf(player)));
    };

export const talkToRemsai = says((player, stage) => {
    switch (stage) {
        case Stage.notStarted:
            return [
                player => [Mood.neutral, `Hello.`],
                npc => [Mood.happy, `Well done, well done.\nNot many find their way in here.`],
                npc => [Mood.happy, `I'm Remsai, a tree gnome.\nWe live in this maze for our protection.\nHave a look around and enjoy.`],
            ];
        case Stage.foundOrb:
            return [
                player => [Mood.neutral, `Hello Remsai.`],
                npc => [Mood.quiz, `Hello, did you find the orb?`],
                ...(player.inventory.has(ORB)
                    ? [player => [Mood.happy, `I have it here.`], npc => [Mood.happy, `You're our saviour.`]]
                    : player.bank.has(ORB)
                      ? [
                            player => [Mood.sad, `Yes, although I've not got it with me right now.`],
                            npc => [Mood.sad, `Please, we must have the orb if we are to survive.`],
                        ]
                      : [
                            player => [Mood.sad, `No, I'm afraid not.`],
                            npc => [Mood.sad, `Please, we must have the orb if we are to survive.`],
                        ]),
            ];
        case Stage.returnedOrb:
            return [
                player => [Mood.quiz, `Are you ok?`],
                npc => [
                    Mood.sad,
                    `Khazard's men came.\nWithout the orb we were defenceless.\nThey killed many and then took our last hope,\nthe other orbs.`,
                ],
                npc => [Mood.sad, `Now surely we're all doomed.\nWithout them the spirit tree is useless.`],
            ];
        case Stage.beatWarlord:
            return [
                player => [Mood.happy, `I've returned.`],
                npc => [
                    Mood.happy,
                    `You're back, well done brave adventurer.\nNow the orbs are safe\nwe can perform the ritual for the spirit tree.\nWe can live in peace once again.`,
                ],
            ];
        case COMPLETE:
            return [
                player => [Mood.happy, `Hello.`],
                npc => [Mood.happy, `Hi there traveller.\nYou're a legend around these parts.`],
                player => [Mood.happy, `Thanks Remsai.`],
            ];
        default:
            return [
                npc => [Mood.sad, `Oh my, oh my!`],
                player => [Mood.quiz, `What's wrong?`],
                npc => [Mood.sad, `The orb, they have the orb.\nIt must be returned or we're doomed.`],
            ];
    }
});

export const talkToLocalGnome = says((_, stage) => {
    switch (stage) {
        case Stage.foundOrb:
            return [
                player => [Mood.neutral, `Hello little man.`],
                npc => [Mood.happy, `Little man stronger than big man. Hee hee, lardi dee, lardi da.`],
            ];
        case Stage.returnedOrb:
            return [
                player => [Mood.neutral, `Hi.`],
                npc => [Mood.happy, `Must save the orbs and kill the Khazard warlord.\nThat will be fun, hee hee.`],
            ];
        case Stage.beatWarlord:
            return [
                player => [Mood.neutral, `Hello gnome.`],
                npc => [
                    Mood.happy,
                    `Soon we're gonna have the sacred ceremony\nand boy am I going to party.\nLock up your daughters.\nHee hee.`,
                ],
            ];
        case COMPLETE:
            return [
                player => [Mood.neutral, `Hello.`],
                npc => [Mood.happy, `You're the best!`],
                player => [Mood.happy, `Thanks.`],
                npc => [Mood.happy, `Well I'm better. Hee hee.`],
            ];
        default:
            return [
                player => [Mood.neutral, `Hello.`],
                npc => [Mood.happy, `Lardi dee, lardi da.`],
                player => [Mood.confused, `Are you alright?`],
                npc => [Mood.happy, `Hee hee, lardi da, lardi dee.\n@whi@(The gnome appears to be singing.)`],
            ];
    }
});

export const talkToKalron = says((_, stage) => {
    switch (stage) {
        case Stage.notStarted:
            return [
                player => [Mood.neutral, `Hello.`],
                npc => [
                    Mood.sad,
                    `Gotta find a way out.\nWe built this maze for protection\nbut I can't get used to it.\nI'm always getting lost.`,
                ],
            ];
        case Stage.returnedOrb:
            return [
                player => [Mood.neutral, `Hello there.`],
                npc => [Mood.sad, `Oh my, oh my,\nthe village has been pillaged\nand I'm still lost.\nOh dear.`],
            ];
        case Stage.beatWarlord:
            return [
                player => [Mood.neutral, `Hello little man.`],
                npc => [Mood.sad, `Hello. I hope they come out and find me soon.\nIt's getting cold.`],
            ];
        case COMPLETE:
            return [
                player => [Mood.neutral, `Hello there, you look lost.`],
                npc => [Mood.angry, `Are you trying to be funny?`],
                player => [Mood.neutral, `No.`],
                npc => [Mood.angry, `Hmmm.`],
            ];
        default:
            return [
                player => [Mood.neutral, `Hello, how are you?`],
                npc => [Mood.sad, `Oh my. I'll never find my way back\nbefore Khazard's men come and hunt me down.`],
            ];
    }
});

const SHOP = 'rs:shop/gnomeshop';
const greetsAsShopkeeper = (player: Player, stage: number): DialogueTree => {
    switch (stage) {
        case Stage.foundOrb:
            return [
                player => [Mood.neutral, `Hello.`],
                ...(player.inventory.has(ORB)
                    ? [
                          npc => [Mood.shock, `Amazing, you recovered the orb.`],
                          npc => [Mood.happy, `Well I am impressed.\nWould you like to buy something?`],
                      ]
                    : [npc => [Mood.neutral, `I'm Bolkoy the village shopkeeper.\nWould you like to buy something?`]]),
            ];
        case Stage.returnedOrb:
            return [
                player => [Mood.neutral, `Hi.`],
                npc => [
                    Mood.sad,
                    `Oh, hello there.\nHave you heard? They took\nthe other orbs, it's terrible.\nI suppose the show must go on.`,
                ],
                npc => [Mood.sad, `Would you like to buy something?`],
            ];
        case Stage.beatWarlord:
            return [
                player => [Mood.happy, `Hello.`],
                npc => [
                    Mood.happy,
                    `Hello there.\nYou're that hero who saved the orbs.\nSoon we will perform the ritual\nand the village will be safe again.`,
                ],
                npc => [Mood.happy, `Anyway, would you like anything from my shop?`],
            ];
        case COMPLETE:
            return [
                player => [Mood.happy, `Hello.`],
                npc => [
                    Mood.happy,
                    `Welcome, welcome. It's good to see you again. The village is much safer now you have returned the orbs.`,
                ],
                npc => [Mood.happy, `By the way, I'm the village shop keeper.\nWould you like to buy something?`],
            ];
        default:
            return [
                player => [Mood.neutral, `Hello there.`],
                npc => [Mood.neutral, `Hello stranger, new to these parts?`],
                npc => [Mood.happy, `I'm Bolkoy by the way.\nI'm the village shopkeeper.\nWould you like to buy something?`],
            ];
    }
};
export const talkToBolkoy: npcInteractionActionHandler = async ({ player, npc }) => {
    let trades = false;
    await dialogue(
        [player, { npc, key: 'npc' }],
        [
            ...greetsAsShopkeeper(player, stageOf(player)),
            options => [
                `What have you got?`,
                [
                    player => [Mood.quiz, `What have you got?`],
                    npc => [Mood.neutral, `Take a look.`],
                    execute(() => {
                        trades = true;
                    }),
                ],
                `No thank you.`,
                [player => [Mood.neutral, `No thank you.`], npc => [Mood.neutral, `Ok, maybe later.`]],
            ],
        ],
    );
    if (trades) {
        findShop(SHOP)?.open(player);
    }
};
