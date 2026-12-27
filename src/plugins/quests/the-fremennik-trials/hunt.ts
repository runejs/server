import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { freeTileAround } from '@plugins/combat/core/squares';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { tilesApart } from '@plugins/quests/fight-arena/stages';
import { comesFor, foeOf, isFoeOf, vanishes } from '@plugins/quests/own-foe';
import { takeItems } from '@plugins/travel/fare';
import { FULL_TALISMAN, TALISMAN } from './sigli';
import { stateOf, trialOf, update } from './stages';

/**
 * The hunt for the Draugen, which is a butterfly until somebody with a hunters' talisman is upon it: viking_sigil.rs2.
 *
 * UNVERIFIED (FT-11, FT-12): the four woods it may be in, of which the script says "kind of a guess", and how long it stays in one, "not 100% on
 * this". Several recordings of the hunt would settle them.
 */
export const DRAUGEN = 'rs:the_draugen';
const BUTTERFLY = 'rs:butterfly:1280';
/** North of Seers' Village, and south-east, south-west and east of Rellekka. */
const WOODS: [x: number, y: number][] = [
    [2688, 3572],
    [2720, 3616],
    [2656, 3616],
    [2720, 3680],
];
const FLIES_FROM_THERE = 20;
const STAYS = 1000;
const IS_UPON_IT = 3;
const IS_ABOUT = 15;
const FLUTTERS = 40;

interface Quarry {
    butterfly: Npc;
    /** The tick in which it is somewhere else. */
    leaves: number;
}
const quarries = new WeakMap<Player, Quarry>();
/** Whose is on its way to a wood. */
const settling = new WeakSet<Player>();

const settles = async (player: Player): Promise<Quarry> => {
    const [x, y] = WOODS[randomBetween(0, WOODS.length - 1)];
    const wood = new Position(x, y, 0);
    const at = freeTileAround(player, wood, 0, FLIES_FROM_THERE, 'any') ?? wood;
    const butterfly = await activeWorld.spawnNpc(BUTTERFLY, at, 'SOUTH', FLUTTERS, player.instance, { respawn: false });
    const forget = player.onLeave(() => butterfly.exists && butterfly.despawn());
    void schedule(STAYS).then(() => {
        forget();
        if (butterfly.exists) {
            butterfly.despawn();
        }
    });
    const quarry = { butterfly, leaves: activeWorld.currentTick + randomBetween(1, STAYS) };
    quarries.set(player, quarry);
    return quarry;
};

/** Which way it lies, in the eight words the talisman has. */
export const wayTo = (from: Position, to: Position): string => {
    const northSouth = to.y > from.y ? 'north' : to.y < from.y ? 'south' : '';
    const eastWest = to.x > from.x ? 'east' : to.x < from.x ? 'west' : '';
    return [northSouth, eastWest].filter(Boolean).join('-');
};

const HERE = 'The Draugen is here! Beware!';

export const locates: itemInteractionActionHandler = async ({ player }) => {
    if (stateOf(player).hasBeatenDraugen || trialOf(player, 'sigli') !== 'started') {
        takeItems(player, gameId(TALISMAN), player.inventory.size);
        player.sendMessage('You have already captured the Draugen.');
        return;
    }
    let quarry = quarries.get(player);
    if (quarry && (!quarry.butterfly.exists || activeWorld.currentTick >= quarry.leaves)) {
        player.sendMessage('The Draugen has moved elsewhere...');
        quarry.butterfly.despawn();
        quarry = undefined;
    }
    if (!quarry) {
        if (settling.has(player)) {
            return;
        }
        settling.add(player);
        try {
            quarry = await settles(player);
        } finally {
            settling.delete(player);
        }
    }
    const foe = foeOf(player, [DRAUGEN]);
    if (foe && tilesApart(foe.position, player.position) <= IS_ABOUT) {
        player.sendMessage(HERE);
        return;
    }
    const { position } = quarry.butterfly;
    if (tilesApart(position, player.position) > IS_UPON_IT) {
        player.sendMessage(`The talisman guides you ${wayTo(player.position, position)}.`);
        return;
    }
    player.sendMessage(HERE);
    // Fled from, it is not left standing where that was
    if (foe) {
        vanishes(foe);
    }
    const draugen = await comesFor(player, DRAUGEN, { refusal: "That is someone else's prey...", stays: STAYS });
    if (draugen) {
        turnOn(draugen, player, { besideOthers: true });
    }
};

export const findsNothingMore: itemInteractionActionHandler = ({ player }) => player.sendMessage('You have already captured the Draugen.');

const PUFF = 86;
/** Into the talisman, without a fall. */
export const draugenIsBeaten: npcDefeatActionHandler = ({ npc, killer, spare }) => {
    if (!killer || !isPlayer(killer) || !isFoeOf(npc, killer)) {
        return;
    }
    const player = killer;
    spare();
    player.sendMessage("You absorb the Draugen's essence into your talisman.");
    update(player, { hasBeatenDraugen: true });
    takeItems(player, gameId(TALISMAN), player.inventory.size);
    giveOrDrop(player, { itemId: gameId(FULL_TALISMAN), amount: 1 });
    player.instance.playGraphic(npc.position, PUFF, 0, 0);
    vanishes(npc);
    player.playSound('rs:sound/ghost_death');
};
