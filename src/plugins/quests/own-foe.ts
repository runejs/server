import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc } from '@engine/world/actor/util';
import type { Direction } from '@engine/world/direction';
import type { WorldInstance } from '@engine/world/instances';
import type { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { isDying } from '@plugins/combat/core/combat-state';
import { freeTileAround } from '@plugins/combat/core/squares';

/** What anybody else who goes for it is told: the same to all, or by who asks. */
type Refusal = string | ((other: Player) => string);

/** What is seen of it as its time is up, before it is gone. */
type Leaves = (npc: Npc) => Promise<void>;

/** A monster that has come for one player alone, whom nobody else may strike: a quest's, in each of its forms. */
interface Foe {
    npc: Npc;
    player: Player;
    /** The tick in which it is gone, if it still stands. */
    until: number;
    refusal: Refusal;
    leaves?: Leaves;
}
const foes = new Map<Npc, Foe>();
/** The first forms of those sent for that are not here yet. */
const sentFor = new WeakMap<Player, Set<string>>();
/** At whom each player's arrow points. */
const arrows = new WeakMap<Player, Npc>();

/** The player's own of these forms: one quest's may still stand somewhere as another's comes. */
export const foeOf = (player: Player, forms: readonly string[]): Npc | undefined =>
    [...foes.values()].find(foe => foe.player === player && forms.includes(foe.npc.key) && foe.npc.exists && !isDying(foe.npc))?.npc;
export const isFoeOf = (npc: Npc, player: Player): boolean => foes.get(npc)?.player === player;
export const ownerOf = (npc: Npc): Player | undefined => foes.get(npc)?.player;
/** Those of these forms in that world within so many tiles, whosever they are. */
export const foesNear = (world: WorldInstance, { x, y, level }: Position, tiles: number, forms: readonly string[]): Npc[] =>
    [...foes.keys()].filter(
        ({ key, exists, position, instance }) =>
            exists &&
            instance === world &&
            forms.includes(key) &&
            position.level === level &&
            Math.abs(position.x - x) <= tiles &&
            Math.abs(position.y - y) <= tiles,
    );

/** Gone without a fall. */
export const vanishes = (npc: Npc): void => {
    if (npc.exists) {
        npc.despawn();
    }
};

const goesInTime = async (foe: Foe): Promise<void> => {
    while (foe.npc.exists && activeWorld.currentTick < foe.until) {
        await schedule(foe.until - activeWorld.currentTick);
    }
    if (foe.npc.exists && !isDying(foe.npc)) {
        await foe.leaves?.(foe.npc);
    }
    if (!isDying(foe.npc)) {
        vanishes(foe.npc);
    }
};

/** For so many ticks from now, whatever was meant before. */
export const staysOn = (npc: Npc, ticks: number): void => {
    const foe = foes.get(npc);
    if (foe) {
        foe.until = activeWorld.currentTick + ticks;
    }
};

export interface Coming {
    refusal: Refusal;
    stays: number;
    /** Where it comes, within a tile or two of the player otherwise. */
    at?: Position;
    face?: Direction;
    /** In so many ticks, if it is still wanted then. */
    wait?: number;
    isWanted?: () => boolean;
    /** An arrow over it for as long as it is there. */
    hasArrow?: boolean;
    /** It comes though others of its kind are there for the player: a bird to each bait. The arrow is over the last. */
    isOneOfMany?: boolean;
    /** How far it strolls from where it came; it stays put otherwise. */
    wanders?: number;
    leaves?: Leaves;
}

/** For so many ticks, or until the player has gone from the world. Nothing comes for whom it has come, or been sent for, already, but one of many. */
export const comesFor = async (player: Player, form: string, coming: Coming): Promise<Npc | undefined> => {
    if (coming.isOneOfMany) {
        return comes(player, form, coming);
    }
    const awaited = sentFor.get(player) ?? new Set<string>();
    if (awaited.has(form) || foeOf(player, [form])) {
        return undefined;
    }
    sentFor.set(player, awaited.add(form));
    try {
        return await comes(player, form, coming);
    } finally {
        awaited.delete(form);
    }
};

const comes = async (
    player: Player,
    form: string,
    { refusal, stays, at, face = 'SOUTH', wait = 0, isWanted = () => true, hasArrow = false, wanders = 0, leaves }: Coming,
): Promise<Npc | undefined> => {
    if (wait > 0) {
        await schedule(wait);
    }
    if (!activeWorld.playerOnline(player) || !isWanted()) {
        return undefined;
    }
    const tile = at ?? freeTileAround(player, player.position, 1, 2) ?? player.position.copy();
    const npc = await activeWorld.spawnNpc(form, tile, face, wanders, player.instance, { respawn: false });
    const foe: Foe = { npc, player, refusal, until: activeWorld.currentTick + stays, leaves };
    foes.set(npc, foe);
    if (hasArrow) {
        arrows.set(player, npc);
        player.outgoingPackets.showNpcHintIcon(npc);
    }
    const forget = player.onLeave(() => vanishes(npc));
    npc.onLeave(() => {
        foes.delete(npc);
        forget();
        // The client points at its number, which the next to come into the world is given
        if (arrows.get(player) === npc) {
            arrows.delete(player);
            if (activeWorld.playerOnline(player)) {
                player.outgoingPackets.hideHintIcon();
            }
        }
    });
    void goesInTime(foe);
    return npc;
};

setAttackRule('own-foe', (player, target) => {
    const foe = isNpc(target) ? foes.get(target) : undefined;
    if (!foe || foe.player === player) {
        return undefined;
    }
    return typeof foe.refusal === 'string' ? foe.refusal : foe.refusal(player);
});
