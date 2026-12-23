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
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';

/**
 * Powerstab: for 60% of the bar, a spin that strikes the target and, in a multi-way area, up to thirteen more
 * creatures within reach, each with an ordinary roll. The dragon 2h sword came on 20 February 2006.
 */
/**
 * UNVERIFIED (CB-32): its sound, `dragon_axe_thunder` to Jagex, which is 2009scape's choice; no recording has the special and Lost City
 * has none of it. A film of it with sound, or a recording, would settle it.
 */
const SHOW: SpecialShow = { animation: 3157, graphic: 559, height: 0, sound: 2530 };
const MAX_TARGETS = 14;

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
    showSpecial(attacker, target, SHOW);
    for (const struck of [target, ...bystanders(attacker, target)]) {
        queueHit(struck, await resolveMelee(attacker, struck, playerMeleeRoll(attacker)));
        showBlock(struck);
    }
};

registerSpecialAttack('rs:dragon_2h_sword', powerstab);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_2h_sword',
    hooks: [],
};

export default plugin;
