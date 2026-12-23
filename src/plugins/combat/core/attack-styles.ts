import type { AttackType, Stance } from '@engine/action/pipe/combat-modifier.action';
import { findItem } from '@engine/config/config-handler';
import type { WeaponAnimations, WeaponStyle } from '@engine/config/item-config';
import type { Player } from '@engine/world/actor/player/player';
import * as tables from '../../../../data/config/combat-styles.json';

/**
 * One button on a weapon's combat tab: the stance it sets, the bonus it rolls against, and the animation key
 * looked up in the weapon's animations.
 */
export interface AttackStyle {
    name: string;
    // The child of the weapon's widget that selects this style
    button: number;
    // The value of varp 43 that shows this style selected; also the style's index in its table, but for the staff's
    // defensive casting, which varbit 2668 tells from the other (autocast.ts)
    varp: number;
    stance: Stance;
    // Casts defensively: the staff tab's upper Spell button, the one with the shield
    defensive?: boolean;
    attackType: AttackType;
    animation: string;
    // A sound of the style's own, where the weapon style's sound for the attack type does not fit (the kick)
    sound?: number;
}

/**
 * A weapon style's combat tab, as read from `data/config/combat-styles.json`.
 */
export interface AttackStyleTable {
    widget: number;
    // The child of the widget that toggles auto-retaliate
    retaliateButton: number;
    // The special attack button and the layer that holds the bar, for tabs that have one
    special?: { button: number; layer: number };
    // Animations for styles no item carries, which is to say unarmed
    animations?: WeaponAnimations;
    // The swing sound by attack type, for weapons whose config names none
    sounds?: Partial<Record<AttackType, number>>;
    styles: AttackStyle[];
}

export const attackStyleTables = tables as unknown as Record<WeaponStyle, AttackStyleTable>;

/**
 * The bonus a stance adds to an effective level: accurate to attack, aggressive to strength, defensive to
 * defence, controlled one to each. Rapid and longrange are ranged stances and add nothing to melee.
 */
export const stanceBonus = (stance: Stance): { attack: number; strength: number; defence: number } => {
    switch (stance) {
        case 'accurate':
            return { attack: 3, strength: 0, defence: 0 };
        case 'aggressive':
            return { attack: 0, strength: 3, defence: 0 };
        case 'defensive':
            return { attack: 0, strength: 0, defence: 3 };
        case 'controlled':
            return { attack: 1, strength: 1, defence: 1 };
        case 'longrange':
            return { attack: 0, strength: 0, defence: 3 };
        default:
            return { attack: 0, strength: 0, defence: 0 };
    }
};

const UNARMED_ANIMATIONS: WeaponAnimations = attackStyleTables.unarmed.animations ?? { attack: { punch: 422 }, block: 424 };

/**
 * The weapon style of what the player wields; unarmed when nothing is wielded or the weapon has no style.
 */
export const weaponStyleOf = (player: Player): WeaponStyle => {
    const wielded = player.getEquippedItem('main_hand');
    const style = wielded ? findItem(wielded.itemId)?.equipmentData?.weaponInfo?.style : undefined;
    return style && attackStyleTables[style] ? style : 'unarmed';
};

/**
 * The animations the player's weapon gives them, or the unarmed set.
 */
export const weaponAnimationsOf = (player: Player): WeaponAnimations => {
    const wielded = player.getEquippedItem('main_hand');
    const animations = wielded ? findItem(wielded.itemId)?.equipmentData?.weaponInfo?.animations : undefined;
    return animations ?? UNARMED_ANIMATIONS;
};

export interface SelectedStyle {
    weaponStyle: WeaponStyle;
    table: AttackStyleTable;
    style: AttackStyle;
}

/**
 * The style the player fights with: the one they chose for this weapon style, or the first when they have not
 * chosen or chose for another weapon style.
 */
export const selectedStyle = (player: Player): SelectedStyle => {
    const weaponStyle = weaponStyleOf(player);
    const table = attackStyleTables[weaponStyle];
    const saved = player.savedMetadata.combatStyle as [WeaponStyle, number] | undefined;
    const index = saved && saved[0] === weaponStyle && table.styles[saved[1]] ? saved[1] : 0;
    return { weaponStyle, table, style: table.styles[index] };
};

/**
 * Remembers a style choice; the next swing uses it.
 */
export const selectStyle = (player: Player, weaponStyle: WeaponStyle, index: number): void => {
    player.savedMetadata.combatStyle = [weaponStyle, index];
    player.settings.attackStyle = attackStyleTables[weaponStyle].styles[index].varp;
};

/**
 * The animation for a swing in the given style, or the first the weapon has when the style names none.
 */
export const attackAnimationFor = (player: Player, style: AttackStyle): number => {
    const animations = weaponAnimationsOf(player);
    return animations.attack[style.animation] ?? Object.values(animations.attack)[0] ?? UNARMED_ANIMATIONS.attack.punch;
};

/** Each casting animation by the one a player with a staff in hand has in its place (the cache pairs them by name). */
const STAFF_CASTS: Record<number, number> = {
    710: 1161, // human_castentangle
    711: 1162, // human_caststrike
    716: 1163, // human_castconfuse
    717: 1164, // human_castweaken
    718: 1165, // human_castcurse
    724: 1166, // human_castcrumbleundead
    727: 1167, // human_castwave
    728: 1168, // human_castenfeeble
    729: 1169, // human_caststun
    1819: 1820, // human_casting_tele_block
};

/**
 * The animation a spell is cast with: with a staff that has the Spell styles in hand, the staff's form of it. Of the
 * recorded strikes and waves whose caster's weapon is known, 7,144 have the staff's form, all with a staff, a wand or a
 * trident, and 278 the empty-handed one, none with a staff but the Dramen staff (134), which is on the hammer's tab. The
 * other spells follow by the names.
 */
export const castAnimationFor = (player: Player, animation: number): number =>
    (weaponStyleOf(player) === 'magical_staff' ? STAFF_CASTS[animation] : undefined) ?? animation;

/** A shield blocks with the shield block, a defender with the parry (live captures of OSRS; neither is in 2004scape). */
const SHIELD_BLOCK = 1156;
const DEFENDER_BLOCK = 4177;
const SHIELD_GROUPS = ['shield', 'sq_shield', 'kiteshield'];

/**
 * How the player blocks: a shield in the off hand blocks with the shield (`human_shield_defence`), a defender parries
 * (`warguild_parry_defend`), and otherwise the weapon's own block, or the unarmed one. What else an off hand holds (a
 * book, a lantern) leaves the weapon's, as live captures of OSRS show; 2004scape, older than these animations, always
 * blocks with the weapon.
 */
export const blockAnimationFor = (player: Player): number => {
    const offHand = player.getEquippedItem('off_hand');
    const groups = (offHand && findItem(offHand.itemId)?.groups) || [];
    if (groups.includes('defender')) {
        return DEFENDER_BLOCK;
    }
    if (groups.some(group => SHIELD_GROUPS.includes(group))) {
        return SHIELD_BLOCK;
    }
    return weaponAnimationsOf(player).block ?? UNARMED_ANIMATIONS.block;
};
