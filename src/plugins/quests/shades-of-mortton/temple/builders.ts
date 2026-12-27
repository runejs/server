import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { takeFromStack } from '@plugins/npcs/al-kharid/shantay.plugin';
import { done } from '@plugins/quests/journal-text';
import { RESOURCES_PER_CENT, Stage, reach, setStage, stageOf, stateOf, update, updateVisit, visitOf } from '../stages';
import { ALTAR_AT, isBuilt, isWhole, placeOf, sanctifies } from './temple';
import { addSanctity, beginsToDrain, showCounter } from './visitors';

/** Building the temple up: flamtaer_temple.rs2, and OSRS 1846, 213 tries from t7528 to 10198. */
const HAMMER = 'rs:hammer';
const FLAMTAER_HAMMER = 'rs:flamtaer_hammer';
/** What it does for Crafting here (Mod Ash of Old School, by Lost City). */
const HAMMERS_LEVELS = 40;
const LEVEL = 20;

/** Sent anew in every tick of the work. */
const BUILDS = { id: 832, delay: 30 };
const FIRST_TRY = 3;
const TRIES_EVERY = 4;

/** What one lot is made of, in the order the box names them, and what it is worth. */
const LOT = [
    { item: 'rs:timber_beam', amount: 1, name: 'Timber beams' },
    { item: 'rs:limestone_brick', amount: 1, name: 'Limestone bricks' },
    { item: 'rs:swamp_paste', amount: 5, name: 'Swamp paste' },
];
const LOT_IS_WORTH = 800;
const TAKES_NO_MORE_FROM = 15_000;
const TOO_LITTLE = 100;
const POOL_IS_FULL = 100;
/** Told again after so long. */
const TOLD_AGAIN_AFTER = 200;

/**
 * Of 256 at Crafting 1 and 99: Lost City's, from tries counted in Old School. It holds for the recording, where 187 of 213 came to something
 * with the Flamtaer hammer at 84. What one is worth is anything up to half of two levels more, and seven if it is less.
 */
const SUCCEEDS = { low: 130, high: 210 };
const LEAST_SPENT = 7;

const hasEnough = (player: Player, { item, amount }: (typeof LOT)[number]): boolean => player.inventory.amount(item) >= amount;
const hasLot = (player: Player): boolean => LOT.every(part => hasEnough(player, part));

const addsLot = (player: Player): void => {
    for (const { item, amount } of LOT) {
        if (amount === 1) {
            player.removeFirstItem(item);
        } else {
            takeFromStack(player, item, amount);
        }
    }
    update(player, { resources: stateOf(player).resources + LOT_IS_WORTH });
};

const wantsMore = (player: Player): DialogueTree => [
    text =>
        `~ Repairing the temple ~\n<col=000080>To repair the temple you need to increase your material resource pool by bringing limestone bricks, timber beams and swamp paste in your inventory.`,
    text => `~ Resources needed ~\n${LOT.map(part => (hasEnough(player, part) ? done(part.name) : part.name)).join('\n')}`,
];

const tellsOfPool = (player: Player): void => {
    const isFull = stateOf(player).resources >= POOL_IS_FULL * RESOURCES_PER_CENT;
    const { hasHeardPoolIsFull } = visitOf(player);
    if (isFull && !hasHeardPoolIsFull) {
        player.sendMessage('Your temple repair resource pool is full.');
        updateVisit(player, { hasHeardPoolIsFull: true });
        void activeWorld.ticks(TOLD_AGAIN_AFTER).then(() => player.inWorld && updateVisit(player, { hasHeardPoolIsFull: false }));
    } else if (!isFull && hasHeardPoolIsFull) {
        updateVisit(player, { hasHeardPoolIsFull: false });
    }
};

const craftingFor = (player: Player): number => (player.inventory.has(FLAMTAER_HAMMER) ? HAMMERS_LEVELS : 0);

const spentOnTry = (player: Player): number => {
    const bonus = craftingFor(player);
    const { low, high } = SUCCEEDS;
    const more = Math.floor(((high - low) * bonus) / 98);
    const level = player.skills.getLevel('crafting');
    return statRandom(level, low + more, high + more) ? Math.max(LEAST_SPENT, randomBetween(0, Math.floor((level + bonus + 2) / 2))) : 0;
};

const seesItWhole = (player: Player): void => {
    if (!isWhole(player.instance)) {
        return;
    }
    if (stageOf(player) === Stage.rebuildsTemple) {
        player.sendMessage('You are now allowed to light the holy fire altar.');
        setStage(player, Stage.mayLightAltar);
    }
    if (sanctifies(player.instance)) {
        for (const near of activeWorld.findNearbyPlayers(ALTAR_AT, HEARD_WITHIN, player.instance.instanceId)) {
            near.sendMessage('The holy fire altar appears sanctified, it can now be lit!');
        }
    }
};
/** Three tiles each way. */
const HEARD_WITHIN = 7;

/** One try; false when there is nothing left to build with. */
const tries = (player: Player, place: number): boolean => {
    if (stateOf(player).resources < TAKES_NO_MORE_FROM && hasLot(player)) {
        addsLot(player);
    }
    if (stateOf(player).resources < TOO_LITTLE) {
        return false;
    }
    tellsOfPool(player);
    reach(player, Stage.rebuildsTemple);
    beginsToDrain(player);
    const spent = spentOnTry(player);
    if (spent > 0) {
        update(player, { resources: stateOf(player).resources - spent });
        addSanctity(player, spent);
        player.skills.addExp('crafting', spent / 2);
        if (isBuilt(player.instance, place, spent)) {
            player.playSound('rs:sound/brick_build');
        }
    }
    seesItWhole(player);
    return true;
};

/** The world's tick of the next try: another click does not bring it sooner, nor put it off. */
const nextTry = new WeakMap<Player, number>();

const works = async (player: Player, place: number): Promise<void> => {
    if ((nextTry.get(player) ?? -1) < activeWorld.currentTick) {
        nextTry.set(player, activeWorld.currentTick + FIRST_TRY);
    }
    for (;;) {
        if (activeWorld.currentTick >= nextTry.get(player)!) {
            nextTry.set(player, activeWorld.currentTick + TRIES_EVERY);
            if (!tries(player, place)) {
                await dialogue([player], wantsMore(player));
                return;
            }
        }
        player.playAnimation(BUILDS);
        try {
            await player.tickQueue.requestTicks({ ticks: 1, type: QueueType.WEAK });
        } catch {
            return;
        }
    }
};

export const repairs = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (stageOf(player) < Stage.knowsOfTemple) {
        await dialogue([player], [text => `You're not sure how you would go about fixing this.`]);
        return;
    }
    if (player.skills.getLevel('crafting') < LEVEL) {
        await dialogue([player], [text => `You need a crafting skill level of at least ${LEVEL} to repair the temple.`]);
        return;
    }
    if (!player.inventory.has(HAMMER) && !player.inventory.has(FLAMTAER_HAMMER)) {
        await dialogue([player], [item => [HAMMER, `You need a hammer to repair this temple.`]]);
        return;
    }
    if (stateOf(player).resources <= TOO_LITTLE && !hasLot(player)) {
        await dialogue([player], wantsMore(player));
        return;
    }
    showCounter(player);
    await works(player, placeOf(object));
};
