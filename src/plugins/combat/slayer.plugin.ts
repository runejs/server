import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import table from '../../../data/config/slayer.json';
import { setAttackRule } from './core/attack-rules';
import { hitpointsOf, setHitpoints } from './core/combat-state';
import { die } from './core/death';
import { drainCurrentStat, setStat } from './core/effects';
import { queueHit } from './core/hits';
import { npcAttacksOf } from './core/npc-attacks';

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
    // Recorded (OSRS, 3014), sent as the attack is chosen; no 2006 source quotes it, and OSRS's 2007 base has no change
    return 'You need a higher Slayer level to know how to wound this monster.';
});

/** Our keys of a slayer monster, by the key its family takes (`rs:dust_devil`, and `rs:dust_devil:1234`). */
const keysOf = (family: string): string[] => Object.keys(levels).filter(key => key === family || key.startsWith(`${family}:`));

const wears = (player: Player, item: string): boolean => player.equipment.items.some(worn => worn?.itemId === findItem(item)?.gameId);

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
 * sword, battleaxe and broad bolts came later): any other blow does nothing, and no source has a message for it.
 * Magic Dart needs the Slayer staff, so a spell counts with the staff wielded (another spell cast with it slips by).
 */
const LEAF_BLADED = [...keysOf('rs:turoth'), ...keysOf('rs:kurask')];
export const leafBladed: combatModifierActionHandler = ({ attacker, defender, combatType, multipliers }) => {
    if (!isPlayer(attacker) || !isNpc(defender) || !LEAF_BLADED.includes(defender.key)) {
        return;
    }
    const weapon = attacker.getEquippedItem('main_hand')?.itemId;
    const quiver = attacker.getEquippedItem('quiver')?.itemId;
    const allowed =
        (combatType === 'melee' && weapon === findItem('rs:leaf_bladed_spear')?.gameId) ||
        (combatType === 'ranged' && quiver === findItem('rs:broad_arrows')?.gameId) ||
        (combatType === 'magic' && weapon === findItem('rs:slayer_staff')?.gameId);
    if (!allowed) {
        multipliers.push(0);
    }
};

/**
 * A gargoyle never dies to a blow: it stays standing at a hitpoint, and is finished with the rock hammer at 10 or
 * fewer (the 2007 wiki and OSRS's rock hammer page; OSRS's gargoyle page says 8). Recorded: "The gargoyle cracks
 * apart." (OSRS, 499 times), with 1520; too early, 2009scape's line (community).
 */
const GARGOYLES = keysOf('rs:gargoyle');
const HAMMER_AT = 10;
const CRACK_APART = 1520;
// Gargoyles the rock hammer has finished, which then may die
const hammered = new WeakSet<Npc>();
export const gargoyleStands: npcDefeatActionHandler = ({ npc, spare }) => {
    if (hammered.has(npc)) {
        return;
    }
    spare();
    setHitpoints(npc, 1);
};
export const rockHammer: itemOnNpcActionHandler = ({ player, npc }) => {
    if (hitpointsOf(npc) > HAMMER_AT) {
        player.sendMessage("The gargoyle isn't weak enough to be harmed by the hammer.");
        return;
    }
    player.sendMessage('The gargoyle cracks apart.');
    hammered.add(npc);
    npc.playAnimation(CRACK_APART);
    void die(npc, player);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:slayer',
    hooks: [
        { type: 'npc_attack', npcs: DUST_DEVILS, handler: dustDevilTurn },
        { type: 'npc_attack', npcs: SPECTERS, handler: specterTurn },
        { type: 'combat_modifier', stages: ['accuracy', 'maxHit'], combatTypes: 'magic', handler: specterThroughPrayer },
        { type: 'combat_modifier', stages: 'damage', handler: leafBladed },
        { type: 'npc_defeat', npcs: GARGOYLES, handler: gargoyleStands },
        { type: 'item_on_npc', npcs: GARGOYLES, itemIds: 'rs:rock_hammer', walkTo: true, handler: rockHammer },
    ],
};

export default plugin;
