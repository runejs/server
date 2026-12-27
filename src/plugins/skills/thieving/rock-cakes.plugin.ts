import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { standsFor } from '@engine/world/script-length';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import { mesbox, thievingLevel } from './thieving';

/**
 * The counter of rock cakes in Gu'Tanoth's market, robbed in words of its own: Lost City 377's ogre_trader.rs2. The level is the OSRS wiki's
 * too, and the experience its Rock cake's (its counter's page has 6.4).
 */
const COUNTER = 'rs:object/2793';
const BARE_COUNTER = 2792;
const LEVEL = 15;
const EXPERIENCE = 6.5;
const BARE_FOR = standsFor(12);
/** The trader whose food it is, and from how far he sees a thief. */
const TRADER = 'rs:ogre_trader:875';
const SEES_FOR = 3;

const stealRockCake = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (thievingLevel(player) < LEVEL) {
        mesbox(player, `You need a Thieving level of ${LEVEL} to steal from this stall.`);
        return;
    }
    const trader = activeWorld.npcList.find(
        npc =>
            npc?.exists &&
            npc.key === TRADER &&
            npc.position.withinInteractionDistance(player.position, SEES_FOR) &&
            hasLineOfSight(npc.position, player.position, npc.size, 1, player.instance),
    );
    if (trader) {
        const heard = await dialogue([player, { npc: trader, key: 'npc' }], [npc => [Mood.angry, `Grr! Get your hands off those cakes!`]]);
        if (heard && trader.exists) {
            turnOn(trader, player);
        }
        return;
    }
    if (player.inventory.isFull()) {
        player.sendMessage(`You don't have enough inventory space to take a rockcake.`);
        return;
    }
    player.sendMessage('You cautiously grab a cake from the stall.');
    player.giveItem(gameId('rs:rock_cake'));
    player.skills.addExp('thieving', EXPERIENCE);
    void player.instance.replaceGameObject(BARE_COUNTER, object, BARE_FOR);
};

export default {
    pluginId: 'rs:rock_cakes',
    hooks: [{ type: 'object_interaction', objectIds: COUNTER, options: 'steal-from', walkTo: true, handler: stealRockCake }],
} as ContentPlugin;
