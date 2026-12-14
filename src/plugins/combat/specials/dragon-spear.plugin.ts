import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { footprintOf } from '../core/reach';
import { registerSpecialAttack } from '../core/specials';

/**
 * Shove: for a quarter of the bar, no damage but a stun of three ticks on anything a tile wide; larger creatures
 * shrug it off. The knock-back of a tile is not built (COMBAT-GAPS.md).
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
    target.freeze(SHOVE_STUN_TICKS);
};

registerSpecialAttack('rs:dragon_spear', shove);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_spear',
    hooks: [],
};

export default plugin;
