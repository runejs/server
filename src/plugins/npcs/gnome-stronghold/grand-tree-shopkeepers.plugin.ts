import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';

/**
 * What the Grand Tree's shopkeepers say: Lost City 377's hudo.rs2, rometti.rs2 and gnome_waiter.rs2, whose words the OSRS
 * wiki's transcripts have too. Trade is the shops plugin's. Left out: the giant frogs' legs Hudo buys, whose date nothing
 * gives, and the Gnome Restaurant's deliveries, which are not built.
 */

const hudo = (shop: DialogueTree): DialogueTree => [
    player => [Mood.neutral, `Hello there.`],
    keeper => [Mood.neutral, `Hello there traveller. Would you like some groceries? I have a large selection.`],
    options => [
        `No thank you.`,
        [player => [Mood.neutral, `No thank you.`], keeper => [Mood.neutral, `No problem.`]],
        `I'll have a look.`,
        [player => [Mood.neutral, `I'll have a look.`], keeper => [Mood.happy, `Great stuff.`], ...shop],
    ],
];

const rometti = (shop: DialogueTree): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    keeper => [
        Mood.neutral,
        `Hello traveller. Have a look at my latest range of gnome fashion. Rometti is the ultimate label in gnome high society.`,
    ],
    player => [Mood.bored, `Really.`],
    keeper => [Mood.neutral, `Pastels are all the rage this season.`],
    options => [
        `I've no time for fashion.`,
        [player => [Mood.neutral, `I've no time for fashion.`], keeper => [Mood.neutral, `Hmm... I did wonder.`]],
        `OK then, let's have a look.`,
        [player => [Mood.neutral, `OK then, let's have a look.`], ...shop],
    ],
];

/** Dishes of one's own making, which bring a third thing to say (Lost City's gnome_crunchies, gnome_batta and gnome_bowl). */
const DISHES = [
    'rs:worm_crunchies',
    'rs:chocchip_crunchies',
    'rs:spicy_crunchies',
    'rs:toad_crunchies',
    'rs:worm_batta',
    'rs:toad_batta',
    'rs:cheese_plus_tom_batta',
    'rs:fruit_batta',
    'rs:vegetable_batta',
    'rs:chocolate_bomb',
    'rs:tangled_toad_s_legs',
    'rs:worm_hole',
    'rs:veg_ball',
];

const gnomeWaiter = (shop: DialogueTree, asking: Player): DialogueTree => {
    const address = asking.appearance.gender === 0 ? 'sir' : 'madam';
    const selling: DialogueTree = [
        player => [Mood.neutral, `Actually I'd like to sell some dishes.`],
        keeper => [
            Mood.sad,
            `Mr Gianne is the one to talk to if you want to sell any dishes you've made yourself. He is the owner and head chef of this establishment.`,
        ],
        player => [Mood.neutral, `Thank you.`],
    ];
    const cooks = DISHES.some(dish => asking.inventory.has(gameId(dish)));
    return [
        player => [Mood.neutral, `Hello.`],
        keeper => [Mood.sad, `Hello ${address}, can I tempt you with any of the dishes on our new menu?`],
        options => [
            `I'll take a look.`,
            [
                player => [Mood.happy, `I'll take a look.`],
                keeper => [
                    Mood.sad,
                    `I hope you like what you see. Although all these premade dishes are good to eat - they were made by the last human assistant chef. He wasn't up to Chef's exacting standards - and you may find that they will`,
                ],
                keeper => [Mood.sad, `not be accepted by some people as the 'real' thing.`],
                ...shop,
            ],
            `Not really.`,
            [player => [Mood.neutral, `Not really.`], keeper => [Mood.sad, `That's your choice ${address}, enjoy your stay.`]],
            ...(cooks ? [`Actually I'd like to sell some dishes.`, selling] : []),
        ],
    ];
};

const plugin: ContentPlugin = {
    pluginId: 'rs:grand_tree_shopkeepers',
    hooks: [shopkeeperTalk('rs:hudo', hudo), shopkeeperTalk('rs:rometti', rometti), shopkeeperTalk('rs:gnome_waiter', gnomeWaiter)],
};

export default plugin;
