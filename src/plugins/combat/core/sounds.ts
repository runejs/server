import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { type AttackStyle, selectedStyle } from './attack-styles';
import { npcDetailsOf } from './npc-details';
import { wieldedWeapon } from './weapons';

/**
 * The sounds of a fight, as the 2004scape scripts play them: a swing's sound goes to the swinger and, when the
 * target is a player, to them as well; an NPC's attack sound goes to the player it strikes; an NPC's block
 * sound goes to whoever struck it; an NPC's death is heard by everyone near it. A player struck cries out, or
 * hears the blow on their shield or armour (hit-sounds.plugin.ts).
 */
export const DEATH_SOUND_DISTANCE = 12;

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
