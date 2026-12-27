import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import { hasLineOfWalk } from '@engine/world/map/line-of-sight';
import { standsFor } from '@engine/world/script-length';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import { mesbox, thievingLevel } from '@plugins/skills/thieving/thieving';

/**
 * The food counter in Gu'Tanoth's market, and its rock cakes: a cake a theft, unless the trader can walk straight to the thief from
 * within three tiles, when he goes for them instead. Lost City 377's ogre_trader.rs2, whose level, experience and time the OSRS wiki's
 * Counter (Gu'Tanoth) has too. No stall's movement or sound: it has none.
 */
const COUNTER = 'rs:object/2793';
const EMPTY_COUNTER = 2792;
const STANDS_EMPTY = standsFor(12);
const TRADER = 'rs:ogre_trader:875';
const TRADER_REACH = 3;
const CAKE = 'rs:rock_cake';
const LEVEL = 15;
const EXPERIENCE = 6.5;

const stealCake = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (thievingLevel(player) < LEVEL) {
        mesbox(player, `You need a Thieving level of ${LEVEL} to steal from this stall.`);
        return;
    }
    const trader = activeWorld
        .findNpcsByKey(TRADER, player.instance.instanceId)
        .find(
            npc =>
                npc.exists &&
                npc.position.withinInteractionDistance(player.position, TRADER_REACH) &&
                hasLineOfWalk(player.position, npc.position, player.instance),
        );
    if (trader) {
        const heard = await dialogue(
            [player, { npc: trader, key: 'ogre' }],
            [ogre => [Mood.angry, `Grr! Get your hands off those cakes!`]],
        );
        if (heard && trader.exists) {
            turnOn(trader, player);
        }
        return;
    }
    const cake = { itemId: gameId(CAKE), amount: 1 };
    if (!player.inventory.canFit(cake)) {
        player.sendMessage("You don't have enough inventory space to take a rockcake.");
        return;
    }
    player.sendMessage('You cautiously grab a cake from the stall.');
    player.inventory.add(cake);
    void player.instance.replaceGameObject(EMPTY_COUNTER, object, STANDS_EMPTY);
    player.skills.addExp('thieving', EXPERIENCE);
};

export default {
    pluginId: 'rs:gutanoth_rock_cakes',
    hooks: [{ type: 'object_interaction', objectIds: COUNTER, options: 'steal-from', walkTo: true, handler: stealCake }],
} satisfies ContentPlugin;
