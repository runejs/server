import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { coinsHeld, payCoins } from './fare';

/**
 * Hajedy's travelling cart from Brimhaven to Shilo Village, as Lost City 377's hajedy.rs2 runs it: until Shilo
 * Village is completed he tells of the troubles that stopped the trips; after it, a ride for 5% of the player's coins
 * (10 to 200). Shilo Village is not built yet, so for now he always tells of the troubles. His clue-scroll answer
 * belongs to treasure trails.
 */

const HAJEDY = 'rs:hajedy';
const SHILO_VILLAGE = 'rs:shilo_village';
/** Where the cart sets the player down in Shilo Village (0_44_46_18_7). */
const SHILO = new Position(2834, 2951, 0);

const TROUBLES =
    "We used to run cart trips down to Shilo Village in south Karamja. Since the troubles we had we've had to stop them though, too many people got killed.";

/** ~calc_shilocart_cost: 5% of the coins carried, no less than 10 and no more than 200. */
const fare = (player: Player): number => Math.min(200, Math.max(10, Math.floor((coinsHeld(player) * 5) / 100)));

const villageSafe = (player: Player): boolean => questStageReached(questProgressOf(player, SHILO_VILLAGE), 'complete');

/** brimhavencartdriver_dialogue: the offer, the ride, or the troubles. */
const offerRide = async (player: Player, npc: Npc): Promise<void> => {
    const hajedy = { npc, key: 'hajedy' };
    if (!villageSafe(player)) {
        await dialogue([player, hajedy], [hajedy => [Emote.SAD, TROUBLES]]);
        return;
    }
    const amount = fare(player);
    let riding = false;
    await dialogue(
        [player, hajedy],
        [
            hajedy => [
                Emote.GENERIC,
                `I am offering a cart ride to Shilo Village\nif you're interested?\nIt will cost ${amount} gold coins. Is that Ok?`,
            ],
            options => [
                "Yes please, I'd like to go to Shilo Village.",
                [player => [Emote.GENERIC, "Yes please, I'd like to go to Shilo Village."], execute(() => (riding = true))],
                'No thanks.',
                [player => [Emote.GENERIC, 'No thanks.'], hajedy => [Emote.GENERIC, 'Ok Bwana, let me know if you change your mind.']],
            ],
        ],
    );
    if (!riding) {
        return;
    }
    if (coinsHeld(player) < amount) {
        await dialogue(
            [player, hajedy],
            [
                hajedy => [
                    Emote.GENERIC,
                    "Sorry, but it looks as if you don't have enough money. Come and see me when you have enough for the ride.",
                ],
            ],
        );
        return;
    }
    await dialogue(
        [player, hajedy],
        [
            hajedy => [Emote.GENERIC, "Great! Just hop into the cart then and we'll go!"],
            text =>
                'You hop into the cart and the driver urges the horses on.\nYou take a taxing journey through the jungle to Shilo Village.',
        ],
    );
    payCoins(player, amount);
    await dialogue([player], [text => `You pay the fare and hand ${amount} gold coins to Hajedy.`]);
    player.teleport(SHILO);
    await dialogue([player], [text => "You feel tired from the journey, but at least\nyou didn't have to walk all that distance."]);
};

const talkToHajedy = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (!villageSafe(player)) {
        await dialogue([player, { npc: npc as Npc, key: 'hajedy' }], [hajedy => [Emote.SAD, TROUBLES]]);
        return;
    }
    await dialogue(
        [player, { npc: npc as Npc, key: 'hajedy' }],
        [player => [Emote.GENERIC, 'Hello!'], hajedy => [Emote.GENERIC, 'Hello Bwana!']],
    );
    await offerRide(player, npc as Npc);
};

/** The cart: Look-at describes it; Board brings Hajedy over, if he is within seven tiles. */
const lookAtCart = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await dialogue([player], [text => 'A sturdy travelling cart built for long trips through jungle areas.']);
};

const boardCart = async ({ player, position }: ObjectInteractionAction): Promise<void> => {
    await dialogue([player], [text => 'This looks like a sturdy travelling cart.\nA nearby man walks over to you.']);
    const hajedy = activeWorld.npcList.find(
        (npc): npc is Npc =>
            !!npc &&
            npc.key === HAJEDY &&
            npc.instanceId === player.instance.instanceId &&
            npc.position.withinInteractionDistance(position, 7),
    );
    if (hajedy) {
        await offerRide(player, hajedy);
    }
};

export default {
    pluginId: 'rs:shilo_cart',
    hooks: [
        { type: 'npc_interaction', npcs: HAJEDY, options: 'talk-to', walkTo: true, handler: talkToHajedy },
        { type: 'object_interaction', objectIds: 'rs:object/2230', options: 'look-at', walkTo: true, handler: lookAtCart },
        { type: 'object_interaction', objectIds: 'rs:object/2230', options: 'board', walkTo: true, handler: boardCart },
    ],
};
