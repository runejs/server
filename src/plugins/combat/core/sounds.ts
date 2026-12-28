import type { CacheRef } from '@engine/config/cache-refs';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { FARTHEST_HEARD } from '@engine/world/sound/placed-sound';
import { type AttackStyle, selectedStyle } from './attack-styles';
import { npcDetailsOf } from './npc-details';
import { wieldedWeapon } from './weapons';

/**
 * The sounds of a fight, as the 2004scape scripts play them but for the last two: a swing's sound goes to the swinger and, when the
 * target is a player, to them as well; an NPC's attack sound goes to the player it strikes; an NPC's block
 * sound goes to whoever struck it. A player's spell is heard about its target as it lands ({@link playSpellLanding}), and a monster's
 * death by whoever struck it down ({@link playDeathSound}). A player struck cries out, or hears the blow on their shield or
 * armour (hit-sounds.plugin.ts).
 */

/**
 * Plays a sound to every player among the actors, once, after the client-cycle delay.
 */
export const playFightSound = (hearers: Actor[], sound: number | undefined, clientDelay = 0): void => {
    if (sound === undefined) {
        return;
    }
    for (const hearer of hearers) {
        if (isPlayer(hearer)) {
            hearer.playSound(sound, 1, clientDelay);
        }
    }
};

/**
 * The sound of a player's swing: the weapon's own when its config names one, else the style's own (the kick),
 * else the weapon style's sound for the attack type.
 *
 * A staff's bash is newstaff (2555), as OSRS records it, 41 of 41 (dramen staff 3275 t1071, staff of air 73 t2643), and a spear's pound (90 t4304);
 * Lost City's staff_hit is in no recording. A two-handed sword's smash is 2h_crush, of a warrior who swings one (801 t7042).
 *
 * UNVERIFIED (MT-64), heard in no recording and on no film: a sword's lunge (hacksword_stab), by Lost City 377; a spear's swipe, taken to be its
 * pound's.
 */
export const swingSoundOf = (player: Player, style: AttackStyle): number | undefined => {
    const weaponSound = wieldedWeapon(player)?.equipmentData?.weaponInfo?.attack_sound;
    if (weaponSound !== undefined) {
        return weaponSound;
    }
    if (style.sound !== undefined) {
        return style.sound;
    }
    return selectedStyle(player).table.sounds?.[style.attackType];
};

export const npcSoundsOf = (npc: Npc): { attack?: number; defend?: number; death?: number } => npcDetailsOf(npc)?.combat?.sounds ?? {};

/** How far off a player's spell is heard as it lands, in tiles. */
const LANDING_HEARD = 10;

/**
 * A player's spell as it lands or splashes, once it has flown: placed on its target, so everybody within ten tiles hears it, whoever cast it, and one for each
 * that a barrage strikes. The cast its caster hears, and a player it is cast at.
 *
 * Recorded in OSRS: 38,732 of 38,800 landings and 1,215 of 1,233 splashes of the recorder's own casts, and other players' just so. A monster's spell its target
 * hears alone, cast and landing (infernal mages, 516 of 516), but for the few whose attack gives them a radius: Ahrim, Dagannoth Prime and the wallasalkis.
 *
 * UNVERIFIED (MT-70): that it was so in 2006. A film with its sound, by somebody who stands by as another casts, would settle it.
 */
export const playSpellLanding = (target: Actor, sound: CacheRef | undefined, clientDelay: number): void => {
    if (sound !== undefined) {
        activeWorld.playLocationSound(target.position, target.instance.instanceId, sound, 1, LANDING_HEARD, LANDING_HEARD, clientDelay);
    }
};

/** How many tiles off a death is heard that is no player's doing. */
const NOBODYS_DEATH_HEARD = 10;

/**
 * A monster's death, as it falls: heard by the player alone who struck the last blow, whoever has done it the most damage; and by everybody near where no
 * player struck it, one monster killed by another. Some of our kinds are always heard by everybody near, by their
 * config's `death_heard`: so a gargoyle that cracks apart, four tiles off (846 of 846), and a chompy bird, seven (11 of 11, others' hunts in 948 and 1694).
 *
 * Recorded in OSRS (486 recordings with sounds): of 20,200 falls of monsters the recorder alone had struck and that have a sound, 19,599 were theirs alone and
 * 601 placed on a tile, those of a few kinds; of falls others had struck, 5,428 in sight of a player's swing were not heard and 61 were, 57 of those
 * a kind the 435 has not; with no player swinging 282 were placed, most of them ten tiles wide. With several fighters the last blow counts: 133 of 150 whose last
 * blow was the recorder's and most of the damage another's.
 *
 * UNVERIFIED (MT-69): that it was so in 2006. Lost City 377 has every death heard twelve tiles off. A film with its sound, by somebody who stands by as another
 * kills, would settle it.
 */
export const playDeathSound = (npc: Npc, struckBy: Actor | null): void => {
    const sound = npcSoundsOf(npc).death;
    if (sound === undefined) {
        return;
    }
    const heard = npcDetailsOf(npc)?.combat?.deathHeard;
    if (heard === undefined && struckBy && isPlayer(struckBy)) {
        struckBy.playSound(sound);
        return;
    }
    const tiles = heard ?? NOBODYS_DEATH_HEARD;
    activeWorld.playLocationSound(npc.position, npc.instance.instanceId, sound, 1, tiles, Math.min(tiles, FARTHEST_HEARD));
};
