import { gameId } from '@engine/config/config-handler';
import { randomBetween } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { blockAnimationFor } from '@plugins/combat/core/attack-styles';
import { combatStateOf, inCombat } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { npcAttacksOf } from '@plugins/combat/core/npc-attacks';
import { npcDetailsOf } from '@plugins/combat/core/npc-details';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import * as data from '../../../../data/config/thieving.json';

/**
 * Thieving's shared parts (data/config/thieving.json, from Lost City 377's 2004 scripts): whose pockets there are,
 * the rolls, the loot and the stun. Content with its own NPCs (the Falador guards) uses these for the roll and the
 * reward and keeps its own way of being caught.
 */

export type Pocket = (typeof data.pickpocket)[number] & {
    /** What its loot is rolled out of when it holds one thing of many (seeds), rather than each row by itself. */
    oneOf?: number;
};
export type Loot = { item: string; min: number; max: number; weight: number; message?: string };

export const Seq = { PICKPOCKET: 881, STEAL: 832, SEARCH_CHEST: 537, OPEN_CHEST: 536 };
export const STUNNED_GRAPHIC = { id: 245, height: 124 };
export const ThievingSound = {
    PICK: 'rs:sound/pick',
    STUNNED: 'rs:sound/stunned',
    LOCKED: 'rs:sound/locked',
    LEVER: 'rs:sound/lever',
    CHEST_OPEN: 'rs:sound/chest_open',
};

const pockets = new Map<string, Pocket>(data.pickpocket.flatMap(pocket => pocket.npcs.map(npc => [npc, pocket] as const)));

/** The pocket an NPC has, or none. */
export const pocketOf = (npcKey: string): Pocket | undefined => pockets.get(npcKey);

export const thievingLevel = (player: Player): number => player.skills.getLevel('thieving');

/** Whether the hand comes out with something (2004Scape's stat_random on the pocket's chance). */
export const pickpocketSucceeds = (player: Player, pocket: Pocket): boolean => statRandom(thievingLevel(player), pocket.low, pocket.high);

/**
 * 2004Scape's *_check_for_reward: from the last row up, each row rolled out of what is left of the total, so the
 * rare rows go first and a roll can pay more than one row.
 */
export const rollEach = (player: Player, loot: Loot[], total = 128): void => {
    let left = total;
    for (let row = loot.length - 1; row >= 0; row--) {
        const { item, min, max, weight } = loot[row];
        const roll = randomBetween(0, left - 1);
        left -= weight;
        if (roll >= left) {
            giveOrDrop(player, { itemId: gameId(item), amount: randomBetween(min, max) });
        }
    }
};

/** The same, stopping at the first row paid, as a stall pays one thing: that row. */
export const rollOne = <L extends Loot>(loot: L[], total: number): L | null => {
    let left = total;
    for (let row = loot.length - 1; row >= 0; row--) {
        const roll = randomBetween(0, left - 1);
        left -= loot[row].weight;
        if (roll >= left) {
            return loot[row];
        }
    }
    return null;
};

/** A picked pocket: its loot, the animation, the XP and the message, and what was stolen from one that holds one thing of many. */
export const robPocket = (player: Player, pocket: Pocket): void => {
    let stolen: string | undefined;
    if (pocket.oneOf) {
        const found = rollOne(pocket.loot as Loot[], pocket.oneOf);
        if (found) {
            const amount = randomBetween(found.min, found.max);
            giveOrDrop(player, { itemId: gameId(found.item), amount });
            // Only the seeds' words are known (on film); a bandit's things have none
            if (found.message) {
                stolen = `You steal ${amount} ${found.message}${amount === 1 ? '' : 's'}.`;
            }
        }
    } else {
        rollEach(player, pocket.loot);
    }
    player.playAnimation(Seq.PICKPOCKET);
    player.skills.addExp('thieving', pocket.xp);
    player.playSound(ThievingSound.PICK);
    player.sendMessage(`You pick the ${pocket.pocket}.`);
    if (stolen) {
        player.sendMessage(stolen);
    }
};

/** Whether the player has fought too lately to pickpocket (2004Scape: within eight ticks of combat). */
export const fightingTooLately = (player: Player): boolean => inCombat(player);

const stunnedUntil = new WeakMap<Player, number>();

/** Whether the player is still too stunned to try a pocket. */
export const isStunned = (player: Player): boolean => (stunnedUntil.get(player) ?? Number.NEGATIVE_INFINITY) > player.tickQueue.currentTick;

/**
 * Holds the player where they are, seeing birds, for a stun's ticks. The next pocket can be tried a tick before the next step,
 * as recorded (DelayManager.holdsFeet); a fight waits for the whole of it (Lost City 377's %action_delay). Trying to walk says
 * so, once a tick however often they click (Lost City's movecheck.rs2; recorded, OSRS cap3275 t10666).
 */
export const holdStunned = (player: Player, ticks: number): void => {
    const now = player.tickQueue.currentTick;
    stunnedUntil.set(player, now + ticks - 1);
    const combat = combatStateOf(player);
    combat.nextAttackTick = Math.max(combat.nextAttackTick, now + ticks);
    let said = Number.NEGATIVE_INFINITY;
    player.walkTrigger = () => {
        const tick = player.tickQueue.currentTick;
        if (player.delayManager.holdsFeet() && tick > said) {
            said = tick;
            player.sendMessage("You're stunned!");
        }
    };
    void player.delayManager.applyStun(ticks);
};

/**
 * human_unarmedpunch, which Lost City gives whoever has no attack animation of their own: the Master Farmers.
 * UNVERIFIED (MR-23): the one recorded (OSRS #1098), in a land of later years, strikes with 428. A recording of Draynor's would settle it.
 */
const PUNCH = 422;

/** The animation an NPC strikes with in a fight, as they strike a thief. */
const swingOf = (npc: Npc): number => {
    const inFight = npcDetailsOf(npc)?.combatAnimations?.attack;
    return npcAttacksOf(npc)[0]?.animation ?? (Array.isArray(inFight) ? inFight[0] : inFight) ?? PUNCH;
};

/**
 * The script's `p_delay`: it goes on this many ticks later, and until then the thief can neither walk off nor start again.
 */
export const hold = (player: Player, ticks: number): Promise<void> => player.delayManager.scriptDelay(ticks - 1);

/**
 * Caught: the NPC rounds on the thief, the birds go round, the hit lands and the player can do nothing for the
 * pocket's stun (2004Scape's fail_pick_pocket). Resolves when the hit has landed. `quiet` leaves the NPC's own words to the
 * content; `blow` is what the player is told as the birds appear.
 */
export const stun = async (
    player: Player,
    npc: Npc,
    pocket: Pocket,
    { quiet = false, blow }: { quiet?: boolean; blow?: string } = {},
): Promise<void> => {
    // Content with its own lines for being caught has the NPC say those instead
    if (!quiet) {
        npc.say("What do you think you're doing?");
        npc.face(player, false);
    }
    player.sendMessage(`You fail to pick the ${pocket.pocket}.`);
    await hold(player, 1);
    if (blow) {
        player.sendMessage(blow);
    }
    player.playGraphics(STUNNED_GRAPHIC);
    player.playAnimation(blockAnimationFor(player));
    npc.playAnimation(swingOf(npc));
    // The stun alone: in 229 recorded catches, by men, women, a guard and others (OSRS #1098, #1102, #1718, #3275), the NPC
    // swings and is not heard. Lost City's thieving.rs2 plays its attack sound too
    player.playSound(ThievingSound.STUNNED);
    await hold(player, 1);
    // With the line, in 267 of 267 recorded catches
    dealDamage(player, { damage: pocket.stunDamage, atOnce: true });
    player.sendMessage("You've been stunned!");
    holdStunned(player, pocket.stunTicks);
};

/** A message box, as 2004Scape's ~mesbox. */
export const mesbox = (player: Player, text: string): void => {
    void player.sendMessage(text, true);
};
