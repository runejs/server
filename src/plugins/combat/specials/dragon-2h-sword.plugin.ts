import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { inMultiwayArea } from '../core/areas';
import { isDying } from '../core/combat-state';
import { queueHit, showBlock } from '../core/hits';
import { npcDetailsOf } from '../core/npc-details';
import { withinMeleeReach } from '../core/reach';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { registerSpecialAttack } from '../core/specials';

/**
 * Powerstab: for 60% of the bar, a spin that strikes the target and, in a multi-way area, up to thirteen more
 * creatures within reach, each with an ordinary roll. The dragon 2h sword came on 20 February 2006.
 */
const ANIMATION = 3157;
const GRAPHIC = 559;
const MAX_TARGETS = 14;
const NPC_BLOCK_DELAY = 20;

const bystanders = (attacker: Player, target: Actor): Actor[] => {
    if (!inMultiwayArea(attacker.position)) {
        return [];
    }
    return activeWorld
        .findNearbyNpcs(attacker.position, 3, attacker.instance.instanceId)
        .filter(npc => npc !== target && !isDying(npc) && npcDetailsOf(npc)?.combat && withinMeleeReach(attacker, npc))
        .slice(0, MAX_TARGETS - 1);
};

const powerstab = async (attacker: Player, target: Actor): Promise<void> => {
    attacker.playAnimation(ANIMATION);
    attacker.playGraphics({ id: GRAPHIC, delay: 0, height: 0 });
    for (const struck of [target, ...bystanders(attacker, target)]) {
        queueHit(struck, await resolveMelee(attacker, struck, playerMeleeRoll(attacker)));
        showBlock(struck, NPC_BLOCK_DELAY);
    }
};

registerSpecialAttack('rs:dragon_2h_sword', powerstab);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_2h_sword',
    hooks: [],
};

export default plugin;
