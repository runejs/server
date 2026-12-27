import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { isUnsuspecting } from '../core/combat-state';
import { drainCurrentStat, isDrained } from '../core/effects';
import { queueHit, showBlock } from '../core/hits';
import { BOLT } from '../core/projectiles';
import { playerMeleeRoll, resolveMelee } from '../core/rolls';
import { type SpecialShow, registerSpecialAttack, showSpecial } from '../core/specials';
import { shoot } from '../core/strategies/ranged';

/**
 * The Dorgeshuun's bone weapons of 21 June 2006: for three quarters of the bar, a blow or a bolt that cannot miss one who does not
 * suspect it, and lowers Defence by the damage unless it is lowered already (the RuneScape wiki of February 2008; Mod Ash on the OSRS
 * wiki). In the game they take Death to the Dorgeshuun, which is not built.
 */

// UNVERIFIED (MT-64), heard in no recording and on no film: DTTD_bone_dagger_stab by Jagex's name for the sound alone.
/**
 * The animation and the graphic are Jagex's by name (dttd_dagger_sp_attack_spotanim); from the feet its streak lies along the dagger.
 *
 * UNVERIFIED (CB-34): the sound, the plain stab's of the same dagger, 2009scape's. A film with sound, or a recording, would settle it.
 */
const BACKSTAB: SpecialShow = { animation: 4198, graphic: 704, height: 0, sound: 1084 };

/** Snipe as recorded, six shots (OSRS 75): its bolt is slower the farther it flies than a plain one is. */
const SNIPE = {
    // The 435's form of the one recorded, 7557 (dttd_player_fire_bone_crossbow)
    animation: 4199,
    launchGraphic: 705,
    travelGraphic: 698,
    profile: { ...BOLT, length: 19, step: 3 },
    sound: 1080,
};

const lowerDefence = (target: Actor, damage: number): void => {
    if (damage > 0 && !isDrained(target, 'defence')) {
        drainCurrentStat(target, 'defence', damage, 0);
    }
};

const backstab = async (attacker: Player, target: Actor): Promise<void> => {
    showSpecial(attacker, target, BACKSTAB);
    const hit = await resolveMelee(attacker, target, playerMeleeRoll(attacker), { guaranteed: isUnsuspecting(target, attacker) });
    hit.landed = inflicted => lowerDefence(target, inflicted);
    queueHit(target, hit);
    showBlock(target);
};

const snipe = async (attacker: Player, target: Actor): Promise<void> => {
    await shoot(attacker, target, {
        ...SNIPE,
        guaranteed: isUnsuspecting(target, attacker),
        onLanded: damage => lowerDefence(target, damage),
    });
};

registerSpecialAttack('rs:bone_dagger', backstab);
registerSpecialAttack('rs:dorgeshuun_crossbow', snipe);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_bone_weapons',
    hooks: [],
};

export default plugin;
