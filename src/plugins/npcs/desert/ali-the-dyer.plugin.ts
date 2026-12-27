import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { plainTalk } from '@plugins/npcs/talk/plain-talk';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';

/**
 * Ali the dyer in Pollnivneach's north, who makes Aggie's three dyes for more coins: OSRS's Transcript:Ali the dyer. That she makes them of the player's own
 * things is in the RuneScape wiki of 5 October 2007 as well. The boxes call her Rana, as Jagex's do.
 *
 * UNVERIFIED (MF-188): that the words are of 2006, and the price, which no older source has: 25 coins is today's. And the faces. A film of 2006 of
 * a dye bought from her would settle them.
 */
const COINS = 'rs:coins';
const PRICE = 25;

interface Dye {
    colour: string;
    dye: string;
    of: string;
    amount: number;
    lacking: string;
    /** What she says of it, and where the thing is to be had. */
    needs: string[];
    handing: string;
    where: string;
    answer: DialogueTree;
}

const RED: Dye = {
    colour: 'red',
    dye: 'rs:red_dye',
    of: 'rs:redberries',
    amount: 3,
    lacking: 'berries',
    needs: [`Hmm.... 3 lots of redberries should do the trick and ${PRICE} coins should cover any other costs.`],
    handing: 'the redberries and some coins',
    where: `Where would I find a redberry bush?`,
    answer: [
        player => [Mood.quiz, `Where would I find a redberry bush?`],
        npc => [Mood.neutral, `Well you could try growing them. They shouldn't be too hard to grow.`],
        player => [Mood.quiz, `If I didn't care to grow my own, where else could I get some?`],
        npc => [
            Mood.neutral,
            `Well I know for sure that the desert climate wouldn't suit them. I have mine picked for me in the woods south of Varrock.`,
        ],
    ],
};

const YELLOW: Dye = {
    colour: 'yellow',
    dye: 'rs:yellow_dye',
    of: 'rs:onion',
    amount: 2,
    lacking: 'onions',
    needs: [
        `Yellow is an awkward colour to recreate, I guess if you got me 2 onions I could use their skins to make a warm yellow dye for you. Oh yes and lest I forget I'll need ${PRICE} coins to cover the cost of the glass ware and`,
        `my wages.`,
    ],
    handing: 'two onions',
    where: `Where could I find some onions?`,
    answer: [
        player => [Mood.quiz, `Where could I find some onions?`],
        npc => [Mood.happy, `Generally you would find onions in vegetable gardens, silly.`],
        player => [Mood.neutral, `Ok you have me there but is there anywhere around here where I could get my hands on some onions?`],
        npc => [
            Mood.neutral,
            `I really don't know. A friend of mine grows hers on a farms near Draynor village. But that's a little far from here to be useful.`,
        ],
    ],
};

const BLUE: Dye = {
    colour: 'blue',
    dye: 'rs:blue_dye',
    of: 'rs:woad_leaf',
    amount: 2,
    lacking: 'woad leaves',
    needs: [`To make a bottle of blue dye I'll need 2 woad leaves and ${PRICE} coins from you.`],
    handing: 'the woad leaves and some coins',
    where: `Where can I get some woad leaves?`,
    answer: [
        player => [Mood.quiz, `Where can I get some woad leaves?`],
        npc => [Mood.neutral, `Woad leaves are fairly rare. My other customers tell me there's a gardener in Falador who grows them.`],
    ],
};

const make = (player: Player, { colour, dye, of, amount, lacking, handing }: Dye): DialogueTree => {
    if (player.inventory.amount(gameId(of)) < amount) {
        return [text => `You don't have enough ${lacking} to make the ${colour} dye.`];
    }
    if (player.inventory.amount(gameId(COINS)) < PRICE) {
        return [text => `You don't have enough coins to pay for the dye.`];
    }
    return [
        player => [Mood.happy, `Ok make me some ${colour} dye please.`],
        execute(() => {
            takeItems(player, gameId(of), amount);
            takeItems(player, gameId(COINS), PRICE);
            player.giveItem(gameId(dye));
        }),
        text =>
            `You hand ${handing} to Rana, who then rummages around some shelves, eventually finding a ${colour} bottle, which she then hands to you.`,
    ];
};

const asksFor = (player: Player, wanted: Dye): DialogueTree => [
    player => [Mood.quiz, `What do you need to make ${wanted.colour} dye?`],
    ...wanted.needs.map(line => (npc: unknown) => [Mood.neutral, line]),
    options => [
        `Okay, make me some ${wanted.colour} dye please.`,
        [leadTo(() => make(player, wanted))],
        `I don't think I have all the ingredients yet.`,
        [
            player => [Mood.confused, `I don't think I have all the ingredients yet.`],
            npc => [Mood.neutral, `You know what you need to get, now come back when you have them. Goodbye for now.`],
        ],
        `I can do without dye at that price.`,
        [
            player => [Mood.neutral, `I can do without dye at that price.`],
            npc => [
                Mood.neutral,
                `Fair enough, I still think that the price is fairly reasonable considering that I'm the only source of dye this side of the Shantay pass.`,
            ],
        ],
        wanted.where,
        [leadTo(() => wanted.answer)],
    ],
];

const talkOf = (player: Player): DialogueTree => {
    const dyes: DialogueTree = [
        player => [Mood.quiz, `Can you make dyes for me please?`],
        npc => [
            Mood.happy,
            `What colour dye do you want? I can make you blue, red or yellow dyes for you. If you bring me the correct raw materials.`,
        ],
        options => [
            ...[RED, YELLOW, BLUE].flatMap(each => [`What do you need to make ${each.colour} dye?`, [leadTo(() => asksFor(player, each))]]),
            `On second thoughts I don't really need any dye.`,
            [player => [Mood.neutral, `On second thoughts, I don't think that I need some dye right now.`]],
        ],
    ];

    return [
        player => [Mood.happy, `Wow! look at this place, it's so colourful.`],
        npc => [Mood.happy, `Why thank you. Can I help you with anything?`],
        player => [Mood.quiz, `I take it by the clothes you are wearing and this room that you are in the dye trade?`],
        npc => [Mood.neutral, `How observant of you.`],
        options => [
            `Could you make some dye for me please?`,
            [leadTo(() => dyes)],
            `How did you get into the colour business?`,
            [
                player => [Mood.quiz, `How did you get into the colour business?`],
                npc => [Mood.neutral, `Well, it's quite simple really my mother was a drysalter and I learnt the trade from her.`],
                player => [Mood.confused, `Umm, what's a drysalter, it isn't a medical condition is it?`],
                npc => [
                    Mood.happy,
                    `No silly, it's someone who deals with preservatives and dyes. I didn't really enjoy the preservative side of things so I've chosen to deal solely in dyeing.`,
                ],
                player => [Mood.quiz, `So how's business then?`],
                npc => [Mood.laugh, `It's a dyeing trade! Oh gosh, I'm sorry, that was a truly dreadful joke.`],
                player => [Mood.neutral, `Hmm yes, about the worst I've heard today at least.`],
                npc => [
                    Mood.neutral,
                    `Thanks. But really, it's not the best around here, nearly everyone in this town wears only white, which means I don't exactly do a roaring trade. Now is there anything I can get you?`,
                ],
                options => [
                    `Could you make some dye for me please?`,
                    [leadTo(() => dyes)],
                    `No thanks, I'm just having a look around.`,
                    [player => [Mood.neutral, `No thanks, I'm just having a look around.`]],
                ],
            ],
        ],
    ];
};

export default {
    pluginId: 'rs:ali_the_dyer',
    hooks: [plainTalk('rs:ali_the_dyer', talkOf)],
} satisfies ContentPlugin;
