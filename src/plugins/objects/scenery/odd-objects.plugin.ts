import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';

/** Objects one of a kind, each with an option of its own and nothing else in the game like it. */
const SPADE = gameId('rs:spade');
const RAKE = gameId('rs:rake');

/** The Duel Arena's crate of rotten tomatoes is Fadli's shop (377's misc_locs.rs2); those by the pillories are pelters-crate.plugin.ts's. */
const buyTomatoes =
    (shop: string): objectInteractionActionHandler =>
    ({ player }) =>
        findShop(shop)?.open(player);

/**
 * The tools in the shed in Lumbridge Swamp (27 February 2002), in the words of the RuneScape wiki's Transcript:Tools
 * (Zanaris shed): a choice for a player with neither, the other tool for one with either.
 */
const borrow = (player: Player, items: number[], what: string): void => {
    for (const itemId of items) {
        giveOrDrop(player, { itemId, amount: 1 });
    }
    player.sendMessage(`You 'borrow' ${what}.`);
};

const takeTools: objectInteractionActionHandler = async ({ player }) => {
    const [rake, spade] = [RAKE, SPADE].map(itemId => player.inventory.has(itemId));
    if (rake && spade) {
        player.sendMessage("You've already got a spade and a rake.");
    } else if (rake) {
        borrow(player, [SPADE], 'a spade');
    } else if (spade) {
        borrow(player, [RAKE], 'a rake');
    } else {
        await dialogue(
            [player],
            [
                options =>
                    titled('Which would you like to take?', [
                        'Rake.',
                        [execute(() => borrow(player, [RAKE], 'a rake'))],
                        'Spade.',
                        [execute(() => borrow(player, [SPADE], 'a spade'))],
                        'Both.',
                        [execute(() => borrow(player, [RAKE, SPADE], 'a rake and a spade'))],
                    ]),
            ],
        );
    }
};

/**
 * The spade in Rimmington's mine (26 September 2005): a spade for a player without one, back about 30 seconds later (the
 * OSRS wiki's Spade (scenery)).
 *
 * UNVERIFIED (OO-2): that it is out of sight meanwhile, that taking it has no animation, sound or line of its own, and
 * what a player who has a spade is told, for whom the wiki only says there is none. A recording of the spade taken twice
 * would settle all of it.
 */
const SPADE_RESPAWN_TICKS = 50;

const takeSpade: objectInteractionActionHandler = ({ player, object }) => {
    if (player.inventory.has(SPADE)) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    void player.instance.hideGameObjectTemporarily(object, SPADE_RESPAWN_TICKS);
    giveOrDrop(player, { itemId: SPADE, amount: 1 });
};

/** Sir Percival's sacks in Goblin Village, to a player not on the Holy Grail (OSRS capture 3243; 377's quest_grail.rs2). */
const prodSacks: objectInteractionActionHandler = ({ player }) =>
    void dialogue([player], [text => 'You hear a muffled groan. The sack wriggles slightly.']);
const openSacks: objectInteractionActionHandler = ({ player }) => player.sendMessage('I have no reason to do that.');

/** Two of Cabin Fever's crates stand in the Black Knights' Fortress, where they hold nothing (the OSRS wiki's Crate (Cabin Fever)). */
const FORTRESS_CRATES = [
    { x: 3019, y: 3515, level: 2 },
    { x: 3020, y: 3515, level: 2 },
];

/**
 * What is said of things one can only look at: the crates by the farm east of Lumbridge's river, recorded (OSRS 3179 t13286 and t13359), and
 * the piles of sand in Shilo Village and by the Crafting Guild (Lost City 377's shilo_sandpit.rs2).
 */
const LOOKED_AT: { object: `rs:object/${number}`; option: string; line: string }[] = [
    { object: 'rs:object/15704', option: 'search', line: 'The crate is empty.' },
    { object: 'rs:object/15701', option: 'search', line: 'The crate is full of machine parts.' },
    { object: 'rs:object/2977', option: 'look', line: 'This looks like a large pile of sand.' },
    { object: 'rs:object/2978', option: 'look', line: 'This looks like a medium pile of sand.' },
];

const plugin: ContentPlugin = {
    pluginId: 'rs:odd_objects',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: 'rs:object/3195',
            options: 'buy',
            walkTo: true,
            scriptArriveDelay: true,
            handler: buyTomatoes('rs:duel_rotten_fruit'),
        },
        { type: 'object_interaction', objectIds: 'rs:object/10375', options: 'take', walkTo: true, handler: takeTools },
        { type: 'object_interaction', objectIds: 'rs:object/9662', options: 'take', walkTo: true, handler: takeSpade },
        { type: 'object_interaction', objectIds: 'rs:object/23', options: 'prod', walkTo: true, handler: prodSacks },
        { type: 'object_interaction', objectIds: 'rs:object/23', options: 'open', walkTo: true, handler: openSacks },
        {
            type: 'object_interaction',
            objectIds: 'rs:object/11228',
            options: 'loot',
            at: FORTRESS_CRATES,
            walkTo: true,
            handler: ({ player }) => player.sendMessage('Nothing interesting happens.'),
        },
        ...LOOKED_AT.map(({ object, option, line }) => ({
            type: 'object_interaction' as const,
            objectIds: object,
            options: option,
            walkTo: true,
            handler: ({ player }: { player: Player }) => player.sendMessage(line),
        })),
    ],
};

export default plugin;
