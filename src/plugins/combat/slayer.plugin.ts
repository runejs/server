import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin, PluginHook } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import type { Item } from '@engine/world/items/item';
import type { Position } from '@engine/world/position';
import { takeOne } from '@plugins/items/take-one';
import table from '../../../data/config/slayer.json';
import { setAttackRule } from './core/attack-rules';
import { onFightStart, startCombat } from './core/combat-loop';
import { combatStateOf, hitpointsOf, isDying, setHitpoints } from './core/combat-state';
import { die } from './core/death';
import { baseLevelOf, drainCurrentStat, setStat } from './core/effects';
import { FROZEN, STILL_FROZEN } from './core/frozen';
import { dealDamage, queueHit } from './core/hits';
import { npcAttacksOf, setNpcAttackRule } from './core/npc-attacks';
import { npcDetailsOf } from './core/npc-details';
import { poison } from './core/poison';
import { fireProjectile, flightDistance } from './core/projectiles';
import { distanceToFootprint } from './core/reach';
import { npcSoundsOf, playFightSound } from './core/sounds';
import { setCastRule } from './core/spells';
import { freeTileAround } from './core/squares';
import { npcStrategy } from './core/strategies/npc';
import { turnOn } from './core/turn-on';
import { protectsFrom } from './prayer/prayers';

/**
 * Slayer as of late 2006 (gap 15): the monsters a player cannot fight below their Slayer level, by any means, and
 * what some do to one who comes without the item that protects against them. 2004scape has no Slayer (it came in
 * January 2005); the sources are research/SLAYER-2006.md's: Jagex's 2007 Knowledge Base, the old RuneScape wiki of
 * November 2006, OSRS recordings, and the OSRS wiki for numbers no 2006 source gives (said where used). The levels are
 * data/config/slayer.json's, by our NPC keys (`npm run npcs:slayer-levels`), the same as OSRS's in every 2006 table.
 */

const levels = (table as { levels: Record<string, number> }).levels;

/** The Slayer level an NPC needs, if it is a slayer monster. */
export const slayerLevelOf = (npcKey: string): number | undefined => levels[npcKey];

setAttackRule('slayer', (player, target) => {
    if (!isNpc(target)) {
        return undefined;
    }
    const needed = slayerLevelOf(target.key);
    if (needed === undefined || player.skills.slayer.level >= needed) {
        return undefined;
    }
    // Recorded (OSRS, 3014), sent as the attack is chosen.
    // UNVERIFIED (CB-86): the wording, recorded after June 2025 alone (3014, revision 231). No source of 2006 quotes it; a film of a player
    // turned away by a Slayer monster would settle it.
    return 'You need a higher Slayer level to know how to wound this monster.';
});

/** Our keys of a slayer monster, by the key its family takes (`rs:dust_devil`, and `rs:dust_devil:1234`). */
const keysOf = (family: string): string[] => Object.keys(levels).filter(key => key === family || key.startsWith(`${family}:`));

const wears = (player: Player, item: string): boolean => player.equipment.items.some(worn => worn?.itemId === findItem(item)?.gameId);

/**
 * Magic Dart takes Slayer 55 as well as Magic 50 (the RuneScape wiki of November 2007; the client's own spell button
 * asks for both), which wielding its staff asks for too: this is for a Slayer level that has fallen since.
 * UNVERIFIED (SV-3): the line, worded as the one for Magic. A film or recording of the refusal would settle it.
 */
const DART_SLAYER_LEVEL = 55;
setCastRule('magic-dart', (player, spell) =>
    spell.key === 'rs:magic_dart' && player.skills.slayer.level < DART_SLAYER_LEVEL
        ? ['Your Slayer level is not high enough for this spell.']
        : undefined,
);

/**
 * A dust devil at a player without a face mask (the OSRS wiki's numbers; no 2006 source gives any): every blow hits 16,
 * Attack, Strength, Ranged and Magic fall to nothing and Agility, Defence and Prayer to half, its dust (73) on them.
 */
const DUST_DEVILS = keysOf('rs:dust_devil');
const DUST = 73;
const DUST_DEVIL_HIT = 16;
const dustDevilTurn: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (!isPlayer(target) || wears(target, 'rs:face_mask')) {
        return;
    }
    replace(() => {
        const animation = npcAttacksOf(npc)[0]?.animation;
        if (animation !== undefined) npc.playAnimation(animation);
        // Its attack sound, as any swing of its plays it to the player it strikes
        playFightSound([target], npcSoundsOf(npc).attack);
        target.playGraphics({ id: DUST, height: 92 });
        queueHit(target, { source: npc, damage: DUST_DEVIL_HIT, kind: 'hit', combatType: 'ranged', delay: 0 });
        for (const skill of ['attack', 'strength', 'ranged', 'magic'] as const) setStat(target, skill, 0);
        for (const skill of ['agility', 'defence', 'prayer'] as const) drainCurrentStat(target, skill, 0, 50);
    });
};

/**
 * An aberrant specter at a player without a nose peg: as its goo flies the player blocks with their forearms (425) and,
 * that same tick, loses four fifths of Attack, Strength, Ranged and Magic and two fifths of Defence, Agility and
 * Prayer, rounded down, of their current levels (recorded once: r227, research/SLAYER-2006.md section 4). The goo then
 * goes through defence and protection prayers and hits up to 14, not 8 (the OSRS wiki; no 2006 source has numbers).
 */
const SPECTERS = keysOf('rs:aberrant_specter');
const FOREARM_BLOCK = 425;
const SPECTER_MAX_HIT = 14;
const SPECTER_USUAL_MAX_HIT = 8;
const unpegged = (attacker: Actor, defender: Actor): defender is Player =>
    isNpc(attacker) && SPECTERS.includes(attacker.key) && isPlayer(defender) && !wears(defender, 'rs:nose_peg');
const specterTurn: npcAttackActionHandler = ({ npc, target }) => {
    if (!unpegged(npc, target)) {
        return;
    }
    target.playAnimation(FOREARM_BLOCK);
    for (const skill of ['attack', 'strength', 'ranged', 'magic'] as const) drainCurrentStat(target, skill, 0, 80);
    for (const skill of ['defence', 'agility', 'prayer'] as const) drainCurrentStat(target, skill, 0, 40);
};
const specterThroughPrayer: combatModifierActionHandler = action => {
    if (!unpegged(action.attacker, action.defender)) {
        return;
    }
    if (action.stage === 'accuracy') {
        action.throughDefence = true;
    } else if (action.stage === 'maxHit') {
        action.multipliers.push(SPECTER_MAX_HIT / SPECTER_USUAL_MAX_HIT);
    }
};

/**
 * Turoth and kurask take harm only from a leaf-bladed spear, broad arrows or Magic Dart (the 2007 Knowledge Base; the
 * sword, battleaxe and broad bolts came later): any other blow does nothing, and no source has a message for it. Of
 * spells only Magic Dart, as LC 377 skill_slayer (#148) has it; another spell cast with the Slayer staff does nothing.
 */
const LEAF_BLADED = [...keysOf('rs:turoth'), ...keysOf('rs:kurask')];
export const leafBladed: combatModifierActionHandler = ({ attacker, defender, combatType, multipliers, spell }) => {
    if (!isPlayer(attacker) || !isNpc(defender) || !LEAF_BLADED.includes(defender.key)) {
        return;
    }
    const weapon = attacker.getEquippedItem('main_hand')?.itemId;
    const quiver = attacker.getEquippedItem('quiver')?.itemId;
    const allowed =
        (combatType === 'melee' && weapon === findItem('rs:leaf_bladed_spear')?.gameId) ||
        (combatType === 'ranged' && quiver === findItem('rs:broad_arrows')?.gameId) ||
        (combatType === 'magic' && spell === 'rs:magic_dart');
    if (!allowed) {
        multipliers.push(0);
    }
};

/**
 * A harpie bug swarm is harmed only by a player wearing a lit bug lantern, whatever they strike with (the OSRS wiki;
 * plans/server/review/combat-slayer-monsters.md SM-HARP-2): without it every blow does nothing. No message for such a
 * blow is recorded (a needs-source row), so none is sent; lighting the lantern is NS-19.
 *
 * UNVERIFIED (NS-18): that such a blow is silent is 2009scape's. A 2006 video of one struck without the lantern lit
 * would settle it.
 */
const HARPIE_SWARMS = keysOf('rs:harpie_bug_swarm');
export const lanternLit: combatModifierActionHandler = ({ attacker, defender, multipliers }) => {
    if (!isPlayer(attacker) || !isNpc(defender) || !HARPIE_SWARMS.includes(defender.key)) {
        return;
    }
    if (!wears(attacker, 'rs:lit_bug_lantern')) {
        multipliers.push(0);
    }
};

/**
 * A cave slime's blow poisons whether or not it does damage ("they poison regardless of whether they do damage or not",
 * the RS wiki of September 2007; SM-SLIME-2), the poison hitting 3 at most: a severity of 15.
 */
const CAVE_SLIMES = keysOf('rs:cave_slime');
const SLIME_POISON = 15;
const slimePoisons: combatHitActionHandler = ({ source, target }) => {
    if (source && isNpc(source) && CAVE_SLIMES.includes(source.key) && isPlayer(target)) {
        poison(target, SLIME_POISON);
    }
};

/**
 * Slayer monsters no blow kills, finished with an item once weak enough (LC 377 skill_slayer (#148): gargoyle.rs2,
 * rockslug.rs2, desert_lizard.rs2). A blow that would kill one leaves it standing at a hitpoint (a rockslug stops
 * fighting, too); the item used on it at that many hitpoints or fewer finishes it, and used earlier the player is told
 * so. Using it shows the same either way, and salt and icy water are used up either way.
 * - Gargoyle, the rock hammer at 8 or fewer: recorded (research: 68 smashes at 1 to 8 hitpoints, none at 9 or 10; as
 *   OSRS's gargoyle page and LC's gargoyle.rs2:8, against the 2007 wiki's 10). Recorded: the player pounds (401),
 *   without a sound (none in 642 smashes; LC has warhammer_crush), a tick later "The gargoyle cracks apart.", and a tick
 *   after that it turns into the broken gargoyle (1611), which dies with its own gargoyle_boom (1520, on the broken
 *   model's skeleton, not the whole gargoyle's) and is gone two ticks on (LC's 5): its config's death_ticks. The line too
 *   early was read in a film of 15 October 2006 (YouTube, 56Ruo2OXAy0).
 *   UNVERIFIED (SV-1): the two ticks are of smashes OSRS made by itself. A recording of a hammer used by hand would
 *   settle them.
 * - Rockslug, a bag of salt at 4 or fewer: the player sprinkles (1574) with the salt over them (327, at 92) and
 *   sprinkle_salt (2719).
 * - Zygomites, fungicide: the line and zygo_spray (1967), and the death a tick after (recorded three times on OSRS's
 *   ancient ones, 86, which spray themselves); by hand the player pumps (3331, by its name). A charge goes either way.
 * - Lizards, the ice cooler at 4 or fewer: recorded whole (OSRS 1788): the player throws (2779) with slayer_throwbucket
 *   (2716), the water splashes on the lizard (456), and it dies three ticks on.
 *
 * UNVERIFIED (CB-5): the salt's and the icy water's lines for a use too early are Lost City's and 2009scape's, with no
 * source named. A 2005-07 video would settle them.
 */
interface Finisher {
    // What it is finished with: one of these, a spray going down one charge a use to the last, which is empty
    item: string | string[];
    at: number;
    usedUp: boolean;
    tooEarly: string;
    finished: string;
    playerAnimation: number;
    sound?: number;
    playerGraphic?: { id: number; height: number };
    npcGraphic?: { id: number; height: number; delay: number };
    // What it turns into as it dies
    broken?: string;
    // Spared, it stops fighting
    standsDown?: boolean;
    // Ticks from the use to the line, and to its death
    says?: number;
    dies?: number;
}
/** Fungicide spray by what is left in it, full to empty. */
const SPRAYS = Array.from({ length: 11 }, (_, used) => `rs:fungicide_spray_${10 - used}`);
const CHARGED_SPRAYS = SPRAYS.filter(spray => spray !== 'rs:fungicide_spray_0');
const FINISHERS: [string[], Finisher][] = [
    [
        keysOf('rs:gargoyle'),
        {
            item: 'rs:rock_hammer',
            at: 8,
            usedUp: false,
            tooEarly: "The gargoyle isn't weak enough to be harmed by the hammer.",
            finished: 'The gargoyle cracks apart.',
            playerAnimation: 401,
            broken: 'rs:gargoyle:1611',
            says: 1,
            dies: 2,
        },
    ],
    [
        keysOf('rs:rockslug'),
        {
            item: 'rs:bag_of_salt',
            at: 4,
            usedUp: true,
            tooEarly: "The rockslug isn't weak enough to be affected by the salt.",
            finished: 'The rockslug shrivels up and dies.',
            playerAnimation: 1574,
            // UNVERIFIED (MT-64), heard in no recording and on no film: sprinkle_salt by Jagex's name for the sound alone.
            sound: 2719,
            playerGraphic: { id: 327, height: 92 },
            standsDown: true,
        },
    ],
    [
        [...keysOf('rs:desert_lizard'), ...keysOf('rs:small_lizard'), ...keysOf('rs:lizard')],
        {
            item: 'rs:ice_cooler',
            at: 4,
            usedUp: true,
            tooEarly: "The lizard isn't weak enough to be affected by the icy water.",
            finished: 'The lizard shudders and collapses from the freezing water.',
            playerAnimation: 2779,
            sound: 2716,
            npcGraphic: { id: 456, height: 0, delay: 1 },
            dies: 3,
        },
    ],
    [
        keysOf('rs:zygomite'),
        {
            item: CHARGED_SPRAYS,
            // UNVERIFIED (ZY-1): 8, the OSRS wiki's fungicide page; its zygomite page says under 8
            at: 8,
            usedUp: false,
            // UNVERIFIED (ZY-2): ours, no source: the salt's and the icy water's sentence, for a spray too early
            tooEarly: "The zygomite isn't weak enough to be affected by the fungicide.",
            finished: 'The Zygomite is covered in fungicide. It bubbles away to nothing!',
            playerAnimation: 3331,
            sound: 1967,
            dies: 1,
        },
    ],
];
const finisherOf = (npc: Npc): Finisher | undefined => FINISHERS.find(([keys]) => keys.includes(npc.key))?.[1];
// Those an item has been used on to finish them, and of them those whose time has come, which then may die
const finishing = new WeakSet<Npc>();
const finished = new WeakSet<Npc>();
export const standsAtAHitpoint: npcDefeatActionHandler = ({ npc, spare }) => {
    if (finished.has(npc)) {
        return;
    }
    spare();
    setHitpoints(npc, 1);
    if (finisherOf(npc)?.standsDown) {
        combatStateOf(npc).target = null;
    }
};
/** Does it these ticks from now, unless the NPC has left the world by then; at once without any. */
const after = (npc: Npc, ticks: number | undefined, act: () => void): void => {
    if (!ticks) {
        act();
        return;
    }
    npc.tickQueue.requestTicks({ ticks, type: QueueType.SOFT }).then(act, () => undefined);
};

/** Takes what the use costs: the item, or a charge of the spray. False when it is no longer there. */
const spend = (player: Player, finisher: Finisher, used: Item): boolean => {
    if (Array.isArray(finisher.item)) {
        const charge = SPRAYS.findIndex(key => findItem(key)?.gameId === used.itemId);
        const slot = player.inventory.findIndex(used.itemId);
        if (charge === -1 || slot === -1) {
            return false;
        }
        player.inventory.set(slot, { itemId: findItem(SPRAYS[charge + 1])!.gameId, amount: 1 });
        return true;
    }
    return !finisher.usedUp || takeOne(player, finisher.item);
};

export const finishWithItem: itemOnNpcActionHandler = ({ player, npc, item }) => {
    const finisher = finisherOf(npc);
    if (!finisher || finishing.has(npc) || !spend(player, finisher, item)) {
        return;
    }
    player.playAnimation(finisher.playerAnimation);
    if (finisher.sound !== undefined) player.playSound(finisher.sound);
    if (finisher.playerGraphic) player.playGraphics({ id: finisher.playerGraphic.id, delay: 0, height: finisher.playerGraphic.height });
    if (finisher.npcGraphic)
        npc.playGraphics({ id: finisher.npcGraphic.id, delay: finisher.npcGraphic.delay, height: finisher.npcGraphic.height });
    if (hitpointsOf(npc) > finisher.at) {
        player.sendMessage(finisher.tooEarly);
        return;
    }
    finishing.add(npc);
    after(npc, finisher.says, () => player.sendMessage(finisher.finished));
    after(npc, finisher.dies, () => {
        finished.add(npc);
        if (finisher.broken) {
            npc.changeType(finisher.broken);
        }
        void die(npc, player, { atOnce: true });
    });
};

/** A refill used on the spray fills it to ten, with zygo_reload (1964, by its name). */
const FUNGICIDE = 'rs:fungicide';
// UNVERIFIED (MT-64), heard in no recording and on no film: zygo_reload by Jagex's name for the sound alone.
const RELOAD_SOUND = 1964;
const refillSpray: itemOnItemActionHandler = ({ player, usedItem, usedWithItem }) => {
    const spray = [usedItem, usedWithItem].find(item => item.itemId !== findItem(FUNGICIDE)?.gameId);
    const slot = spray ? player.inventory.findIndex(spray.itemId) : -1;
    if (slot === -1 || player.removeFirstItem(FUNGICIDE) === -1) {
        return;
    }
    player.inventory.set(slot, { itemId: findItem(SPRAYS[0])!.gameId, amount: 1 });
    player.playSound(RELOAD_SOUND);
};

/**
 * A fever spider at a player without Slayer gloves: every bite takes an eighth of their Hitpoints level, rounded down,
 * whatever it rolled (recorded, OSRS 3034: 12 of 99; the RuneScape wiki of September 2007: 9, "regardless of what you
 * wear"). With them on it bites as any spider does (73 bites in 83, revision 227: 0 to 4, no disease). The disease it gives
 * without them is not built: the game has no disease yet.
 *
 * UNVERIFIED (CB-86): the eighth, one bite recorded after June 2025 alone (3034, revision 231). A film of 2006 of a bite without gloves, with
 * the player's Hitpoints level in view, would settle it.
 */
const FEVER_SPIDERS = keysOf('rs:fever_spider');
const feverTurn: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (!isPlayer(target) || wears(target, 'rs:slayer_gloves:6720')) {
        return;
    }
    replace(() => {
        const animation = npcAttacksOf(npc)[0]?.animation;
        if (animation !== undefined) npc.playAnimation(animation);
        playFightSound([target], npcSoundsOf(npc).attack);
        dealDamage(target, { damage: Math.floor(baseLevelOf(target, 'hitpoints') / 8), source: npc });
    });
};

/**
 * A cave horror's howl (4237, sound 497) at a player without a witchwood icon: a tenth of their Hitpoints level, always,
 * and nothing under Protect from Melee; it reaches every other player beside the horror as well (the OSRS wiki). How
 * often is recorded: without the icon 188 attacks of 190 were howls (OSRS 4053, 3279); with it 211 of 457 (75, 76), so
 * that then the howl is one of its attacks, half of them, and has to hit as a kick does: its config's. The next attack
 * comes four ticks on either way, and the harm in the tick of the howl. Whoever it hurts holds their head in that tick
 * (181 of the 183 howls that brought a hit: 1846, 4053, 3279); with the icon they cover their ears in place of a block (119 of
 * 126: 75, 76; the config's `target_animation`).
 *
 * UNVERIFIED (CB-94): that those beside the horror hold their heads as its target does: every recorder was the target. A
 * recording or a film of two players at one horror would settle it.
 */
const CAVE_HORRORS = keysOf('rs:cave_horror');
const HOWL = 4237;
const HOWL_SOUND = 497;
/** steam_head_play. */
const HOLDS_THEIR_HEAD = 2835;
const howlTurn: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (!isPlayer(target) || wears(target, 'rs:witchwood_icon')) {
        return;
    }
    replace(() => {
        npc.playAnimation(HOWL);
        const near = activeWorld
            .findNearbyPlayers(npc.position, 3, npc.instance.instanceId)
            .filter(player => player === target || (distanceToFootprint(player, npc) <= 1 && !wears(player, 'rs:witchwood_icon')));
        playFightSound(near, HOWL_SOUND);
        for (const player of near) {
            const damage = protectsFrom(player, 'melee') ? 0 : Math.floor(baseLevelOf(player, 'hitpoints') / 10);
            player.playAnimation(HOLDS_THEIR_HEAD);
            dealDamage(player, { damage, source: npc });
        }
    });
};

/**
 * A banshee, cockatrice or basilisk at a player without what protects them (LC 377 skill_slayer (#148): banshee.rs2,
 * cockatrice.rs2, basilisk.rs2): from up to 5 tiles, every 4 ticks, no roll. It hits the banshee's 6 and the
 * cockatrice's 11 (the OSRS wiki, which outranks LC's shares of base Hitpoints; plans/server/review/
 * combat-slayer-monsters.md SM-BAN-4, SM-COCK-4), the basilisk LC's 13% of base Hitpoints (its damage, and every drain
 * amount, still a needs-source row, F7 and F12), nothing under Protect from Melee, and drains a share of their current
 * levels, rounded down,
 * whether or not the prayer is up; the hit lands at once, not with the projectile. With the item it closes in and
 * strikes as any other (its melee, the wiki's). Its gaze is the magic attack in its config, the only one it uses at an
 * unprotected player and never at a protected one (an attack rule); the flight is LC's.
 *
 * UNVERIFIED (CB-4): the basilisk's 13%, every drain and the gaze's flight are Lost City 377's; it marks the flight
 * TODO. A recording, or a 2005-07 page with the numbers, would settle them.
 */
interface Gaze {
    protection: string;
    // A fixed hit, or a share of base Hitpoints
    damage: { fixed: number } | { percent: number };
    // Of current levels: Attack, Strength, Ranged and Magic; Defence and Prayer; Agility
    drains: { offence: number; defence: number; agility: number };
    sound: number;
    // On the player, as the banshee's screech makes their ears bleed (Jagex's name for it, and Lost City 377; in the seven recordings with
    // banshees everybody wears what protects them, and shows their own block)
    playerAnimation?: number;
}
const GAZE_TICKS = 4;
const GAZES: [string[], Gaze][] = [
    // The screech's sound is banshee_attack_normal (284), by Jagex's name (the review's SM-BAN-5)
    [
        keysOf('rs:banshee'),
        {
            protection: 'rs:ear_muffs',
            damage: { fixed: 6 },
            drains: { offence: 20, defence: 10, agility: 0 },
            // UNVERIFIED (MT-64), heard in no recording and on no film: banshee_attack_normal by Jagex's name for the sound alone.
            sound: 284,
            playerAnimation: 1572,
        },
    ],
    [
        keysOf('rs:cockatrice'),
        // UNVERIFIED (MT-64), heard in no recording and on no film: cockatrice_attack by Jagex's name for the sound alone.
        { protection: 'rs:mirror_shield', damage: { fixed: 11 }, drains: { offence: 40, defence: 20, agility: 20 }, sound: 363 },
    ],
    // basilisk_attack2, which LC plays for the gaze rather than its attack sound
    [
        keysOf('rs:basilisk'),
        { protection: 'rs:mirror_shield', damage: { percent: 13 }, drains: { offence: 60, defence: 30, agility: 30 }, sound: 288 },
    ],
];
const gazeOf = (npc: Npc): Gaze | undefined => GAZES.find(([keys]) => keys.includes(npc.key))?.[1];
const unprotected = (target: Actor, gaze: Gaze): target is Player => isPlayer(target) && !wears(target, gaze.protection);

// At a player without the item only its gaze, at one with it only its melee
setNpcAttackRule('slayer_gaze', (npc, target, attack) => {
    const gaze = gazeOf(npc);
    if (!gaze || !isPlayer(target)) {
        return true;
    }
    return (attack.type === 'magic') === unprotected(target, gaze);
});

/**
 * A cockatrice turns on a player without a mirror shield as soon as they set out to attack it from within 10 tiles,
 * before any blow (the OSRS wiki, which calls it the cockatrice's alone).
 * UNVERIFIED (SV-2): that it did so in 2006, of which no source speaks. A film of a player walking up to one without the
 * shield would settle it.
 */
const COCKATRICES = keysOf('rs:cockatrice');
const SEES_ATTACKER_WITHIN = 10;
onFightStart('cockatrice', (attacker, target) => {
    if (!isPlayer(attacker) || !isNpc(target) || !COCKATRICES.includes(target.key) || wears(attacker, 'rs:mirror_shield')) {
        return;
    }
    if (!target.interaction.active && distanceToFootprint(attacker, target) <= SEES_ATTACKER_WITHIN) {
        target.haltRandomMovement();
        startCombat(target, attacker, npcStrategy(target));
    }
});

const gazeTurn: npcAttackActionHandler = ({ npc, target, replace }) => {
    const gaze = gazeOf(npc);
    if (!gaze || !unprotected(target, gaze)) {
        return;
    }
    const attack = npcAttacksOf(npc).find(each => each.type === 'magic');
    replace(
        () => {
            if (attack?.animation !== undefined) npc.playAnimation(attack.animation);
            if (gaze.playerAnimation !== undefined) target.playAnimation(gaze.playerAnimation);
            if (attack?.projectile?.travel !== undefined && attack.projectile.profile) {
                fireProjectile(npc, target, attack.projectile.travel, flightDistance(npc, target), attack.projectile.profile);
            }
            npc.playSound(gaze.sound);
            const hits =
                'fixed' in gaze.damage ? gaze.damage.fixed : Math.floor((baseLevelOf(target, 'hitpoints') * gaze.damage.percent) / 100);
            const damage = protectsFrom(target, 'melee') ? 0 : hits;
            for (const skill of ['attack', 'strength', 'ranged', 'magic'] as const) drainCurrentStat(target, skill, 0, gaze.drains.offence);
            for (const skill of ['defence', 'prayer'] as const) drainCurrentStat(target, skill, 0, gaze.drains.defence);
            if (gaze.drains.agility > 0) drainCurrentStat(target, 'agility', 0, gaze.drains.agility);
            dealDamage(target, { damage, source: npc });
        },
        { speed: GAZE_TICKS },
    );
};

/**
 * An abyssal demon struck (LC 377 skill_slayer (#148), abyssal_demon.rs2): each hit that lands and leaves it standing,
 * nothing included, may teleport it, one time in six, to a free tile beside the player; failing that, one time in
 * three, the player to a free tile beside it. Recorded (OSRS 415): the tick after the hit its teleport graphic (409) comes
 * up on the demon with grim_reaper_appear (2398), and a tick later it stands beside the player with the graphic again;
 * a player is moved the tick after the hit, with the graphic and no sound (332 of 333). Its own sequence for it,
 * abyssal_teleport (1535), is of another skeleton than our demon's.
 */
const ABYSSAL_DEMONS = keysOf('rs:abyssal_demon');
const DEMON_TELEPORT = 409;
const DEMON_TELEPORT_SOUND = 2398;
const abyssalTeleport: combatHitActionHandler = ({ source, target }) => {
    if (!isNpc(target) || !source || !isPlayer(source) || isDying(target) || hitpointsOf(target) <= 0) {
        return;
    }
    if (random() < 1 / 6) {
        after(target, 1, () => void teleportDemon(target, source));
    } else if (random() < 1 / 3) {
        after(target, 1, () => teleportStruck(source, target));
    }
};

/** Whether the two are still at it: neither dying nor gone, and in the same place. */
const stillFacing = (demon: Npc, player: Player): boolean =>
    demon.exists &&
    !isDying(demon) &&
    !isDying(player) &&
    player.instance === demon.instance &&
    player.position.level === demon.position.level;

const teleportDemon = async (demon: Npc, player: Player): Promise<void> => {
    if (!stillFacing(demon, player)) return;
    demon.playGraphics({ id: DEMON_TELEPORT, delay: 0, height: 0 });
    player.playSound(DEMON_TELEPORT_SOUND);
    try {
        await demon.delayManager.scriptDelay(1);
    } catch {
        return;
    }
    const to = stillFacing(demon, player) ? freeTileAround(demon, player.position, 1, 1) : null;
    if (!to) return;
    demon.teleport(to);
    demon.playGraphics({ id: DEMON_TELEPORT, delay: 0, height: 0 });
};

const teleportStruck = (player: Player, demon: Npc): void => {
    const to = stillFacing(demon, player) ? freeTileAround(player, demon.position, 1, 1) : null;
    if (!to) return;
    player.playGraphics({ id: DEMON_TELEPORT, delay: 0, height: 0 });
    player.teleport(to);
};

/**
 * A nechryael's turn (LC 377 skill_slayer (#148), necharyael.rs2): one time in five it summons a death spawn rather than
 * striking. It raises its arms (1529) with undead_appear (23 of 23 recorded at the recorder), and the spawn rises through its portal (333, at 92) on a free tile one or two from it that isn't the player's, sets upon the
 * player, and is gone after 100 ticks. Its next turn comes four ticks on. It has two at most ("up to two", the RuneScape
 * wiki of November 2007), and strikes instead while they last.
 * UNVERIFIED (MR-7): the odds: 151 calls in the 791 turns until a nechryael's first, by two recordings of OSRS that agree (90, revision 227,
 * a league's world, 114 of 577; 4092, revision 237, 36 of 213). Lost City's note has "18 times in 300 testing on OSRS". A film would settle them.
 */
const NECHRYAELS = keysOf('rs:nechryael');
const SUMMON_CHANCE = 1 / 5;
const BRING_DEAD = 1529;
const DEAD_APPEAR = 2418;
const SPAWN = 'rs:death_spawn';
const SPAWN_PORTAL = 333;
const SPAWN_LIFE_TICKS = 100;
const SUMMON_TICKS = 4;
const SPAWNS_AT_MOST = 2;
const spawnsOf = new WeakMap<Npc, Npc[]>();
const spawnsOut = (nechryael: Npc): Npc[] => (spawnsOf.get(nechryael) ?? []).filter(spawn => spawn.exists && !isDying(spawn));
const nechryaelTurn: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (!isPlayer(target) || random() >= SUMMON_CHANCE || spawnsOut(npc).length >= SPAWNS_AT_MOST) {
        return;
    }
    replace(
        async () => {
            let at: Position | null = null;
            for (let i = 0; i < 10 && (!at || at.equals(target.position)); i++) {
                at = freeTileAround(npc, npc.position, 1, 2);
            }
            npc.playAnimation(BRING_DEAD);
            playFightSound([target], DEAD_APPEAR);
            if (!at || at.equals(target.position)) return;
            const spawn = await activeWorld.spawnNpc(SPAWN, at, 'SOUTH', 0, npc.instance, { respawn: false });
            if (!spawn) return;
            spawnsOf.set(npc, [...spawnsOut(npc), spawn]);
            npc.instance.playGraphic(at.copy(), SPAWN_PORTAL, 92);
            turnOn(spawn, target);
            void spawn.tickQueue.requestTicks({ ticks: SPAWN_LIFE_TICKS }).then(
                () => spawn.exists && spawn.despawn(),
                () => undefined,
            );
        },
        { speed: SUMMON_TICKS },
    );
};

/**
 * A skeletal wyvern's icy breath, recorded 17 times on OSRS (465) at a player beside it and never farther: 2988 with
 * 501 on the wyvern and 502 on the player that same tick, the damage a tick later, about as often as its bite, its tail
 * or its iceball. It takes up to 10 behind an elemental or a mind shield (recorded, evenly 0 to 10), 20 under Protect
 * from Magic; an anti-dragon shield or a potion does nothing (the OSRS wiki). Protect from Melee stops the damage, as it
 * did, wrongly, until 3 July 2007. Four of the 17 left the player unable to swing, shield and all; nobody in that
 * recording tried to walk. OSRS's later wyverns, with the same graphics, show the whole hold (91): from the tick after
 * the breath, eleven ticks without a step or a swing, the first of each twelve ticks after it.
 *
 * UNVERIFIED (WY-1): one breath in four holds, from those four, and that this wyvern's hold is on walking too, seen only
 * on the later ones; its lines are theirs, and the King Black Dragon's on film (frozen.ts). UNVERIFIED (WY-2): 54 at most without protection,
 * 2009scape's; the wiki says "50+". UNVERIFIED (WY-3): its sound, the iceball's, which is recorded. A recording of a
 * wyvern breathing on the player who records would settle the first and the last.
 */
const WYVERNS = keysOf('rs:skeletal_wyvern');
const ICY_BREATH = 2988;
const BREATH_GRAPHIC = { id: 501, delay: 1, height: 45 };
const BREATH_IMPACT = { id: 502, delay: 1, height: 0 };
const BREATH_SOUND = 586;
const BREATH_CHANCE = 1 / 4;
const HOLD_CHANCE = 1 / 4;
/** To the first step and swing after: the tick of the breath and eleven more. */
const HOLD_TICKS = 12;
const ICE_SHIELDS = ['rs:elemental_shield', 'rs:mind_shield'];
export const icyBreathMaxHit = (player: Player): number => {
    if (protectsFrom(player, 'melee')) {
        return 0;
    }
    if (ICE_SHIELDS.some(shield => wears(player, shield))) {
        return 10;
    }
    return protectsFrom(player, 'magic') ? 20 : 54;
};
const wyvernTurn: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (!isPlayer(target) || distanceToFootprint(target, npc) > 1 || random() >= BREATH_CHANCE) {
        return;
    }
    replace(() => {
        npc.playAnimation(ICY_BREATH);
        npc.playGraphics(BREATH_GRAPHIC);
        target.playGraphics(BREATH_IMPACT);
        playFightSound([target], BREATH_SOUND);
        const damage = randomBetween(0, icyBreathMaxHit(target));
        const holds = random() < HOLD_CHANCE;
        queueHit(target, {
            source: npc,
            damage,
            kind: damage > 0 ? 'hit' : 'miss',
            delay: 1,
            // Told a tick after the breath (cap91)
            landed: () => void (holds && target.sendMessage(FROZEN)),
        });
        if (holds) {
            // Held, a player neither walks nor strikes, but may eat
            target.freeze(HOLD_TICKS, STILL_FROZEN);
            const state = combatStateOf(target);
            state.nextAttackTick = Math.max(state.nextAttackTick, target.tickQueue.currentTick + HOLD_TICKS);
        }
    });
};

/**
 * A killerwatt at a player without insulated boots (needed "to fight them", the RS wiki of 2007): either of its attacks
 * may hit 15 (the OSRS wiki; 8 its bolt and 6 its blow otherwise), and one that harms them shocks them.
 *
 * UNVERIFIED (KW-2): the shock's look and sound go by Jagex's names (human_killerwatt_electricshock 3170,
 * skeleton_killerwatt_electricshock 560, killerwatt_electrocutes 577), and that both attacks give it; 2009scape has the
 * bolt alone. UNVERIFIED (KW-3): its bolt flies as Wind Strike (91, 92), 2009scape's word alone: no graphic in the 435 cache
 * is named for a killerwatt's bolt. No recording has one fighting; a recording or a video of one would settle both.
 */
const KILLERWATTS = keysOf('rs:killerwatt');
const SHOCKED_MAX_HIT = 15;
const SHOCK = 560;
const SHOCKED = 3170;
const SHOCK_SOUND = 577;
const bootless = (npc: Actor, player: Actor): player is Player =>
    isNpc(npc) && KILLERWATTS.includes(npc.key) && isPlayer(player) && !wears(player, 'rs:insulated_boots');
const killerwattUnbooted: combatModifierActionHandler = ({ attacker, defender, combatType, multipliers }) => {
    if (bootless(attacker, defender)) {
        const attack = npcAttacksOf(attacker as Npc).find(each => (combatType === 'melee') === (each.type === 'melee'));
        if (attack?.maxHit) multipliers.push(SHOCKED_MAX_HIT / attack.maxHit);
    }
};
const killerwattShock: combatHitActionHandler = ({ hit, source, target }) => {
    if (hit.damage > 0 && source && bootless(source, target)) {
        target.playAnimation(SHOCKED);
        target.playGraphics({ id: SHOCK, delay: 0, height: 0 });
        target.playSound(SHOCK_SOUND);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:slayer',
    hooks: [
        { type: 'npc_attack', npcs: GAZES.flatMap(([keys]) => keys), handler: gazeTurn },
        { type: 'npc_attack', npcs: NECHRYAELS, handler: nechryaelTurn },
        { type: 'combat_hit', targets: 'npc', npcs: ABYSSAL_DEMONS, handler: abyssalTeleport },
        { type: 'npc_attack', npcs: DUST_DEVILS, handler: dustDevilTurn },
        { type: 'npc_attack', npcs: FEVER_SPIDERS, handler: feverTurn },
        { type: 'npc_attack', npcs: CAVE_HORRORS, handler: howlTurn },
        { type: 'npc_attack', npcs: WYVERNS, handler: wyvernTurn },
        {
            type: 'item_on_item',
            items: SPRAYS.slice(1).map(spray => ({ item1: FUNGICIDE, item2: spray })),
            handler: refillSpray,
        },
        { type: 'npc_attack', npcs: SPECTERS, handler: specterTurn },
        { type: 'combat_modifier', stages: ['accuracy', 'maxHit'], combatTypes: 'magic', handler: specterThroughPrayer },
        { type: 'combat_modifier', stages: 'damage', handler: leafBladed },
        { type: 'combat_modifier', stages: 'damage', handler: lanternLit },
        { type: 'combat_modifier', stages: 'maxHit', handler: killerwattUnbooted },
        { type: 'combat_hit', sources: 'npc', targets: 'player', npcs: KILLERWATTS, handler: killerwattShock },
        { type: 'combat_hit', sources: 'npc', targets: 'player', npcs: CAVE_SLIMES, handler: slimePoisons },
        ...FINISHERS.flatMap(([keys, finisher]): PluginHook[] => [
            { type: 'npc_defeat', npcs: keys, handler: standsAtAHitpoint },
            { type: 'item_on_npc', npcs: keys, itemIds: finisher.item, walkTo: true, handler: finishWithItem },
        ]),
    ],
};

export default plugin;
