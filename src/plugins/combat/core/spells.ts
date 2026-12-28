import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import * as table from '../../../../data/config/combat-spells.json';
import { wieldedWeapon } from './weapons';

/**
 * A combat spell of the standard spellbook, as `data/config/combat-spells.json` writes it.
 */
/**
 * A drain that comes with a hit, by a constant plus a percentage of the target's base level. It waits for the stat to come back
 * unless `when` says otherwise: `always`, as Saradomin Strike takes its prayer point on every hit (Jagex's Mod Ash, on the OSRS
 * wiki's page of it), or `at_base`, as Claws of Guthix and Flames of Zamorak did nothing to a boosted level either until the
 * update of 10 January 2007.
 *
 * `monsters` is false when only a player's cast drains: 19 Saradomin Strikes and five Claws of Guthix by monsters (OSRS
 * recordings 801, 1149, 1768, 1862, 3344 and 4155) lowered nothing, where their Flames did each time Magic had come back (801, 1463).
 *
 * `line` is what a player whose stat it lowers is told, in the tick of the cast (801, 1463, 3344). Flames of Zamorak's is on film
 * in 2006 too (YouTube, NT74s7nJwAo at 7:20, 9 December); Claws of Guthix's is Lost City 377's (claws_of_guthix.rs2).
 */
export interface DrainOnHit {
    skill: SkillName;
    constant: number;
    percent: number;
    when?: 'always' | 'at_base';
    monsters?: false;
    line?: string;
}

export interface CombatSpell {
    key: string;
    name: string;
    // The spellbook it is in: the standard one when unset, or the Ancient Magicks
    book?: 'standard' | 'ancient';
    // The child of the spellbook that casts it
    button: number;
    level: number;
    // Item keys of the runes it takes, and how many of each
    runes: Record<string, number>;
    // Magic experience for the cast itself, before the damage's
    experience: number;
    // The most the spell can hit; a spell without one does no damage and shows no splat, only its effect
    maxHit?: number;
    // A maximum that grows with the caster's Magic level: base plus a point per `divisor` levels (Magic Dart)
    maxHitFromLevel?: { base: number; divisor: number };
    // The cast animation when it is not the book's usual one
    animation?: number;
    // The graphic over the caster, the one that flies, and the one on the target; the god spells strike where
    // the target stands, with no cast graphic and nothing that flies
    // Its graphics, over the caster at 92 and on the target at 124 unless it names another height. The impact, or the
    // splash, shows as the flight ends, or this many client cycles after the cast (the god spells', which fly nothing)
    graphics: { cast?: number; castHeight?: number; projectile?: number; impact: number; impactHeight?: number; impactDelay?: number };
    // A curse: the skill it lowers, by a constant plus a percentage of the level as it stands, and what a player is told of it when
    // it is not "You feel weakened." (Confuse; both lines on a film of 18 October 2006, gVR4QA1ciD8)
    drain?: { skill: SkillName; constant: number; percent: number; line?: string };
    // A binding: how many ticks the target is held for
    freeze?: number;
    // What a god spell or a Shadow spell lowers on a hit, without refusing the cast when it cannot
    drainOnHit?: DrainOnHit;
    // The staff it must be cast with, and what the player is told without it
    staff?: { items: string[]; message: string };
    // Only the undead can be struck by it (Crumble Undead)
    undeadOnly?: boolean;
    // Cast on other players only, never on an NPC (Tele Block)
    playersOnly?: boolean;
    // A landed cast blocks the target's teleports (teleblock.ts)
    teleblock?: boolean;
    // An Ancient burst or barrage: in a multi-way area it strikes everything within a tile of the target too
    area?: boolean;
    // The poison severity a hit leaves (Smoke spells)
    poison?: number;
    // The share of the damage dealt that heals the caster (Blood spells)
    healOfDamage?: number;
    // How many ticks a hit holds the target (Ice spells); unlike a binding, a held target is struck all the same
    freezeOnHit?: number;
    // The sound of the cast, the one at the impact for spells that have one, and the splash; a monster's miss, for those whose monsters are
    // heard as they cast
    sounds?: { cast?: number; hit?: number; hitDelay?: number; fail: number; monsterFail?: number };
}

const config = table as unknown as { widget: number; ancientWidget: number; animation: number; splash: number; spells: CombatSpell[] };

export const SPELLBOOK_WIDGET = config.widget;
export const ANCIENT_SPELLBOOK_WIDGET = config.ancientWidget;
export const CAST_ANIMATION = config.animation;
export const SPLASH_GRAPHIC = config.splash;
export const combatSpells: readonly CombatSpell[] = config.spells;

/**
 * The spell a button of a spellbook casts: the two books number their buttons each on their own.
 */
export const spellByButton = (button: number, widget: number = SPELLBOOK_WIDGET): CombatSpell | undefined => {
    const book = widget === ANCIENT_SPELLBOOK_WIDGET ? 'ancient' : 'standard';
    return combatSpells.find(spell => spell.button === button && (spell.book ?? 'standard') === book);
};
export const spellByKey = (key: string): CombatSpell | undefined => combatSpells.find(spell => spell.key === key);

/**
 * The rune an elemental staff stands in for, by the element its config names.
 */
const RUNE_OF_ELEMENT: Record<string, string> = {
    air: 'rs:air_rune',
    water: 'rs:water_rune',
    earth: 'rs:earth_rune',
    fire: 'rs:fire_rune',
};

/**
 * The runes the staff in hand supplies, as item keys.
 */
const suppliedByStaff = (player: Player): Set<string> => {
    const substitutes = wieldedWeapon(player)?.metadata?.rune_substitute;
    const elements = Array.isArray(substitutes) ? substitutes : typeof substitutes === 'string' ? [substitutes] : [];
    return new Set(elements.map(element => RUNE_OF_ELEMENT[String(element)]).filter((key): key is string => key !== undefined));
};

/**
 * The runes the player must actually carry for a spell: everything the staff does not supply.
 */
export const runesNeeded = (player: Player, spell: CombatSpell): Array<{ key: string; itemId: number; amount: number }> => {
    const supplied = suppliedByStaff(player);
    const needed: Array<{ key: string; itemId: number; amount: number }> = [];
    for (const [key, amount] of Object.entries(spell.runes)) {
        if (supplied.has(key)) {
            continue;
        }
        const item = findItem(key);
        if (item) {
            needed.push({ key, itemId: item.gameId, amount });
        }
    }
    return needed;
};

/**
 * The combination runes, each one of either of its two elements: the 435's own spellbook counts them so, and the RuneScape
 * wiki has them "count as one of each type used to make it" (28 December 2007).
 */
const COMBINATION_RUNES: Record<string, [string, string]> = {
    'rs:steam_rune': ['rs:water_rune', 'rs:fire_rune'],
    'rs:mist_rune': ['rs:air_rune', 'rs:water_rune'],
    'rs:dust_rune': ['rs:air_rune', 'rs:earth_rune'],
    'rs:smoke_rune': ['rs:air_rune', 'rs:fire_rune'],
    'rs:mud_rune': ['rs:water_rune', 'rs:earth_rune'],
    'rs:lava_rune': ['rs:earth_rune', 'rs:fire_rune'],
};

/** How many of a rune the player has to cast with, by the spellbook's count. */
const runesHeld = (player: Player, key: string): number =>
    Object.entries(COMBINATION_RUNES)
        .filter(([, elements]) => elements.includes(key))
        .reduce((held, [combination]) => held + player.inventory.amount(gameId(combination)), player.inventory.amount(gameId(key)));

/**
 * The runes a cast takes from the pack, by item: combination runes before the others, those that pay for two of the
 * spell's elements before those that pay for one.
 *
 * UNVERIFIED (MG-2): that they go first is OSRS's (its wiki); nothing of 2006 says. A guide or a video of 2005-07 would settle it.
 */
export const runesSpent = (player: Player, spell: CombatSpell): Map<number, number> => {
    const owed = new Map(runesNeeded(player, spell).map(({ key, amount }) => [key, amount]));
    const spent = new Map<number, number>();
    const owes = (element: string): boolean => (owed.get(element) ?? 0) > 0;
    for (const pays of [2, 1]) {
        for (const [combination, elements] of Object.entries(COMBINATION_RUNES)) {
            const id = gameId(combination);
            while ((spent.get(id) ?? 0) < player.inventory.amount(id) && elements.filter(owes).length >= pays) {
                spent.set(id, (spent.get(id) ?? 0) + 1);
                elements.filter(owes).forEach(element => owed.set(element, owed.get(element)! - 1));
            }
        }
    }
    for (const [key, amount] of owed) {
        if (amount > 0) {
            spent.set(gameId(key), amount);
        }
    }
    return spent;
};

/**
 * The rune's name as the game says it in the message: "Air", not "Air rune".
 */
const runeName = (key: string): string => {
    const name = findItem(key)?.name ?? key;
    return name.replace(/ rune$/i, '');
};

/**
 * Whether the player can cast the spell now, at the target if there is one yet, saying why not: the level first, then each rune in turn.
 */
export const canCast = (player: Player, spell: CombatSpell, target?: Actor): boolean => {
    if (player.skills.magic.level < spell.level) {
        player.sendMessage('Your Magic level is not high enough for this spell.');
        return false;
    }
    if (spell.staff) {
        const wielded = wieldedWeapon(player)?.key;
        if (!wielded || !spell.staff.items.includes(wielded)) {
            player.sendMessage(spell.staff.message);
            return false;
        }
    }
    for (const rune of runesNeeded(player, spell)) {
        if (runesHeld(player, rune.key) < rune.amount) {
            player.sendMessage(`You do not have enough ${runeName(rune.key)} Runes to cast this spell.`);
            return false;
        }
    }
    for (const rule of castRules.values()) {
        const refusal = rule(player, spell, target);
        if (refusal) {
            refusal.forEach(line => player.sendMessage(line));
            return false;
        }
    }
    return true;
};

/**
 * Content's own rule on casting a spell, after its level, staff and runes: the lines that refuse it, or undefined to
 * let it be (the Mage Arena's god spells, cast outside the arena before they are learned).
 */
export type CastRule = (player: Player, spell: CombatSpell, target?: Actor) => string[] | undefined;

/** What content does when a combat spell is cast, its runes spent (the Mage Arena counts its god spells' casts). */
export type CastListener = (player: Player, spell: CombatSpell, target: Actor) => void;

const castRules = new Map<string, CastRule>();
const castListeners = new Map<string, CastListener>();

/** Sets the rule kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const setCastRule = (name: string, rule: CastRule): void => {
    castRules.set(name, rule);
};

/** Sets the listener kept under this name, replacing any earlier one of that name. */
export const onSpellCast = (name: string, listener: CastListener): void => {
    castListeners.set(name, listener);
};

/** Tells every listener the spell was cast. */
export const spellCast = (player: Player, spell: CombatSpell, target: Actor): void => {
    for (const listener of castListeners.values()) {
        listener(player, spell, target);
    }
};

/**
 * The most the spell can hit for this caster.
 */
export const spellMaxHit = (caster: Player, spell: CombatSpell): number => {
    const base = spell.maxHitFromLevel
        ? spell.maxHitFromLevel.base + Math.floor(caster.skills.magic.level / spell.maxHitFromLevel.divisor)
        : (spell.maxHit ?? 0);
    return [...maxHitModifiers.values()].reduce((maxHit, modify) => modify(caster, spell, maxHit), base);
};

/**
 * Content's own change to a spell's max hit for this caster (Charge, which takes the god spells half again higher in
 * their god's cape and staff).
 */
export type MaxHitModifier = (caster: Player, spell: CombatSpell, maxHit: number) => number;

const maxHitModifiers = new Map<string, MaxHitModifier>();

/** Sets the modifier kept under this name, replacing any earlier one of that name (a plugin loaded again). */
export const setMaxHitModifier = (name: string, modifier: MaxHitModifier): void => {
    maxHitModifiers.set(name, modifier);
};

/**
 * Whether the spell does damage, and so shows a splat.
 */
export const spellDamages = (spell: CombatSpell): boolean => spell.maxHit !== undefined || spell.maxHitFromLevel !== undefined;

/**
 * Takes the spell's runes from the inventory, stack by stack.
 */
export const consumeRunes = (player: Player, spell: CombatSpell): void => {
    for (const [itemId, amount] of runesSpent(player, spell)) {
        let remaining = amount;
        for (const slot of player.inventory.findAll(itemId)) {
            if (remaining <= 0) {
                break;
            }
            const stack = player.inventory.items[slot];
            if (!stack) {
                continue;
            }
            const taken = Math.min(stack.amount, remaining);
            remaining -= taken;
            if (stack.amount > taken) {
                player.inventory.set(slot, { itemId: stack.itemId, amount: stack.amount - taken });
            } else {
                player.inventory.remove(slot);
            }
        }
    }
};
