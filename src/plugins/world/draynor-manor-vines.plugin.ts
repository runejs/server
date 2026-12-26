import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import type { Area } from '@engine/world/map/area';
import { dealDamage } from '@plugins/combat/core/hits';
import { placeTimer } from './place-timer';

/**
 * The vines in the south-east of Draynor Manor's yard, unseen until they whip at whoever walks there: one hitpoint, every five ticks (Lost
 * City 377's manor_vines.rs2; the OSRS wiki's Vine (Draynor Manor), "Never saw 2 damage in over 100 hits", which dates them to
 * the Nature Spirit's update).
 *
 * UNVERIFIED (SQ-9): the line, the look and the sound are Lost City's alone. A recording or a film of somebody walking there
 * would settle them.
 */
const VINES: Area = { x: 3112, y: 3336, w: 8, h: 8 };
/** Once they are awake they reach a little further north and east. */
const REACH: Area = { x: 3112, y: 3336, w: 10, h: 10 };
const EVERY = 5;
const WHIP_GRAPHIC = 8;
const WHIP_SOUND = 85;

const whip = (player: Player): number => {
    player.sendMessage('A vine whips out and attacks you!');
    player.instance.playGraphic(player.position, WHIP_GRAPHIC);
    player.playSound(WHIP_SOUND);
    dealDamage(player, { damage: 1 });
    return EVERY;
};

export default {
    pluginId: 'rs:draynor_manor_vines',
    hooks: placeTimer({ from: VINES, within: REACH, first: EVERY, comes: whip }),
} as ContentPlugin;
