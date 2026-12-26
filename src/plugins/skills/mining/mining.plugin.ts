import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { QueueType, turnClock } from '@engine/world/actor/tick-queue';
import { objectStillThere } from '@engine/world/map/object-presence';
import { playersOnline, respawnTicks } from '@engine/world/skill-util/respawn';
import { showStage, stageStillThere } from '@plugins/objects/staged-object';
import type { LandscapeObject } from '@runejs/filestore';
import { FULL_PACK_SOUND } from '../full-pack';
import { rollForGem, rollGemRock, rollGemRockGem, rollMiningGem, rollOre } from './chance';
import { MINING_MESSAGES, MINING_SOUNDS } from './mining.constants';
import { type Pickaxe, bestPickaxe } from './pickaxes';
import { PERFECT_GOLD_ORE, PURE_ESSENCE, type Rock, emptyRockIds, inCrestMine, rockFor, rockIds } from './rocks';

/**
 * Mining, after Lost City 377's `skill_mining/scripts/mining.rs2` (2004 behaviour), with OSRS's wording where the two
 * differ. Clicking "Mine" runs `mining_firstswing` and then `mining_continue` once a tick until the ore comes, the
 * inventory fills or the player does something else.
 *
 * Not built, awaiting a source (see the mining review's NEEDS-SOURCE list):
 * - NS-MN-7: the stall after an ore. Lost City holds the player a tick (`p_delay(0)`) after ore from a normal rock,
 *   citing a 2022 OSRS update; whether 2006 had it, or a random one, is unknown.
 * - NS-MN-8: the mining random events (pickaxe head flying off, exploding gas, rock golem) that Lost City jumps to
 *   from `mining_firstswing`.
 * - NS-MN-9: faster respawns inside the Mining Guild.
 */

/**
 * Lost City's `%action_delay`: the world tick of the player's next roll. It outlives one rock, so a player who moves to
 * the next rock before the roll comes keeps the swing they were in.
 */
const nextRoll = new WeakMap<Player, number>();

const CHARGED_GLORIES = [1, 2, 3, 4].map(charges => gameId(`rs:amulet_of_glory:charged_${charges}`));

/**
 * A charged amulet of glory worn (Lost City's `category_557`, `amulet_of_glory_1` to `_4`), on a members' world. This
 * server has no free world, so `map_members` is always true.
 */
const wearsChargedGlory = (player: Player): boolean => {
    const neck = player.getEquippedItem('neck');
    return !!neck && CHARGED_GLORIES.includes(neck.itemId);
};

/** A check failed: the animation stops, and a mesbox says why. */
const refuse = (player: Player, message: string): null => {
    player.stopAnimation();
    void player.sendMessage(message, true);
    return null;
};

/**
 * The checks Lost City runs before every swing, in its order: room for the ore, the level, a pickaxe. The pickaxe is
 * looked for afresh each time, so one wielded or put away between swings counts from the next.
 */
const readyToSwing = (player: Player, rock: Rock): Pickaxe | null => {
    if (!player.inventory.hasSpace()) {
        player.playSound(FULL_PACK_SOUND);
        return refuse(player, MINING_MESSAGES.inventoryFull(rock));
    }
    if (player.skills.getLevel(Skill.MINING) < rock.level) {
        return refuse(player, MINING_MESSAGES.level(rock));
    }
    return bestPickaxe(player) ?? refuse(player, MINING_MESSAGES.NO_PICKAXE);
};

/** Not emptied, by this player or another, nor with a piece fewer or whole again since. */
const rockStillThere = (player: Player, rock: LandscapeObject): boolean =>
    objectStillThere(player, rock) && stageStillThere(player.instance, rock);

/** The rock empties for its respawn time, shorter on a busy world. */
const empty = (player: Player, object: LandscapeObject, rock: Rock): void => {
    const emptied = rock.objects.get(object.objectId);
    const wholeAfter = rock.wholeAfter?.get(object.objectId);
    if (emptied && wholeAfter !== undefined) {
        void showStage(player.instance, object, emptied, wholeAfter);
    } else if (emptied !== undefined && emptied !== null) {
        void player.instance.replaceGameObject(emptied, object, respawnTicks(rock.respawn, playersOnline()));
    }
};

/** What happens on the tick a roll is due: true when the mining is over with it. */
export type Roll = (player: Player, object: LandscapeObject, rock: Rock) => boolean;

/**
 * A roll is due: Lost City's `get_ore_*` labels. True when the ore came and the action is over.
 */
const roll: Roll = (player, object, rock) => {
    const level = player.skills.getLevel(Skill.MINING);

    if (rock.kind === 'essence') {
        // Every roll yields and the rock stays. NEEDS-SOURCE (NS-MN-3): Lost City sends no line here, noting "You
        // manage to mine an unbound rune stone." was probably removed with the law altar; none is sent
        const pure = player.skills.getLevel(Skill.MINING, true) >= PURE_ESSENCE.level;
        player.giveItem(pure ? PURE_ESSENCE.item : (rock.ore as string));
        player.skills.addExp(Skill.MINING, rock.experience);
        return false;
    }

    if (rock.kind === 'gem') {
        if (!rollGemRock(rock, level, wearsChargedGlory(player))) {
            return false;
        }
        empty(player, object, rock);
        player.playSound(MINING_SOUNDS.GEM);
        player.stopAnimation();
        const gem = rollGemRockGem();
        player.giveItem(gem.item);
        player.skills.addExp(Skill.MINING, rock.experience);
        player.sendMessage(gem.message);
        return true;
    }

    if (rollForGem(wearsChargedGlory(player))) {
        // The gem roll takes the place of the ore roll: no experience, and the rock stays
        const gem = rollMiningGem();
        if (gem) {
            player.giveItem(gem.item);
            player.sendMessage(gem.message);
        }
        return false;
    }

    const piece = [rock, ...(rock.smaller ?? [])].find(each => rollOre(each, level));
    if (!piece) {
        return false;
    }
    empty(player, object, rock);
    player.playSound(MINING_SOUNDS.ORE);
    player.stopAnimation();
    const ore = rock.oreName === 'gold' && inCrestMine(player.position) ? PERFECT_GOLD_ORE : (piece.ore as string);
    player.giveItem(ore);
    player.skills.addExp(Skill.MINING, piece.experience);
    player.sendMessage(MINING_MESSAGES.ore(rock));
    return true;
};

/** A tick on, or when a level's box has been read, whether the mining still goes: the next roll is then a full turn on (QueueType.BATCH). */
const nextTick = async (player: Player): Promise<boolean> => {
    try {
        await player.tickQueue.requestTicks({ ticks: 1, type: QueueType.BATCH });
        return true;
    } catch {
        return false;
    }
};

/**
 * Lost City's `mining_firstswing`. With no roll pending, it sets the next roll a pickaxe's `ticksPerRoll - 1` ticks on
 * and comes back the next tick (`p_oploc(1)`), checking everything again; then the pick swings with its line. So the
 * first swing is a tick after the op, and the first roll `ticksPerRoll - 1` ticks after it (bronze 7, rune 2).
 *
 * @returns Whether mining goes on.
 */
const firstSwing = async (player: Player, object: LandscapeObject, rock: Rock, atRoll: Roll): Promise<boolean> => {
    for (;;) {
        const pickaxe = readyToSwing(player, rock);
        if (!pickaxe || (atRoll === roll && skillTurnTaken(player, { work: 'mining', object }))) {
            return false;
        }
        const now = turnClock.tick;
        const due = nextRoll.get(player) ?? Number.NEGATIVE_INFINITY;
        if (due < now) {
            nextRoll.set(player, now + pickaxe.ticksPerRoll - 1);
            if (!(await nextTick(player)) || !rockStillThere(player, object)) {
                return false;
            }
            continue;
        }
        player.playAnimation(pickaxe.animation);
        player.sendMessage(MINING_MESSAGES.SWING);
        return !(due === now && atRoll(player, object, rock));
    }
};

/**
 * Lost City's `mining_continue`, once a tick: the checks, the pick's sound, and on the roll's tick the animation again
 * and the roll. The tick after a roll sets the next one, so rolls come `ticksPerRoll` apart.
 */
const keepMining = async (player: Player, object: LandscapeObject, rock: Rock, atRoll: Roll): Promise<void> => {
    while ((await nextTick(player)) && rockStillThere(player, object)) {
        const pickaxe = readyToSwing(player, rock);
        if (!pickaxe) {
            return;
        }
        player.playSound(MINING_SOUNDS.SWING);
        const now = turnClock.tick;
        const due = nextRoll.get(player) ?? Number.NEGATIVE_INFINITY;
        if (due < now) {
            nextRoll.set(player, now + pickaxe.ticksPerRoll - 1);
        } else if (due === now) {
            player.playAnimation(pickaxe.animation);
            if (atRoll(player, object, rock)) {
                return;
            }
        }
    }
};

/**
 * Mines a rock until it is done with. `atRoll` takes the place of the roll for ore, for a rock that has something else in store; no
 * event is offered its turns.
 */
export const mineAt = async (player: Player, object: LandscapeObject, rock: Rock, atRoll: Roll = roll): Promise<void> => {
    if (await firstSwing(player, object, rock, atRoll)) {
        await keepMining(player, object, rock, atRoll);
    }
};

const mine: objectInteractionActionHandler = async ({ player, object, position }) => {
    const rock = rockFor(object.objectId);
    if (!rock) {
        return;
    }
    player.face(position);
    await mineAt(player, object, rock);
};

/** An empty rock keeps its "Mine" option, which only says so (Lost City's `mining_rock_empty` check). */
const mineEmpty: objectInteractionActionHandler = ({ player, position }) => {
    player.face(position);
    player.stopAnimation();
    player.sendMessage(MINING_MESSAGES.EMPTY);
    player.playSound(MINING_SOUNDS.PROSPECT);
};

export default {
    pluginId: 'rs:mining',
    hooks: [
        {
            type: 'object_interaction',
            options: ['mine'],
            objectIds: rockIds(),
            walkTo: true,
            handler: mine,
        },
        {
            type: 'object_interaction',
            options: ['mine'],
            objectIds: emptyRockIds(),
            walkTo: true,
            handler: mineEmpty,
        },
    ],
} as ContentPlugin;
