import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';

/**
 * The warriors in Al Kharid's palace stand by each other: whoever strikes one who was not fighting has every idle one within five tiles
 * upon them, each with the same words. On film (D8VG03tRR1w, 19 December 2006, as Lost City 377 read it, whose al_kharid_warrior.rs2 has
 * the five tiles) and recorded (OSRS 3275 t20626 on, 3279 t1845, 3285 t9964).
 */
const WARRIOR = 'rs:al_kharid_warrior';
const WORDS = 'Brother, I will help thee with this infidel!';
const HEARD_WITHIN = 5;
/** So long after a warrior last struck or was struck, a blow begins a new fight. */
const FIGHT_IS_OVER = 16;

const lastBlow = new WeakMap<Npc, number>();
const isFighting = (warrior: Npc): boolean =>
    activeWorld.currentTick - (lastBlow.get(warrior) ?? Number.NEGATIVE_INFINITY) <= FIGHT_IS_OVER;
const fights = (warrior: Npc): void => void lastBlow.set(warrior, activeWorld.currentTick);

const callsForHelp: combatHitActionHandler = ({ source, target }) => {
    const [struck, infidel] = [target as Npc, source as Player];
    const wasFighting = isFighting(struck);
    fights(struck);
    if (wasFighting) {
        return;
    }
    for (const brother of activeWorld.findNearbyNpcs(struck.position, HEARD_WITHIN * 2 + 1, struck.instance.instanceId)) {
        const isIdle = brother !== struck && brother.key === WARRIOR && !isDying(brother) && !combatStateOf(brother).target;
        if (isIdle && brother.position.level === struck.position.level && turnOn(brother, infidel)) {
            brother.say(WORDS);
            fights(brother);
        }
    }
};

const strikes: npcAttackActionHandler = ({ npc }) => fights(npc);

export default {
    pluginId: 'rs:al_kharid_warriors',
    hooks: [
        { type: 'combat_hit', sources: 'player', targets: 'npc', npcs: WARRIOR, handler: callsForHelp },
        { type: 'npc_attack', npcs: WARRIOR, handler: strikes },
    ],
} as ContentPlugin;
