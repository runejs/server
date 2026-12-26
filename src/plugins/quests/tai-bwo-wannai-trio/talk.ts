import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';

const goesOnWith = new WeakMap<Player, (npc: Npc) => unknown>();
const talkedTo = new WeakMap<Player, { npc: Npc; speaker: string }>();
/** How far off somebody still speaks who was not asked again (npc_find(coord, …, 10)). */
const SPEAKS_WITHIN = 10;

/** The last step of an answer after which the box shuts and something happens: he drinks, he thinks, he takes one along. */
export const boxShuts = (next: (player: Player, npc: Npc) => unknown): DialogueTree[number] =>
    leadTo(player => [execute(() => goesOnWith.set(player, npc => next(player, npc)))]);

/** A talk of the quest's, `speaker` being what the trees call the NPC; heard to its end, it goes on with what `boxShuts` has named. */
export const talk = async (player: Player, npc: Npc, speaker: string, tree: DialogueTree): Promise<boolean> => {
    talkedTo.set(player, { npc, speaker });
    goesOnWith.delete(player);
    const isHeardOut = await dialogue([player, { npc, key: speaker }], tree);
    const next = goesOnWith.get(player);
    goesOnWith.delete(player);
    if (isHeardOut && next) {
        await next(npc);
    }
    return isHeardOut;
};

/** Whom the player last talked to has more to say, as long as he is near. */
export const saysMore = async (player: Player, tree: DialogueTree): Promise<void> => {
    const last = talkedTo.get(player);
    if (last?.npc.exists && last.npc.position.withinInteractionDistance(player.position, SPEAKS_WITHIN)) {
        await talk(player, last.npc, last.speaker, tree);
    }
};

/** He is at something for so many ticks, and does not stroll off from it. */
export const staysPut = (npc: Npc, ticks: number): void => {
    npc.haltRandomMovement();
    void activeWorld.ticks(ticks).then(() => npc.exists && npc.resumeWandering());
};
