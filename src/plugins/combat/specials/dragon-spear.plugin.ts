import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { footprintOf } from '../core/reach';
import { registerSpecialAttack } from '../core/specials';

/**
 * Shove: for a quarter of the bar, no damage, but anything a tile wide is pushed a tile straight away from the
 * spear, if that tile is free, and stunned for three ticks; larger creatures shrug it off. Shove came after 2004,
 * so this follows the OSRS wiki.
 *
 * The push is a step taken at once, in the attacker's turn, which the client sees as a walk. Only an NPC that has
 * not moved this tick is pushed: NPCs have had their turn, so the step stands, where a player's own turn may still
 * come this tick and overwrite it. A player is stunned where they stand.
 */
const ANIMATION = 1064;
const GRAPHIC = 253;
const STUN_GRAPHIC = 254;
const GRAPHIC_HEIGHT = 100;
export const SHOVE_STUN_TICKS = 3;

const shove = (attacker: Player, target: Actor): void => {
    attacker.playAnimation(ANIMATION);
    attacker.playGraphics({ id: GRAPHIC, delay: 0, height: GRAPHIC_HEIGHT });
    if (footprintOf(target) > 1) {
        attacker.sendMessage('That creature is too large to knock back!');
        return;
    }
    target.playGraphics({ id: STUN_GRAPHIC, delay: 0, height: GRAPHIC_HEIGHT });
    if (isNpc(target)) {
        knockBack(target, attacker);
    }
    target.freeze(SHOVE_STUN_TICKS);
};

/**
 * Steps the NPC a tile straight away from the attacker, if it has not moved this tick and the tile is free.
 */
const knockBack = (target: Npc, attacker: Player): void => {
    const away = new Position(
        target.position.x + Math.sign(target.position.x - attacker.position.x),
        target.position.y + Math.sign(target.position.y - attacker.position.y),
        target.position.level,
    );
    if (target.walkDirection !== -1 || away.equals(target.position) || !target.pathfinding.canMoveTo(target.position, away)) {
        return;
    }
    target.walkingQueue.clear();
    target.walkingQueue.valid = true;
    target.walkingQueue.add(away.x, away.y);
    target.walkingQueue.process();
};

registerSpecialAttack('rs:dragon_spear', shove);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_spear',
    hooks: [],
};

export default plugin;
