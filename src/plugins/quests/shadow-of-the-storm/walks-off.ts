import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { update as updateGolem } from '@plugins/quests/the-golem/stages';
import { arrivesInRoom } from './room';
import { Dave, Golem, GolemsClay, Priest, SIGIL, Stage, stageOf, stateOf, update } from './stages';
import { type Tile, walksBy } from './steps';

/**
 * The four who come back to the throne room. Whoever goes is gone from where they stood at once, by the player's own varbit, and another of
 * them walks off on the same tile, a tile a tick, for that player alone. Some time later they are in the room, wherever the player is by
 * then: 15 ticks for Dave, 20 to 25 for the others (572 t1221 to 1283, 3333 t2211 to 2302), and not when they reach the way in.
 */
export type Helper = 'dave' | 'badden' | 'reen' | 'golem';

const GOING: Record<Helper, { npc: string; walksOff: number; inRoom: number; ticks: number }> = {
    dave: { npc: 'rs:unnamed_2923', walksOff: Dave.walksOff, inRoom: Dave.inRoom, ticks: 15 },
    badden: { npc: 'rs:unnamed_2924', walksOff: Priest.walksOff, inRoom: Priest.inRoom, ticks: 20 },
    reen: { npc: 'rs:unnamed_2925', walksOff: Priest.walksOff, inRoom: Priest.inRoom, ticks: 20 },
    // Where he is goes by the clay on him, a varbit of The Golem's
    golem: { npc: 'rs:unnamed_2926', walksOff: Golem.hasSigil, inRoom: Golem.hasSigil, ticks: 20 },
};

const THE_DOOR: Tile = [2722, 4911];
/** Down into the row the stairs are in, first of all, for whoever stands west of them. */
const BEFORE_THE_STAIRS: Tile = [3488, 3090];
const THE_STAIRS: Tile = [3491, 3090];

const wayFrom = (helper: Helper, x: number): Tile[] => {
    if (helper === 'dave') {
        return [THE_DOOR];
    }
    return x < BEFORE_THE_STAIRS[0] ? [BEFORE_THE_STAIRS, THE_STAIRS] : [THE_STAIRS];
};

const arrives = (player: Player, helper: Helper): void => {
    if (helper === 'golem') {
        updateGolem(player, { clay: GolemsClay.inRoom });
    } else {
        update(player, { [helper]: GOING[helper].inRoom });
    }
    arrivesInRoom(player, helper);
};

/** Off they go from where they stand; settles as they are in the room, or as their player has left the world. */
export const walksOff = async (player: Player, npc: Npc, helper: Helper): Promise<void> => {
    const { npc: key, walksOff: going, ticks } = GOING[helper];
    const { position } = npc;
    const walker = await activeWorld.spawnNpc(key, position.copy(), 'SOUTH', 0, player.personalInstance, { respawn: false });
    update(player, { [helper]: going });
    if (helper === 'golem') {
        updateGolem(player, { clay: GolemsClay.walksOff });
    }
    walksBy(walker, wayFrom(helper, position.x));
    await activeWorld.ticks(ticks);
    if (walker.exists) {
        walker.despawn();
    }
    if (activeWorld.playerOnline(player)) {
        arrives(player, helper);
    }
};

/** For whoever left the world while one of them was on the way: he has long arrived. */
export const haveArrived = (player: Player): void => {
    const state = stateOf(player);
    for (const helper of ['dave', 'badden', 'reen'] as const) {
        if (state[helper] === GOING[helper].walksOff) {
            arrives(player, helper);
        }
    }
    if (state.golem !== Golem.hasSigil) {
        return;
    }
    if (stageOf(player) < Stage.demonDead) {
        arrives(player, 'golem');
    } else {
        // Home again since the demon fell; and for whoever has him nowhere, from before this asked for the stage
        updateGolem(player, { clay: GolemsClay.inRuins });
    }
};

const hands = new WeakSet<Player>();

/** The last step of an answer with which a sigil changes hands: it does as its box is clicked away, and they set off. */
export const handsSigil = (player: Player): DialogueTree[number] => execute(() => hands.add(player));

/** A talk of the quest's with one of the four, at whose end he may have been given a sigil. */
export const talkToHelper = async (player: Player, npc: Npc, helper: Helper, tree: DialogueTree): Promise<void> => {
    hands.delete(player);
    const isHeardOut = await dialogue([player, { npc, key: helper }], tree);
    if (isHeardOut && hands.delete(player) && player.removeFirstItem(SIGIL) !== -1) {
        void walksOff(player, npc, helper);
    }
};
