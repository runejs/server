import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { findItem } from '@engine/config/config-handler';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Item } from '@engine/world/items/item';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { stacks } from '@plugins/player/trade/trade';
import { dropFromChest, liftsLid, partyChest } from './chest';

/**
 * Party Pete goes through the chest and throws out what is no good: Lost City 377's party_pete.rs2.
 *
 * UNVERIFIED (PTY-4): the script names no source for it: every ten minutes, whatever neither stacks nor is noted and is worth less than a
 * hundred, but for pumpkins and Easter eggs. A film of a man at the chest for ten minutes would settle it.
 */
const EVERY = 1000;
const BEFORE_CHEST = new Position(2730, 3470, 0);
const CHEST_AT = new Position(2729, 3470, 0);
const WALKS_AT_MOST = 30;
const OPENS_CHEST = 536;
const LID_STAYS = standsFor(500);
const WORTH_KEEPING = 100;
const KEPT_ALL_THE_SAME = ['rs:pumpkin', 'rs:easter_egg'];
const LIES_FOR = 200;
const SEES = 20;
const THROWS_OUT = ['No good!', 'Tut tut!', 'Reject!', 'Chaff!', 'Pfft!'];

export const isRubbish = (item: Item): boolean => {
    const details = findItem(item.itemId);
    return !stacks(item.itemId) && !!details && !KEPT_ALL_THE_SAME.includes(details.key) && (details.value ?? 0) < WORTH_KEEPING;
};

/** Beside him, where one can stand. */
const besidePete = (pete: Npc): Position => {
    const { x, y, level } = pete.position;
    const free = [-1, 0, 1]
        .flatMap(dx => [-1, 0, 1].map(dy => new Position(x + dx, y + dy, level)))
        .filter(at => !at.equals(pete.position) && canStandAt(pete.instance, at));
    return free[randomBetween(0, free.length - 1)] ?? pete.position.copy();
};

const looksThrough = (pete: Npc): void => {
    // It falls for one who is there; with nobody about he leaves it be
    const [player] = activeWorld.findNearbyPlayers(pete.position, SEES * 2 + 1, pete.instance.instanceId);
    if (!player) {
        return;
    }
    const thrown = partyChest()
        .items.map((item, slot) => ({ item, slot }))
        .filter(({ item }) => item !== null && isRubbish(item))
        .filter(({ slot }) => dropFromChest(player, slot, 1, besidePete(pete), LIES_FOR));
    pete.say(thrown.length > 0 ? THROWS_OUT[randomBetween(0, THROWS_OUT.length - 1)] : 'Good, good.');
};

/** Onto the very tile before the chest, where `walkTo` of an actor would stop beside it. Whoever steps in his way ends his walk: he sets off again. */
const getsToChest = async (pete: Npc): Promise<boolean> => {
    for (let tick = 0; tick < WALKS_AT_MOST && !pete.position.equals(BEFORE_CHEST); tick++) {
        if (!pete.walkingQueue.moving()) {
            pete.pathfinding.walkTo(BEFORE_CHEST, { pathingSearchRadius: WALKS_AT_MOST });
        }
        await pete.tickQueue.requestTicks({ ticks: 1 });
    }
    return pete.position.equals(BEFORE_CHEST);
};

export const goesRound = async (pete: Npc): Promise<void> => {
    const ticks = (count: number): Promise<void> => pete.tickQueue.requestTicks({ ticks: count });
    pete.haltRandomMovement();
    if (!(await getsToChest(pete))) {
        // Kept from it all that time: he opens nothing from afar, and comes again on his next round
        pete.resumeWandering();
        return;
    }
    pete.face(CHEST_AT);
    await ticks(1);
    pete.playAnimation(OPENS_CHEST);
    await ticks(1);
    if (liftsLid(pete, CHEST_AT, LID_STAYS)) {
        await ticks(2);
    }
    pete.say("Right, let's have a look.");
    await ticks(3);
    pete.playAnimation(OPENS_CHEST);
    await ticks(4);
    looksThrough(pete);
    pete.resumeWandering();
};

export const goesRoundTheClock: npcInitActionHandler = async ({ npc }) => {
    try {
        while (npc.exists) {
            await npc.tickQueue.requestTicks({ ticks: EVERY, pausable: true });
            await goesRound(npc);
        }
    } catch {
        // Gone from the world
    }
};
