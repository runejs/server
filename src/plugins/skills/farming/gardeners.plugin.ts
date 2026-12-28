import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { ALL_TREES } from '@plugins/skills/woodcutting/woodcutting.constants';
import { takeItems } from '@plugins/travel/fare';
import * as data from '../../../../data/config/farming.json';
import { farmOf, rolls, shows } from './acts';
import { ROTS, isForSupercompost } from './bins';
import { type Crop, type Kind, charges, clear, cropOn, isGrown, patchOf, places } from './farm';

/**
 * The gardeners by the patches, who look after what grows there for a charge, chop down a grown tree for 200 coins, sell a few tools and give
 * advice (Jagex's manual, 1881, 2 November 2006, which has every charge).
 *
 * Their words are the OSRS wiki's transcripts of Kragen (rev 15033305), Fayeth (15255750) and Taria (14784511), the RuneScape wiki's where OSRS
 * has none or has a newer thing in them: which allotment, the four farming areas, where fruit trees grow, the spirit trees' gnomes.
 *
 * His calm face as he takes his charge is recorded in OSRS, four times.
 *
 * UNVERIFIED (MR-85): that they are the words of 2006; how the charges are said that no transcript has; the moods; that a charge is taken as things
 * and not as bank notes; and that a tree is chopped down for one whose health has been checked. A film of a gardener paid would settle most.
 */
const patchesOf = new Map(Object.entries(data.gardeners));
const GARDENERS = [...patchesOf.keys()];

/** What an allotment is called to its gardener, the first and the second: by where they lie. */
const ALLOTMENTS: Record<string, [string, string]> = {
    'rs:elstan': ['north-western', 'south-eastern'],
    'rs:dantaera': ['northern', 'southern'],
    'rs:kragen': ['northern', 'southern'],
    'rs:lyra': ['north-western', 'south-eastern'],
};
/** What grows from a sapling; the rest is sown. */
const FROM_SAPLINGS: Kind[] = ['tree', 'fruit tree', 'spirit tree'];
const CHOPPED: Kind[] = ['tree', 'fruit tree'];
const CHOPPING = 200;
const COINS = 'rs:coins';

const titleOf = (player: Player): string => (player.appearance.gender === 0 ? 'sir' : 'madam');
const crafter = (player: Player): string => (player.appearance.gender === 0 ? 'craftsman' : 'craftswoman');

const advice = (player: Player): string[] => [
    `The only way to cure a bush or tree of disease is to prune away the diseased leaves with a pair of secateurs. For all other crops I would just apply some plant-cure.`,
    `Tree seeds must be grown in a plantpot of soil into a sapling, and then transferred to a tree patch to continue growing to adulthood.`,
    `You can put up to ten potatoes, cabbages or onions in vegetable sacks, although you can't have a mix in the same sack.`,
    `You can buy all the farming tools from farming shops, which can be found close to the allotments.`,
    `Bittercap mushrooms can only be grown in a special patch in Morytania, near the Mort Myre swamp. There the ground is especially dank and suited to growing poisonous fungii.`,
    `Supercompost is far better than normal compost, but more expensive to make. You need to rot the right type of item; show me an item, and I'll tell you if it's super-compostable or not.`,
    `There is a special patch for growing nightshade - I believe that it is somewhere near Draynor Manor, where the ground is a tad 'unblessed'.`,
    `Applying compost to a patch will not only reduce the chance that your crops will get diseased, but you will also grow more crops to harvest.`,
    `If you want to grow fruit trees you could try a few places: Catherby and Brimhaven have a couple of fruit tree patches, and I hear that the gnomes are big on that sort of thing.`,
    `You can fill plantpots with soil from any empty patch, if you have a gardening trowel.`,
    `Hops are good for brewing ales. I believe there's a brewery up in Keldagrim somewhere, and I've heard rumours that a place called Phasmatys used to be good for that type of thing. 'Fore they all died, of course.`,
    `Vegetables, hops and flowers need constant watering - if you ignore my advice, you will sooner or later find yourself in possession of a dead farming patch.`,
    `You can put up to five tomatoes, strawberries, apples, bananas or oranges into a fruit basket, although you can't have a mix in the same basket.`,
    `Don't just throw away your weeds after you've raked a patch - put them in a compost bin and make some compost.`,
    `There are four main Farming areas - Elstan looks after an area south of Falador, Dantaera has one to the north of Catherby, Kragen has one near Ardougne, and Lyra looks after a place in north Morytania.`,
    `If you want to make your own sacks and baskets you'll need to use the loom that's near the Farming shop in Falador. If you're a good enough ${crafter(player)}, that is.`,
    `You don't have to buy all your plantpots you know, you can make them yourself on a pottery wheel. If you're a good enough ${crafter(player)}, that is.`,
];

interface Ware {
    asked: string;
    item: string;
    price: number;
    offer: string;
}
const spare = (what: string, price: number): string =>
    `${what}, eh? I might have one spare... tell you what, I'll sell it to you for ${price} coins if you like.`;
const ware = (asked: string, item: string, price: number, offer = spare(asked, price)): Ware => ({
    asked: `${asked}.`,
    item,
    price,
    offer,
});
const WARES: [Ware[], Ware[]] = [
    [
        ware(
            'Some plant cure',
            'rs:plant_cure',
            25,
            `Plant cure, eh? I might have some put aside for myself. Tell you what, I'll sell you some plant cure for 25 coins if you like.`,
        ),
        ware('A bucket of compost', 'rs:compost', 35),
        ware('A rake', 'rs:rake', 15),
        ware('A plant pot', 'rs:plant_pot', 40, `Eh, I suppose I can spare you a plant pot, but I'll want 40 coins for it.`),
    ],
    [
        ware('A watering can', 'rs:watering_can', 25),
        ware('A gardening trowel', 'rs:gardening_trowel', 15),
        ware('A seed dibber', 'rs:seed_dibber', 15),
    ],
];

/** A page of the talk: what is said, and where it may lead. Each is made anew, for what a player has and grows may have changed. */
type Page = (goTo: (page: Page) => DialogueTree[number]) => DialogueTree;

const talkOf = (player: Player, npc: Npc): Page => {
    const farm = farmOf(player);
    const patches = patchesOf.get(npc.key)!;
    const { kind } = places.get(patches[0])!;
    const grown = (): Crop | undefined => {
        const patch = patchOf(farm, patches[0]);
        return isGrown(patch) && patch.checked ? cropOn(patch) : undefined;
    };

    const notForFree: DialogueTree[number] = gardener => [Mood.angry, `Well, I'm not wasting my time for free.`];

    const pays = (object: string, items: Record<string, number>): void => {
        const patch = patchOf(farm, object);
        const owed = Object.entries(items);
        // It may have fallen ill, or been dug up, while they talked
        if (
            patch.crop &&
            !patch.health &&
            !isGrown(patch) &&
            owed.every(([key, amount]) => player.inventory.amount(gameId(key)) >= amount)
        ) {
            owed.forEach(([key, amount]) => takeItems(player, gameId(key), amount));
            patch.paid = true;
        }
    };

    const asksCharge = (object: string): DialogueTree => {
        const { items, called } = charges.get(patchOf(farm, object).crop!)!;
        const has = Object.entries(items).map(([key, amount]) => Math.min(1, player.inventory.amount(gameId(key)) / amount));
        const price: DialogueTree =
            kind === 'spirit tree'
                ? [gardener => [Mood.happy, `Alright, but it's not going to be cheap! I want ${called}.`]]
                : [gardener => [Mood.neutral, `If you like, but I want ${called} for that.`]];
        if (has.some(part => part < 1)) {
            const some = has.some(part => part > 0) ? 'enough' : 'any';
            return [...price, player => [Mood.sad, `I'm afraid I don't have ${some} of those at the moment.`], notForFree];
        }
        return [
            ...price,
            options => [
                `Okay, it's a deal.`,
                [
                    player => [Mood.happy, `Okay, it's a deal.`],
                    execute(() => pays(object, items)),
                    gardener => [
                        Mood.neutral,
                        `That'll do nicely, ${titleOf(player)}. Leave it with me - I'll make sure that patch grows for you.`,
                    ],
                ],
                `No, that's too much.`,
                [player => [Mood.neutral, `No, that's too much.`], notForFree],
            ],
        ];
    };

    const looksAfter =
        (object: string): Page =>
        () => {
            const patch = patchOf(farm, object);
            if (!patch.crop) {
                return [
                    FROM_SAPLINGS.includes(kind)
                        ? gardener => [
                              Mood.neutral,
                              `You don't have a sapling planted in that patch. Plant one and I might agree to look after it for you.`,
                          ]
                        : gardener => [
                              Mood.neutral,
                              `You don't have any seeds planted in that patch. Plant some and I might agree to look after it for you.`,
                          ],
                ];
            }
            if (patch.health === 'dead') {
                return [gardener => [Mood.sad, `That patch is dead - it's too late for me to do anything about it now.`]];
            }
            if (patch.health === 'ill') {
                return [gardener => [Mood.sad, `That patch is diseased - you should cure it before asking me to be responsible for it!`]];
            }
            if (isGrown(patch)) {
                return [gardener => [Mood.confused, `That patch is already fully grown! I don't know what you want me to do with it!`]];
            }
            if (patch.paid) {
                return [
                    gardener => [Mood.confused, `I don't know what you're talking about - I'm already looking after that patch for you.`],
                    player => [Mood.neutral, `Oh sorry, I forgot.`],
                ];
            }
            return asksCharge(object);
        };

    const whichPatch: Page = goTo => {
        const [first, second] = ALLOTMENTS[npc.key];
        return [
            gardener => [Mood.happy, `I might - which one were you thinking of?`],
            options => [
                `The ${first} allotment.`,
                [goTo(looksAfter(patches[0]))],
                `The ${second} allotment.`,
                [goTo(looksAfter(patches[1]))],
            ],
        ];
    };

    const chops = (): void => {
        if (grown() && takeItems(player, gameId(COINS), CHOPPING) === CHOPPING) {
            clear(farm, patches[0], Date.now());
            shows(player, patches[0]);
            player.sendMessage('The gardener obligingly removes your tree.');
        }
    };

    const chopping: Page = goTo => {
        const { logs } = grown()!;
        const needs = ALL_TREES.find(tree => tree.logs === logs)?.level ?? 1;
        const hardWork: Page = () => [
            gardener => [Mood.neutral, `Well, it's a lot of hard work - if you pay me ${CHOPPING} Coins I'll chop it down for you.`],
            ...(player.inventory.amount(gameId(COINS)) < CHOPPING
                ? [player => [Mood.sad, `I don't have ${CHOPPING} Coins I'm afraid.`]]
                : [
                      options => [
                          `Here's ${CHOPPING} Coins - chop my tree down please.`,
                          [player => [Mood.happy, `Here's ${CHOPPING} Coins - chop my tree down please.`], execute(chops)],
                          `I don't want to pay that much, sorry.`,
                          [player => [Mood.sad, `I don't want to pay that much, sorry.`]],
                      ],
                  ]),
        ];
        if (player.skills.getLevel('woodcutting') < needs) {
            return hardWork(goTo);
        }
        return [
            gardener => [Mood.confused, `Why? You look like you could chop it down yourself!`],
            options => [
                `Yes, you're right - I'll do it myself.`,
                [player => [Mood.happy, `Yes, you're right - I'll do it myself.`]],
                `I can't be bothered - I'd rather pay you to do it.`,
                [player => [Mood.neutral, `I can't be bothered - I'd rather pay you to do it.`], goTo(hardWork)],
            ],
        ];
    };

    const sells = ({ item, price }: Ware): void => {
        if (player.inventory.amount(gameId(COINS)) >= price && takeItems(player, gameId(COINS), price) === price) {
            giveOrDrop(player, { itemId: gameId(item), amount: 1 });
        }
    };

    const offers =
        (wanted: Ware): Page =>
        () => {
            const coins = player.inventory.amount(gameId(COINS));
            const refusal =
                coins < wanted.price
                    ? `I don't have enough money for that, I'm afraid.`
                    : // Its price may leave room for it
                      !player.inventory.hasSpace() && coins > wanted.price
                      ? `Actually, I don't think I'd be able to carry it.`
                      : undefined;
            return [
                player => [Mood.neutral, wanted.asked],
                gardener => [Mood.neutral, wanted.offer],
                refusal
                    ? player => [Mood.sad, refusal]
                    : options => [
                          `Yes, that sounds like a fair price.`,
                          [
                              player => [Mood.happy, `Yes, that sounds like a fair price.`],
                              execute(() => sells(wanted)),
                              item => [wanted.item, `${npc.name} hands over your purchase.`],
                          ],
                          `No thanks, I can get that much cheaper elsewhere.`,
                          [player => [Mood.neutral, `No thanks, I can get that much cheaper elsewhere.`]],
                      ],
            ];
        };
    const choices = (wares: Ware[], goTo: Parameters<Page>[0]): (string | DialogueTree)[] =>
        wares.flatMap(wanted => [wanted.asked, [goTo(offers(wanted))]]);
    const wares: Page = goTo => [options => [...choices(WARES[0], goTo), '(See more items)', [goTo(moreWares)]]];
    const moreWares: Page = goTo => [
        options => [
            ...choices(WARES[1], goTo),
            '(See previous items)',
            [goTo(wares)],
            'Forget it.',
            [player => [Mood.neutral, `Forget it, you don't have anything I need.`]],
        ],
    ];

    const menu: Page = goTo => {
        const lines = advice(player);
        const asksForChopping = CHOPPED.includes(kind) && grown() !== undefined;
        const first = asksForChopping ? `Would you chop my tree down for me?` : `Would you look after my crops for me?`;
        const leadsTo = asksForChopping ? chopping : patches.length > 1 ? whichPatch : looksAfter(patches[0]);
        return [
            options => [
                first,
                [player => [Mood.quiz, first], goTo(leadsTo)],
                `Can you give me any farming advice?`,
                [
                    player => [Mood.quiz, `Can you give me any farming advice?`],
                    gardener => [Mood.happy, lines[Math.floor(rolls() * lines.length)]],
                    goTo(menu),
                ],
                `Can you sell me something?`,
                [
                    player => [Mood.quiz, `Can you sell me something?`],
                    gardener => [Mood.neutral, `That depends on whether I have it to sell. What is it that you're looking for?`],
                    goTo(wares),
                ],
                `I'll come back another time.`,
                [player => [Mood.neutral, `I'll come back another time.`]],
            ],
        ];
    };
    return menu;
};

const talksTo: npcInteractionActionHandler = async ({ player, npc }) => {
    let next: Page | undefined = talkOf(player, npc);
    while (next) {
        const page: Page = next;
        next = undefined;
        await dialogue(
            [player, { npc, key: 'gardener' }],
            page(to =>
                execute(() => {
                    next = to;
                }),
            ),
        );
    }
};

/** "Show me an item, and I'll tell you if it's super-compostable or not." */
const isShown: itemOnNpcActionHandler = ({ player, npc, item }) => {
    const what = isForSupercompost(findItem(item.itemId)!.key) ? 'supercompost' : 'compost';
    const made = what === 'compost' ? 'normal compost' : what;
    void dialogue(
        [player, { npc, key: 'gardener' }],
        [
            gardener => [
                Mood.happy,
                `That looks like something that you can make ${made} out of. Fill up the compost bin with stuff like that, and you'll eventually have a bin full of ${what}.`,
            ],
        ],
    );
};

export default {
    pluginId: 'rs:gardeners',
    hooks: [
        { type: 'npc_interaction', npcs: GARDENERS, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talksTo },
        { type: 'item_on_npc', npcs: GARDENERS, itemIds: ROTS, walkTo: true, handler: isShown },
    ],
} satisfies ContentPlugin;
