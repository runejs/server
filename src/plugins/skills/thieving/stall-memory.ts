import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { fremennikName } from '@plugins/quests/the-fremennik-trials/stages';
import * as data from '../../../../data/config/thieving.json';

/**
 * Who a stall's owner remembers robbing them (Lost City 377's stolen_from_stall_* longqueues and
 * %thieving_stall_timer): a theft is remembered for the stall's `rememberedTicks` of the thief's time online, and
 * a thief who logs out with it still remembered is remembered in full again at login, as Lost City restarts the
 * queue. Talked to meanwhile, the owner calls the guards on them (stall_owner_alert_guards).
 *
 * For the owners' own talk (rune-js-music's town talk): `stallOwnerCatchesThief(player, npc)` first thing in the
 * owner's Talk-to and Trade; when it returns true the owner has called the guards and says nothing else.
 */

type Stall = (typeof data.stalls)[number] & { rememberedTicks?: number };

/** The stalls an owner keeps, by the owner's NPC key. */
const stallsByOwner = new Map<string, Stall[]>();
for (const stall of data.stalls as Stall[]) {
    if (stall.owner && stall.rememberedTicks) {
        stallsByOwner.set(stall.owner, [...(stallsByOwner.get(stall.owner) ?? []), stall]);
    }
}

/** Saved with the player: the stalls (by object key) a theft is still remembered at. */
const SAVED = 'stalls_stolen_from';
/** When each remembered theft is forgotten, by world tick, while the player is online. */
const forgottenAt = new WeakMap<Player, Map<string, number>>();

const remembered = (player: Player): Map<string, number> => {
    let map = forgottenAt.get(player);
    if (!map) {
        map = new Map();
        forgottenAt.set(player, map);
        // Logged in with thefts still remembered: each counts in full again (Lost City's thieving_stall_timers_login)
        for (const key of (player.savedMetadata[SAVED] as string[] | undefined) ?? []) {
            const stall = (data.stalls as Stall[]).find(each => each.object === key);
            if (stall?.rememberedTicks) {
                map.set(key, activeWorld.currentTick + stall.rememberedTicks);
            }
        }
    }
    return map;
};

const save = (player: Player, map: Map<string, number>): void => {
    player.savedMetadata[SAVED] = [...map.keys()];
};

/** A theft from this stall (by its object key), remembered by its owner from now. */
export const rememberStallTheft = (player: Player, stallKey: string): void => {
    const stall = (data.stalls as Stall[]).find(each => each.object === stallKey);
    if (!stall?.rememberedTicks) {
        return;
    }
    const map = remembered(player);
    map.set(stallKey, activeWorld.currentTick + stall.rememberedTicks);
    save(player, map);
};

/** Whether the owner by this NPC key still remembers the player robbing one of their stalls. */
export const stoleFromStallLately = (player: Player, ownerKey: string): boolean => {
    const map = remembered(player);
    let lately = false;
    for (const stall of stallsByOwner.get(ownerKey) ?? []) {
        const until = map.get(stall.object);
        if (until === undefined) {
            continue;
        }
        if (until <= activeWorld.currentTick) {
            map.delete(stall.object);
            save(player, map);
        } else {
            lately = true;
        }
    }
    return lately;
};

/**
 * The owner, talked to by a thief they remember: 'You're the one who stole something from me!' or words of their own, a tick on 'Guards
 * guards!', and the guards near the owner who see the thief and are not already on them attack. True when the owner
 * did so, and their talk ends there. `ownerKey` is the owner's key in the stall data when the NPC has another.
 */
export const stallOwnerCatchesThief = async (player: Player, owner: Npc, ownerKey: string = owner.key): Promise<boolean> => {
    if (!stoleFromStallLately(player, ownerKey)) {
        return false;
    }
    const { range, guards, ownLines } = data.stallOwnerAlert;
    const lines = (ownLines as Record<string, string[]>)[ownerKey] ?? data.stallOwnerAlert.lines;
    // Miscellania's greengrocer has the name they know the thief by
    owner.say(lines[0].replace('{name}', fremennikName(player)));
    // p_delay(1) from the owner's op: two ticks to the next line
    await player.delayManager.scriptDelay(1);
    owner.say(lines[1]);
    for (const npc of activeWorld.npcList) {
        if (
            npc?.exists &&
            guards.includes(npc.key) &&
            npc.instanceId === owner.instanceId &&
            npc.position.withinInteractionDistance(owner.position, range) &&
            combatStateOf(npc).target !== player &&
            hasLineOfSight(npc.position, player.position, npc.size, 1, player.instance)
        ) {
            turnOn(npc, player);
        }
    }
    return true;
};
