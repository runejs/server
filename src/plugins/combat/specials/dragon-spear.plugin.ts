import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { isNpc } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { queueHit, showBlock } from '../core/hits';
import { footprintOf } from '../core/reach';
import { npcSoundsOf, playFightSound } from '../core/sounds';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';

/**
 * Shove: for a quarter of the bar, no damage, but anything a tile wide is pushed a tile straight away from the spear, if that tile is
 * free, and stunned: "forces them back away from you and stuns them for a short time" (Jagex's manual, article 1950, 2 November 2006).
 * Player and monster alike: neither walks, strikes nor eats for five ticks (the OSRS wiki; Lost City 377, p_delay(4)). Larger creatures
 * shrug it off.
 *
 * UNVERIFIED (CB-42): straight away. Lost City tries the tile aslant first (dragon_spear_push), where the RuneScape wiki of November
 * 2007 only says "back a space". A film of a Shove on somebody straight beside the spear would settle it.
 */
const SHOW: SpecialShow = { animation: 1064, graphic: 253, sound: 2544 };
const STUN_GRAPHIC = 254;
const STUN_GRAPHIC_HEIGHT = 96;
export const SHOVE_STUN_TICKS = 5;
/** No hit lands for an NPC to cry at: Lost City 377 has it cry this many client cycles after the shove (pvm_dragon_spear.rs2). */
const CRY_AFTER = 20;

const shove = (attacker: Player, target: Actor): void => {
    showSpecial(attacker, target, SHOW);
    if (isNpc(target)) {
        playFightSound([attacker], npcSoundsOf(target).defend, CRY_AFTER);
    }
    if (footprintOf(target) > 1) {
        attacker.sendMessage('That creature is too large to knock back!');
        return;
    }
    target.playGraphics({ id: STUN_GRAPHIC, delay: 0, height: STUN_GRAPHIC_HEIGHT });
    const from = attacker.position;
    if (!knockBack(target, from)) {
        // One that has stepped already this tick goes in its next turn: the client is told of one step a tick
        target.tickQueue.requestTicks({ ticks: 1, type: QueueType.SOFT }).then(
            () => knockBack(target, from),
            () => undefined,
        );
    }
    void target.delayManager.scriptDelay(SHOVE_STUN_TICKS - 1);
    // It turns on whoever shoved it, once it can: no damage and no splat, as a spell that splashes
    queueHit(target, { source: attacker, damage: 0, kind: 'miss', splat: false, delay: SHOVE_STUN_TICKS });
    showBlock(target);
};

/**
 * Steps the target a tile straight away from where the spear was, if that tile is free. False if it could not be done this tick.
 */
const knockBack = (target: Actor, from: Position): boolean => {
    const { x, y, level } = target.position;
    const away = new Position(x + Math.sign(x - from.x), y + Math.sign(y - from.y), level);
    if (away.equals(target.position) || !target.pathfinding.canMoveTo(target.position, away)) {
        target.walkingQueue.clear();
        return true;
    }
    return target.walkingQueue.stepOnto(away);
};

registerSpecialAttack('rs:dragon_spear', shove);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_dragon_spear',
    hooks: [],
};

export default plugin;
