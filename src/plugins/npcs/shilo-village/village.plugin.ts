import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { shiloIsOverrun } from '@plugins/travel/shilo-village';
import type { LandscapeObject } from '@runejs/filestore';
import { FLEEING } from './fleeing';

/**
 * Shilo Village's people and what they offer: Kaleb Paramaya's inn and its dormitory, Yohnus's furnace, Seravel's tickets
 * for the ship south of Cairn Isle, and Yanni Salika's antiques. Words, moods and prices are Lost City 377's scripts
 * (area_shilo), several of them after pictures of early 2005; OSRS has since rewritten them. While the village is overrun
 * they say what the OSRS wiki's transcripts have them say before the quest.
 */
const KALEB = 'rs:kaleb_paramaya';
const YOHNUS = 'rs:yohnus';
const SERAVEL = 'rs:seravel';
const YANNI = 'rs:yanni_salika';

/** A villager's talk, once the village is rid of its zombies. */
const inPeace =
    (talk: (player: Player, npc: Npc) => Promise<void>): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        if (shiloIsOverrun(player)) {
            await dialogue([player, { npc, key: 'villager' }], FLEEING);
            return;
        }
        await talk(player, npc);
    };

// The inn

const DORM_TICKET = 'rs:paramaya_ticket';
const REACH_FOR_LADDER = 828;
const DORMITORY = new Position(2861, 2995, 2);
const TAPROOM = new Position(2861, 2995, 1);

interface Offer {
    option: string;
    price: number;
    item: string;
    amount: number;
    bought: string;
}

const OFFERS: Offer[] = [
    { option: `Buy some wine: 1 Gold.`, price: 1, item: 'rs:wine', amount: 1, bought: `You purchase a jug of wine.` },
    { option: `Buy some Beer: 2 Gold.`, price: 2, item: 'rs:beer', amount: 1, bought: `You purchase a frothy glass of beer.` },
    {
        option: `Buy a nights rest: 35 Gold`,
        price: 35,
        item: DORM_TICKET,
        amount: 1,
        bought: `You purchase a ticket to access the dormitory.`,
    },
    {
        option: `Buy a pack of 5 Dorm tickets: 175 Gold`,
        price: 175,
        item: DORM_TICKET,
        amount: 5,
        bought: `You purchase 5 tickets to access the dormitory.`,
    },
];

const kaleb = inPeace(async (player, npc) => {
    const participants = [player, { npc, key: 'kaleb' }];
    let taken: Offer | null = null;
    await dialogue(participants, [
        player => [Mood.neutral, `Hello.`],
        kaleb => [Mood.neutral, `Hello Bwana, What can I do for you today?`],
        options => [
            `Can you tell me a bit about this this place?`,
            [
                player => [Mood.neutral, `Can you tell me a bit about this this place?`],
                kaleb => [Mood.neutral, `Of course Bwana, you look like a traveller!`],
                player => [Mood.neutral, `Yes I am actually!`],
                kaleb => [
                    Mood.neutral,
                    `Well, I am a traveller myself, and I have set up this hostel for adventurers and travellers who are weary from their journey.`,
                ],
                kaleb => [
                    Mood.neutral,
                    `There is a dormitory upstairs if you are tired, it costs 35 gold pieces which covers the cost of laundry and cleaning.`,
                ],
            ],
            ...OFFERS.flatMap(offer => [offer.option, [execute(() => (taken = offer))]]),
        ],
    ]);
    if (!taken) {
        return;
    }
    const { price, item, amount, bought }: Offer = taken;
    await dialogue(participants, [kaleb => [Mood.neutral, `Very good ${player.appearance.gender === 1 ? 'madam' : 'sir'}!`]]);
    if (coinsHeld(player) < price) {
        await dialogue(participants, [kaleb => [Mood.neutral, `Sorry Bwana, you don't have enough money.`]]);
        return;
    }
    player.sendMessage(bought);
    payCoins(player, price);
    for (let k = 0; k < amount; k++) {
        giveOrDrop(player, { itemId: gameId(item), amount: 1 });
    }
});

const climb = async (player: Player, to: Position): Promise<void> => {
    player.playAnimation(REACH_FOR_LADDER);
    try {
        await player.delayManager.scriptDelay(0);
    } catch {
        return;
    }
    player.teleport(to);
};

const upToDormitory: objectInteractionActionHandler = async ({ player }) => {
    const slot = player.inventory.findIndex(gameId(DORM_TICKET));
    if (slot === -1) {
        await dialogue(
            [player, { npc: KALEB, key: 'kaleb' }],
            [kaleb => [Mood.neutral, `You can buy a ticket to the dormitory from me. And have a lovely night's rest.`]],
        );
        return;
    }
    await dialogue([player], [text => `The barman takes your ticket and allows you up to the dormitory.`]);
    if (player.inventory.items[slot]?.itemId !== gameId(DORM_TICKET)) {
        return;
    }
    player.inventory.remove(slot);
    await climb(player, DORMITORY);
};

const downFromDormitory: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage(`You climb down the ladder.`);
    await climb(player, TAPROOM);
};

// The furnace

const FURNACE_PRICE = 20;
const SMITHY_DOOR: LandscapeObject = { objectId: 2266, x: 2856, y: 2963, level: 0, type: 0, orientation: 1 };
const SMITHY_DOOR_OPEN = 1532;
/** How far Yohnus still minds his door from. */
const MINDS_DOOR = 5;

const offerFurnace = async (player: Player, npc: Npc): Promise<void> => {
    const participants = [player, { npc, key: 'yohnus' }];
    let uses = false;
    await dialogue(participants, [
        yohnus => [Mood.neutral, `Sorry but the blacksmiths is closed.\nBut I can let you use the furnace at the cost\nof 20 gold pieces.`],
        options => [
            `Use Furnace - 20 Gold`,
            [execute(() => (uses = true))],
            `No thanks!`,
            [player => [Mood.neutral, `No thanks!`], yohnus => [Mood.neutral, `Very well Bwana, have a nice day.`]],
        ],
    ]);
    if (!uses) {
        return;
    }
    if (coinsHeld(player) < FURNACE_PRICE) {
        await dialogue(participants, [yohnus => [Mood.neutral, `Sorry Bwana, it seems that you are short of funds.`]]);
        return;
    }
    payCoins(player, FURNACE_PRICE);
    await dialogue(participants, [yohnus => [Mood.neutral, `Thanks Bwana! Enjoy the facilities!`]]);
    await walkThroughDoor(player, SMITHY_DOOR, SMITHY_DOOR_OPEN, true);
};

const yohnus = inPeace(async (player, npc) => {
    await dialogue([player, { npc, key: 'yohnus' }], [player => [Mood.neutral, `Hello.`]]);
    await offerFurnace(player, npc);
});

/** Out is free; in is Yohnus's to allow, if he is by. */
const smithyDoor: objectInteractionActionHandler = async ({ player, object }) => {
    if (!onDoorAxis(player, object)) {
        await walkThroughDoor(player, object, SMITHY_DOOR_OPEN, false);
        return;
    }
    const keeper = activeWorld
        .findNearbyNpcs(player.position, MINDS_DOOR * 2 + 1, player.instance.instanceId)
        .find(({ key }) => key === YOHNUS);
    if (!keeper) {
        return;
    }
    if (shiloIsOverrun(player)) {
        await dialogue([player, { npc: keeper, key: 'villager' }], FLEEING);
        return;
    }
    await offerFurnace(player, keeper);
};

// The tickets

const SHIP_TICKET = 'rs:ship_ticket';
const SHIP_TICKET_PRICE = 25;

const seravel = inPeace(async (player, npc) => {
    const participants = [player, { npc, key: 'seravel' }];
    let buys = false;
    await dialogue(participants, [
        player => [Mood.neutral, `Hello`],
        seravel => [Mood.neutral, `Hello Bwana. Are you interested in buying a ticket for the 'Lady of the Waves'?`],
        seravel => [
            Mood.neutral,
            `It's a ship that can take you to either Port Sarim or Khazard Port. The ship lies west of Shilo Village and south of Cairn Island. The tickets cost 25 Gold Pieces. Would you like to purchase a ticket Bwana?`,
        ],
        options => [
            `Yes, that sounds great!`,
            [player => [Mood.neutral, `Yes, that sounds great!`], execute(() => (buys = true))],
            `No thanks.`,
            [player => [Mood.neutral, `No thanks.`], seravel => [Mood.neutral, `Fair enough Bwana, let me know if you change your mind.`]],
        ],
    ]);
    if (!buys) {
        return;
    }
    if (coinsHeld(player) < SHIP_TICKET_PRICE) {
        await dialogue(participants, [
            seravel => [Mood.neutral, `Sorry Bwana, you don't have enough money. Come back when you have 25 coins.`],
        ]);
        return;
    }
    payCoins(player, SHIP_TICKET_PRICE);
    giveOrDrop(player, { itemId: gameId(SHIP_TICKET), amount: 1 });
    await dialogue(participants, [seravel => [Mood.neutral, `Great, nice doing business with you.`]]);
});

// The antiques: relics of the quest, bought once each, whatever number of them the player has

interface Antique {
    price: number;
    quote: string;
    thanks: string;
    sold: string;
}

const ANTIQUES: Record<string, Antique> = {
    'rs:bone_key': {
        price: 100,
        quote: `I'll give you 100 Gold for the Bone Key.`,
        thanks: `That's a great bone key. here's 100 Gold for it.`,
        sold: `You sell the bone key for 100 gold.`,
    },
    'rs:stone_plaque': {
        price: 100,
        quote: `I'll give you 100 Gold for the Stone Plaque.`,
        thanks: `That's a great stone-plaque. here's 100 Gold for it.`,
        sold: `You sell the stone-plaque for 100 gold.`,
    },
    'rs:tattered_scroll': {
        price: 100,
        quote: `I'll give you 100 Gold for the tattered scroll.`,
        thanks: `That's a great tattered scroll. here's 100 Gold for it.`,
        sold: `You sell the tattered scroll for 100 gold.`,
    },
    'rs:crumpled_scroll': {
        price: 100,
        quote: `I'll give you 100 Gold for the crumpled scroll.`,
        thanks: `That's a great crumpled scroll. here's 100 Gold for it.`,
        sold: `You sell the crumpled scroll for 100 gold.`,
    },
    'rs:bervirius_notes': {
        price: 100,
        quote: `I'll give you 100 Gold for the crumpled scroll.`,
        thanks: `That's a great copy of Bervirius notes. here's 100 Gold for it.`,
        sold: `You sell the Bervirius notes for 100 gold.`,
    },
    'rs:locating_crystal': {
        price: 500,
        quote: `I'll give you 500 Gold for your locating crystal.`,
        thanks: `That's a great Locating Crystal. Here's 500 Gold for it.`,
        sold: `You sell the locating crystal for 500 gold.`,
    },
    'rs:beads_of_the_dead': {
        price: 1000,
        quote: `I'll give you 1000 Gold for your 'Beads of the Dead'.`,
        thanks: `Impressive necklace there, here's 1000 Gold for it.`,
        sold: `You sell the 'Beads of the Dead' for 1000 gold.`,
    },
};

const yanni = inPeace(async (player, npc) => {
    const quotes = Object.entries(ANTIQUES)
        .filter(([item]) => player.inventory.has(gameId(item)))
        .map(([, { quote }]) => quote);
    const verdict = [
        `Sorry Bwana, you have nothing I am interested in.`,
        `And that's the only item I am interested in.\nIf you want to sell me that item, simply show it to me.`,
        `Those are the items I am interested in Bwana. If you want to sell me those items, simply show them to me.`,
    ][Math.min(quotes.length, 2)];
    await dialogue(
        [player, { npc, key: 'yanni' }],
        [
            player => [Mood.neutral, `Hello there!`],
            yanni => [
                Mood.neutral,
                `Greetings Bwana!\nMy name is Yanni and I buy and sell antiques\nand other interesting items.\nIf you have any interesting items that you might`,
            ],
            yanni => [Mood.neutral, `want to sell me, please let me see them and I'll\noffer you a fair price.`],
            yanni => [Mood.neutral, `Would you like me to have a look at your items\nand give you a quote?`],
            options => [
                `Yes please!`,
                [
                    player => [Mood.neutral, `Yes please!`],
                    text => `Yanni looks through your items...`,
                    ...[...quotes, verdict].map(line => yanni => [Mood.neutral, line]),
                ],
                `Maybe some other time?`,
                [player => [Mood.neutral, `Maybe some other time?`], yanni => [Mood.neutral, `Sure thing.\nHave a nice day Bwana.`]],
            ],
        ],
    );
});

const showYanni: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const participants = [player, { npc, key: 'yanni' }];
    const sale = Object.entries(ANTIQUES).find(([key]) => gameId(key) === item.itemId)![1];
    await dialogue(participants, [yanni => [Mood.neutral, sale.thanks]]);
    if (!player.inventory.has(item.itemId)) {
        return;
    }
    for (const container of [player.inventory, player.bank]) {
        for (let slot = container.findIndex(item.itemId); slot !== -1; slot = container.findIndex(item.itemId)) {
            container.remove(slot);
        }
    }
    player.sendMessage(sale.sold);
    giveOrDrop(player, { itemId: gameId('rs:coins'), amount: sale.price });
};

export default {
    pluginId: 'rs:shilo_village_people',
    hooks: [
        { type: 'npc_interaction', npcs: KALEB, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: kaleb },
        { type: 'object_interaction', objectIds: 'rs:object/2268', options: 'climb-up', walkTo: true, handler: upToDormitory },
        { type: 'object_interaction', objectIds: 'rs:object/2269', options: 'climb-down', walkTo: true, handler: downFromDormitory },
        { type: 'npc_interaction', npcs: YOHNUS, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: yohnus },
        { type: 'object_interaction', objectIds: 'rs:object/2266', options: 'open', walkTo: true, handler: smithyDoor },
        { type: 'npc_interaction', npcs: SERAVEL, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: seravel },
        { type: 'npc_interaction', npcs: YANNI, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: yanni },
        { type: 'item_on_npc', npcs: YANNI, itemIds: Object.keys(ANTIQUES), walkTo: true, handler: showYanni },
    ],
};
