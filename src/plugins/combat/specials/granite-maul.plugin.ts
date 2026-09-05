import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { queueHit, showBlock } from '../core/hits';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { registerSpecialAttack } from '../core/specials';

/**
 * Quick Smash: an ordinary blow for half the bar, whose worth is that the game lets it land between swings.
 * Here it takes the swing it is armed for.
 */
const ANIMATION = 1667;
const GRAPHIC = 340;
const GRAPHIC_HEIGHT = 96;
const NPC_BLOCK_DELAY = 20;

const quickSmash = async (attacker: Player, target: Actor): Promise<void> => {
    attacker.playAnimation(ANIMATION);
    attacker.playGraphics({ id: GRAPHIC, delay: 0, height: GRAPHIC_HEIGHT });
    queueHit(target, await resolveMelee(attacker, target, playerMeleeRoll(attacker)));
    showBlock(target, NPC_BLOCK_DELAY);
};

registerSpecialAttack('rs:granite_maul', quickSmash);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_granite_maul',
    hooks: [],
};

export default plugin;
