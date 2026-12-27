import { activeWorld } from '@engine/world';
import { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { tileBeside } from '@plugins/random-events/core/visitors';
import { logger } from '@runejs/common';

/**
 * An NPC that belongs to one player and goes where they go: a cat, or whatever else content lets out of a pack. A player has one at most. It
 * walks after them, stands beside them again when it was left behind (a teleport, a stair, a house's own copy of the world), leaves the
 * world with them, and is there again when they come back. Content that counts who is in an instance leaves one out ({@link ownerOf}).
 *
 * Fifteen tiles is as far as one lets itself be left, and it is put on a free tile next to its player (Lost City 377, pet.rs2).
 */
const LEFT_BEHIND_FROM = 16;
const SAVED = 'follower';

interface Following {
    player: Player;
    npc: Npc;
}
const following = new WeakMap<Player, Following>();
const owners = new WeakMap<Npc, Player>();

/** Whether they have one, or one is just coming. */
export const hasFollower = (player: Player): boolean => following.has(player);
export const followerOf = (player: Player): Npc | undefined => following.get(player)?.npc;
export const ownerOf = (npc: Npc): Player | undefined => owners.get(npc);
export const isTheirs = (player: Player, npc: Npc): boolean => followerOf(player) === npc;

/** Nobody strikes one, not its player either, nor with a spell. */
setAttackRule('followers', (_, target) => (target instanceof Npc && owners.has(target) ? '' : undefined));

/** What followed them when they left the world, by its key. */
export const savedFollower = (player: Player): string | undefined => player.savedMetadata[SAVED] as string | undefined;

const apart = ({ position: a }: Npc, { position: b }: Player): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

const isLeftBehind = ({ player, npc }: Following): boolean =>
    npc.instance !== player.instance || npc.position.level !== player.position.level || apart(npc, player) >= LEFT_BEHIND_FROM;

const stands = async (player: Player, npcKey: string, at = tileBeside(player) ?? player.position.clone()): Promise<Npc> => {
    const npc = await activeWorld.spawnNpc(npcKey, at, 'SOUTH', 0, player.instance, {
        respawn: false,
    });
    owners.set(npc, player);
    return npc;
};

/** For as long as it is theirs, a tick at a time. */
const keepsUp = async (it: Following): Promise<void> => {
    const { player } = it;
    try {
        while (following.get(player) === it) {
            if (player.hasLeft) {
                following.delete(player);
                it.npc.despawn();
                return;
            }
            if (player.lock.has('cutscene')) {
                // Where a script has them it has no place: it waits where it is, and is beside them again when that is over
            } else if (isLeftBehind(it)) {
                const left = it.npc;
                const again = await stands(player, left.key);
                left.despawn();
                if (following.get(player) !== it) {
                    // Parted with meanwhile
                    again.despawn();
                    return;
                }
                it.npc = again;
                again.follow(player);
            } else if (!it.npc.interaction.active && !it.npc.mindsSomebody && !busy.has(it.npc)) {
                it.npc.follow(player);
            }
            await activeWorld.ticks(1);
        }
    } catch (error) {
        logger.error('Error in a follower', error);
    }
};

/** Followers that content has something else for just now: they are not called back to heel. */
const busy = new WeakMap<Npc, symbol>();

/** Has a follower do something of its own, and come back to its player after it. */
export const doesItsOwn = async (npc: Npc, what: () => Promise<void>): Promise<void> => {
    const turn = Symbol('its own');
    busy.set(npc, turn);
    try {
        await what();
    } finally {
        // Unless it has begun something else meanwhile
        if (busy.get(npc) === turn) {
            busy.delete(npc);
        }
    }
};

/** Gives them a follower, beside them unless said. Undefined where they have one already. */
export const letFollow = async (player: Player, npcKey: string, at?: Position): Promise<Npc | undefined> => {
    if (following.has(player)) {
        return undefined;
    }
    const it = { player } as Following;
    // Taken before the first wait, so that two clicks in a tick let out one
    following.set(player, it);
    player.savedMetadata[SAVED] = npcKey;
    const npc = await stands(player, npcKey, at);
    if (following.get(player) !== it) {
        npc.despawn();
        return undefined;
    }
    it.npc = npc;
    npc.follow(player);
    void keepsUp(it);
    return npc;
};

/** It becomes another where it stands, and stays theirs: a kitten that has grown up. */
export const becomes = (player: Player, npcKey: string): void => {
    const npc = followerOf(player);
    if (npc) {
        npc.changeType(npcKey);
        player.savedMetadata[SAVED] = npcKey;
    }
};

/** Theirs no more, though it is still about: it follows nobody, and whoever lets it go sees to what becomes of it. */
const letGo = (player: Player): Npc | undefined => {
    const npc = followerOf(player);
    following.delete(player);
    player.savedMetadata[SAVED] = undefined;
    npc?.interaction.cancel();
    return npc;
};

/** Theirs no more, and gone from the world: picked up or lost. */
export const partWith = (player: Player): void => letGo(player)?.despawn();

const FLEES = { steps: 2, goneAfter: 4 };

/** Chased off: it runs from them, two steps, and is gone four ticks after (OSRS 3219, t24008 to t24012). */
export const chasesOff = async (player: Player): Promise<void> => {
    const npc = letGo(player);
    if (!npc) {
        return;
    }
    const from = player.position.copy();
    for (let tick = 1; tick <= FLEES.goneAfter; tick++) {
        await activeWorld.ticks(1);
        if (!npc.exists) {
            return;
        }
        if (tick <= FLEES.steps) {
            const { x, y, level } = npc.position;
            const step = npc.pathfinding.naiveStep(npc.position, new Position(2 * x - from.x, 2 * y - from.y, level));
            if (step) {
                npc.walkingQueue.clear();
                npc.walkingQueue.valid = true;
                npc.walkingQueue.add(step.x, step.y);
            }
        }
    }
    npc.despawn();
};

const REACHES_DOWN = 827;
const PICK = { sound: 'rs:sound/pick2', delay: 20 };

/** They reach down for it and have it in the pack: gone from the ground the tick after (OSRS 1710, 2598, 3216 and 3219, all alike). */
export const takesUp = async (player: Player, npc: Npc, item: string): Promise<void> => {
    player.playAnimation(REACHES_DOWN);
    player.playSound(PICK.sound, 1, PICK.delay);
    await player.delayManager.scriptDelay(0);
    if (isTheirs(player, npc) && player.giveItem(item)) {
        partWith(player);
    }
};
