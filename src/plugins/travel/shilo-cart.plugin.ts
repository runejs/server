import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from './fare';
import { shiloIsOverrun } from './shilo-village';

/**
 * The travelling carts between Brimhaven and Shilo Village, Hajedy's there and Vigroy's back, as Lost City 377's hajedy.rs2
 * and vigroy.rs2 run them (the offer from a picture of early 2005): a ride for 5% of the player's coins, 10 to 200. While
 * Shilo Village is overrun, Hajedy tells of the troubles that stopped the trips and Vigroy (the OSRS wiki's
 * Transcript:Vigroy, rev 14658919) wants only to get out. Hajedy's clue-scroll answer belongs to treasure trails.
 */
interface Cart {
    object: string;
    driver: string;
    name: string;
    /** Where it goes, and where it sets the player down there. */
    to: string;
    lands: Position;
    overrun: DialogueTree;
}

const CARTS: Cart[] = [
    {
        object: 'rs:object/2230',
        driver: 'rs:hajedy',
        name: 'Hajedy',
        to: 'Shilo Village',
        lands: new Position(2834, 2951, 0),
        overrun: [
            driver => [
                Mood.sad,
                `We used to run cart trips down to Shilo Village in south Karamja. Since the troubles we had we've had to stop them though, too many people got killed.`,
            ],
        ],
    },
    {
        object: 'rs:object/2265',
        driver: 'rs:vigroy',
        name: 'Vigroy',
        to: 'Brimhaven',
        lands: new Position(2776, 3214, 0),
        overrun: [driver => [Mood.neutral, `Sorry, I'm busy. I've got to get out of here! This place is swarming with zombies.`]],
    },
];

/** How far the driver comes over from when the player boards. */
const CALLING_RANGE = 7;

/** ~calc_shilocart_cost: 5% of the coins carried, no less than 10 and no more than 200. */
const fare = (player: Player): number => Math.min(200, Math.max(10, Math.floor((coinsHeld(player) * 5) / 100)));

/** The offer, and the ride; or the troubles. */
const offerRide = async (player: Player, npc: Npc, { name, to, lands, overrun }: Cart): Promise<void> => {
    const participants = [player, { npc, key: 'driver' }];
    if (shiloIsOverrun(player)) {
        await dialogue(participants, overrun);
        return;
    }
    const amount = fare(player);
    let riding = false;
    await dialogue(participants, [
        driver => [
            Mood.neutral,
            `I am offering a cart ride to ${to}\nif you're interested!\nIt will cost ${amount} gold coins. Is that Ok?`,
        ],
        options => [
            `Yes please, I'd like to go to ${to}.`,
            [player => [Mood.neutral, `Yes please, I'd like to go to ${to}.`], execute(() => (riding = true))],
            `No thanks.`,
            [player => [Mood.neutral, `No thanks.`], driver => [Mood.neutral, `Ok Bwana, let me know if you change your mind.`]],
        ],
    ]);
    if (!riding) {
        return;
    }
    if (coinsHeld(player) < amount) {
        await dialogue(participants, [
            driver => [
                Mood.neutral,
                `Sorry, but it looks as if you don't have enough money. Come and see me when you have enough for the ride.`,
            ],
        ]);
        return;
    }
    await dialogue(participants, [
        driver => [Mood.neutral, `Great! Just hop into the cart then and we'll go!`],
        text => `You hop into the cart and the driver urges the horses on.\nYou take a taxing journey through the jungle to ${to}.`,
    ]);
    if (coinsHeld(player) < amount) {
        return;
    }
    payCoins(player, amount);
    // On film for Hajedy: video TwihE8LB6FE, 2 July 2006, at 0:47
    await dialogue([player], [text => `You hand ${name} ${amount} gold coins.`]);
    player.teleport(lands);
    await dialogue([player], [text => `You feel tired from the journey, but at least\nyou didn't have to walk all that distance.`]);
};

const talkTo =
    (cart: Cart) =>
    async ({ player, npc }: NpcInteractionAction): Promise<void> => {
        if (!shiloIsOverrun(player)) {
            await dialogue(
                [player, { npc: npc as Npc, key: 'driver' }],
                [player => [Mood.neutral, `Hello!`], driver => [Mood.neutral, `Hello Bwana!`]],
            );
        }
        await offerRide(player, npc as Npc, cart);
    };

/** The carts: Look-at describes one; Board brings its driver over, if he is near. */
const lookAt = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await dialogue([player], [text => `A sturdy travelling cart built for long trips through jungle areas.`]);
};

const board =
    (cart: Cart) =>
    async ({ player, position }: ObjectInteractionAction): Promise<void> => {
        await dialogue([player], [text => `This looks like a sturdy travelling cart.\nA nearby man walks over to you.`]);
        const driver = activeWorld
            .findNearbyNpcs(position, CALLING_RANGE * 2 + 1, player.instance.instanceId)
            .find(({ key }) => key === cart.driver);
        if (driver) {
            await offerRide(player, driver, cart);
        }
    };

export default {
    pluginId: 'rs:shilo_cart',
    hooks: CARTS.flatMap(cart => [
        {
            type: 'npc_interaction',
            npcs: cart.driver,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkTo(cart),
        },
        { type: 'object_interaction', objectIds: cart.object, options: 'look-at', walkTo: true, handler: lookAt },
        { type: 'object_interaction', objectIds: cart.object, options: 'board', walkTo: true, handler: board(cart) },
    ]),
};
