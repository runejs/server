import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { plainTalk } from '@plugins/npcs/talk/plain-talk';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';

/**
 * Ali the Kebab seller of Pollnivneach: OSRS's Transcript:Ali the Kebab seller, at any time but in The Feud. The super kebab's five coins are in the
 * RuneScape wiki's Super kebab of 4 October 2007 too, whose page of him (27 November 2007) has the sauce among what he deals in.
 *
 * UNVERIFIED (MF-188): that the words, the plain kebab's three coins and the sauce for nothing are of 2006; the faces; and what he says to somebody
 * without room for a kebab, which no source has: here the inventory's own line. A film of 2006 of him would settle them.
 */
const COINS = 'rs:coins';

type Kebab = { item: string; price: number };
const STANDARD: Kebab = { item: 'rs:kebab', price: 3 };
const EXTRA_HOT: Kebab = { item: 'rs:super_kebab', price: 5 };
const SAUCE = 'rs:red_hot_sauce';

/** Coins that are all spent leave their slot to the kebab. */
const hasRoom = ({ inventory }: Player, price: number): boolean => inventory.hasSpace() || inventory.amount(gameId(COINS)) === price;

const talkOf = (player: Player): DialogueTree => {
    const buy = ({ item, price }: Kebab): DialogueTree => {
        if (player.inventory.amount(gameId(COINS)) < price) {
            return [player => [Mood.sad, `I seem to be short on coins. Sorry.`], leadTo(() => anythingElse)];
        }
        if (!hasRoom(player, price)) {
            return [execute(() => player.sendMessage(`You don't have enough space in your inventory.`))];
        }
        return [
            execute(() => {
                takeItems(player, gameId(COINS), price);
                player.giveItem(gameId(item));
            }),
            npc => [Mood.happy, `Here you go.`],
            player => [Mood.happy, `Thanks.`],
            leadTo(() => anythingElse),
        ];
    };

    const standard: DialogueTree = [
        player => [Mood.neutral, `I want a standard kebab, please.`],
        npc => [Mood.happy, `That will be three gold coins.`],
        leadTo(() => buy(STANDARD)),
    ];

    const extraHot: DialogueTree = [
        player => [Mood.happy, `Could I have one of those crazy hot kebabs of yours?`],
        npc => [Mood.happy, `One super kebab coming up! Be careful, they really are as hot as they're made out to be.`],
        player => [Mood.neutral, `Sure, sure.`],
        leadTo(() => buy(EXTRA_HOT)),
    ];

    const sauce: DialogueTree = [
        player => [Mood.quiz, `Would you sell me that bottle of special kebab sauce?`],
        npc => [Mood.neutral, `Well, that depends. What do you intend to do with it?`],
        player => [Mood.neutral, `Don't worry, I've no intention of setting up a rival kebab shop.`],
        npc => [Mood.quiz, `But then what do you want it for?`],
        player => [Mood.happy, `I don't know, but I think I could have a little bit of fun with it.`],
        npc => [
            Mood.confused,
            `You're not going to put it in Drunken Ali's drink, are you? That's what happened the last time I gave someone the sauce.`,
        ],
        player => [Mood.neutral, `No, that would be a bit cliché. I think I'll come up with something more original.`],
        leadTo(() =>
            player.inventory.hasSpace()
                ? [
                      execute(() => player.giveItem(gameId(SAUCE))),
                      npc => [Mood.neutral, `Just be careful with it, it's potent enough to give a camel the runs.`],
                      player => [Mood.happy, `Thank you very much.`],
                      leadTo(() => anythingElse),
                  ]
                : [
                      player => [Mood.neutral, `Actually, I might get back to you on the sauce. I'm a bit overburdened as it is.`],
                      leadTo(() => anythingElse),
                  ],
        ),
    ];

    const difference: DialogueTree = [
        player => [Mood.quiz, `What is the difference between the standard and the extra-hot kebab?`],
        npc => [
            Mood.neutral,
            `If I told you that I would have to kill you. Kebab construction is a cut-throat industry. The extra-hot kebab gives me my competitive edge and if I were to divulge my secrets to every passing adventurer, I'd`,
        ],
        npc => [Mood.neutral, `soon be out of business.`],
        player => [Mood.quiz, `So there's no difference except the sauce you use?`],
        npc => [Mood.angry, `Shh! Keep your voice down. You should have told me you were from the union.`],
        options => [
            `I want a kebab, please.`,
            [leadTo(() => standard)],
            `Could I have an extra-hot kebab please?`,
            [leadTo(() => extraHot)],
            `Would you sell me that bottle of special kebab sauce?`,
            [leadTo(() => sauce)],
            `Listen I've got to run. I'll catch you later.`,
            [player => [Mood.neutral, `Listen, I've got to run. I'll catch you later.`]],
        ],
    ];

    const wares: DialogueTree = [
        options => [
            `I want a standard kebab, please.`,
            [leadTo(() => standard)],
            `Could I have an extra-hot kebab please?`,
            [leadTo(() => extraHot)],
            `Would you sell me that bottle of special kebab sauce?`,
            [leadTo(() => sauce)],
            `What is the difference between the standard and the extra-hot kebab?`,
            [leadTo(() => difference)],
            `I need some information.`,
            [
                player => [Mood.neutral, `I need some information.`],
                npc => [
                    Mood.neutral,
                    `If information is what you need, there are many better people to ask than myself who could help you. One of the town's street urchins or perhaps the local drunk. I may be many things to many different people, but a`,
                ],
                npc => [Mood.neutral, `gossip I am not.`],
                leadTo(() => anythingElse),
            ],
        ],
    ];

    const anythingElse: DialogueTree = [
        npc => [Mood.happy, `Is there anything else I can do for you?`],
        options => [
            `Yes, actually.`,
            [leadTo(() => wares)],
            `No thanks, I'm good.`,
            [
                player => [Mood.neutral, `No thanks, I'm good.`],
                npc => [Mood.happy, `Come back soon, I could do with a few more customers.`],
            ],
        ],
    ];

    return [
        player => [Mood.happy, `Hello.`],
        npc => [Mood.happy, `Hello. What can I do for you?`],
        player => [Mood.neutral, `I don't know, what can you do for me?`],
        npc => [Mood.neutral, `Well, that depends.`],
        player => [Mood.quiz, `Depends on what?`],
        npc => [Mood.neutral, `It depends on whether you like kebabs or not.`],
        player => [Mood.quiz, `Why is that?`],
        npc => [Mood.neutral, `Seeing as I'm in the kebab construction industry, I mainly help people in need of a kebab.`],
        player => [Mood.quiz, `Well then, what kind of kebabs do you, er, construct?`],
        // UNVERIFIED (RW-1): "RuneScape", where Old School has "Gielinor": 2009scape puts its own server's name here. A film of 2006 would settle it
        npc => [
            Mood.happy,
            `I offer two different types of kebabs: the standard run- of-the-mill kebab seen throughout RuneScape and enjoyed by many an intoxicated dwarf, and my speciality, the extra-hot kebab. So which shall it be?`,
        ],
        leadTo(() => wares),
    ];
};

export default {
    pluginId: 'rs:ali_the_kebab_seller',
    hooks: [plainTalk('rs:ali_the_kebab_seller', talkOf)],
} satisfies ContentPlugin;
