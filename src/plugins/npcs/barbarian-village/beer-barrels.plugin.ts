import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { BARBARIANS } from './barbarians';

/**
 * The beer in the Barbarian Village's longhall and hut is the barbarians' own: hold a glass to a barrel, and every idle one in sight within
 * ten tiles comes for the player, their first blow a tick later. As recorded (OSRS 3211 t2368 to t2371) and in Lost City 377's
 * beer_barrels.rs2.
 */
const BARREL = 'rs:object/11590';
const BEER_GLASS = 'rs:beer_glass';
const SEEN_WITHIN = 10;

const drawsBeer: itemOnObjectActionHandler = ({ player }) => {
    player.sendMessage("The barbarians probably don't like people messing with their barrels.");
    const { position, instance } = player;
    for (const barbarian of activeWorld.findNearbyNpcs(position, SEEN_WITHIN * 2 + 1, instance.instanceId)) {
        if (
            BARBARIANS.includes(barbarian.key) &&
            barbarian.position.level === position.level &&
            !isDying(barbarian) &&
            !combatStateOf(barbarian).target &&
            hasLineOfSight(position, barbarian.position, 1, 1, instance) &&
            turnOn(barbarian, player)
        ) {
            barbarian.say("Oi - that's ours!");
        }
    }
};

export default {
    pluginId: 'rs:barbarian_beer_barrels',
    hooks: [{ type: 'item_on_object', objectIds: BARREL, itemIds: BEER_GLASS, walkTo: true, handler: drawsBeer }],
} as ContentPlugin;
