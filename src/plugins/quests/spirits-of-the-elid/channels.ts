import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { endFightsWith } from '@plugins/combat/core/call-off';
import { combatStateOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { loseBlowsOnTheWay } from '@plugins/combat/core/departure';
import { bestPickaxe } from '@plugins/skills/mining/pickaxes';
import { type ElidState, stateOf, update } from './stages';

/**
 * The three channels whose water opens the last door: OSRS 1788, t5133, t5177 and t5251. The levels are Jagex's manual's (2251, 2 November 2006), asked for where they
 * are needed (the OSRS wiki).
 *
 * UNVERIFIED (SE-D): all of a try that fails. That one can fail follows from "without triggering the spikes"; neither wiki has odds, hurt or words. Ours makes the same
 * movement and nothing comes of it, with even odds at the level it takes and none of failing at 99; and what one hears whose level is too low or who has no pickaxe
 * is as at any rock. A recording or a film of any of them would settle it.
 */
const LEVEL = 37;
const ODDS = [64, 256] as const;
type Channel = keyof Pick<ElidState, 'miningChannel' | 'thievingChannel' | 'rangingChannel'>;

const Seq = { REMOVES: 832 };
const Sound = { PICKS: 'rs:sound/pick', ROCKS: 'rs:sound/se_remove_rock', WATER: 'rs:sound/se_waterpour' };
const STOOPS = 10;
const PICKED = 20;

/** Three ticks later something is heard to turn. */
const waterFlows = async (player: Player, channel: Channel): Promise<void> => {
    player.sendMessage('The water flows into the hole.');
    player.playSound(Sound.WATER);
    update(player, { [channel]: true });
    await player.delayManager.scriptDelay(2);
    player.sendMessage('You hear the whirr of machinery.');
};

const comesOff = (player: Player, skill: 'mining' | 'thieving'): boolean => statRandom(player.skills.getLevel(skill), ...ODDS);

export const clearsSpikes: objectInteractionActionHandler = async ({ player }) => {
    if (stateOf(player).thievingChannel) {
        return;
    }
    if (player.skills.getLevel('thieving') < LEVEL) {
        player.sendMessage(`You need a Thieving level of ${LEVEL} to do that.`);
        return;
    }
    player.playAnimation({ id: Seq.REMOVES, delay: STOOPS });
    player.playSound(Sound.PICKS, 1, PICKED);
    if (!comesOff(player, 'thieving')) {
        return;
    }
    player.sendMessage('You use your Thieving skills to remove the block without triggering the spikes.');
    await player.delayManager.scriptDelay(0);
    await waterFlows(player, 'thievingChannel');
};

export const clearsRocks: objectInteractionActionHandler = async ({ player }) => {
    if (stateOf(player).miningChannel) {
        return;
    }
    if (player.skills.getLevel('mining') < LEVEL) {
        player.sendMessage(`You need a Mining level of ${LEVEL} to do that.`);
        return;
    }
    const pickaxe = bestPickaxe(player);
    if (!pickaxe) {
        player.sendMessage('You need a pickaxe to clear these rocks.');
        return;
    }
    player.sendMessage('You swing your pick at the rock.');
    player.playAnimation(pickaxe.animation);
    await player.delayManager.scriptDelay(0);
    player.stopAnimation();
    if (!comesOff(player, 'mining')) {
        return;
    }
    player.sendMessage('You manage to clear the channel of rocks.');
    player.playSound(Sound.ROCKS);
    await waterFlows(player, 'miningChannel');
};

/** One and the same for everybody: each sees it whole or shot down by their own varbit. */
export const TARGET = 'rs:unnamed_3049';

/** Those for whom it is about to come down. */
const falling = new WeakSet<Player>();

setAttackRule('spirits-of-the-elid-target', (player, target) => {
    if (!isNpc(target) || target.key !== TARGET) {
        return undefined;
    }
    if (stateOf(player).rangingChannel || falling.has(player)) {
        return '';
    }
    return player.skills.getLevel('ranged') < LEVEL ? `You need a Ranged level of ${LEVEL} to do that.` : undefined;
});

/** From the arrow that hits it until it is down (OSRS 1788, t5249 and t5251). */
const FALLS_AFTER = 1;

const comesDown = async (player: Player): Promise<void> => {
    falling.add(player);
    try {
        await player.delayManager.scriptDelay(FALLS_AFTER);
        player.sendMessage('You manage to shoot down the target.');
        await waterFlows(player, 'rangingChannel');
    } catch {
        // Gone from the world meanwhile: they shoot again
    } finally {
        falling.delete(player);
    }
};

/**
 * Its one hitpoint gone, whoever shot it shoots no more, an arrow still in the air brings nothing (the one of t5248), and two ticks later it is down for them. It stands
 * for the next who comes, and is nobody's.
 */
export const targetIsHit: npcDefeatActionHandler = ({ npc, killer, spare }) => {
    spare();
    setHitpoints(npc, 1);
    endFightsWith(npc);
    loseBlowsOnTheWay(npc);
    combatStateOf(npc).attackers.clear();
    if (killer && isPlayer(killer) && !stateOf(killer).rangingChannel && !falling.has(killer)) {
        void comesDown(killer);
    }
};
