import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { findQuest, gameId } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { ambientOf } from '@engine/world/actor/ambient/runner';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { playersOnline, respawnTicks } from '@engine/world/skill-util/respawn';
import { inCombat } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import * as data from '../../../../data/config/thieving.json';
import { rememberStallTheft } from './stall-memory';
import {
    type Loot,
    Seq,
    ThievingSound,
    fightingTooLately,
    hold,
    isStunned,
    mesbox,
    pickpocketSucceeds,
    pocketOf,
    robPocket,
    rollEach,
    rollOne,
    stun,
    thievingLevel,
} from './thieving';

/**
 * Thieving: pockets, the market stalls and the trapped chests of 2004, from Lost City 377's scripts
 * (data/config/thieving.json). NPCs with a character of their own (the Falador guards) are left to their plugin,
 * which uses this skill's roll and reward.
 */

/** 2004Scape's attempt_pick_pocket and pick_pocket. */
const pickpocket = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    // By the form the player sees, for one whom a quest changes
    const pocket = pocketOf(player.getMorphedNpcDetails(npc)?.key ?? npc.key);
    if (!pocket || ambientOf(npc)) {
        return;
    }
    if (thievingLevel(player) < pocket.level) {
        mesbox(player, `You need level ${pocket.level} thieving to pick the ${pocket.pocket}.`);
        return;
    }
    if (fightingTooLately(player)) {
        player.sendMessage("You can't pickpocket during combat.");
        return;
    }
    if (isStunned(player) || skillTurnTaken(player, { work: 'pickpocketing', npc })) {
        return;
    }
    player.sendMessage(`You attempt to pick the ${pocket.pocket}.`);
    try {
        await hold(player, 1);
    } catch {
        return;
    }
    if (!npc.exists || npc.skills.hitpoints.level <= 0) {
        player.sendMessage("Too late, they're dead.");
        return;
    }
    if (!pickpocketSucceeds(player, pocket)) {
        try {
            await stun(player, npc, pocket);
        } catch {
            // The player left mid-stun
        }
        return;
    }
    robPocket(player, pocket);
};

type Stall = (typeof data.stalls)[number] & {
    /** What a robbed stall stands as, when it is not the usual bare one. */
    empty?: string;
    /** The quest that makes one of the locals of the thief, whom alone the stall is there for. */
    quest?: string;
    /** What it says to anybody that quest keeps from it: a stall is never silent. */
    refusal?: string;
};
const stalls = new Map<string, Stall>(data.stalls.map(stall => [stall.object, stall]));
/** The bare market stall a robbed stall stands as until it is stocked again (2004Scape's `market`). */
const MARKET_STALL = 634;
/** The object id an `rs:object/N` key names. */
const objectId = (key: string): number => Number(key.slice('rs:object/'.length));
const STALL_WATCH_RANGE = 5;
/** A stall is closed to a fighter two ticks longer than a pocket (Lost City's stealing.rs2). */
const STALL_COMBAT_TICKS = 10;
const BREAD = 'rs:bread';

/** Someone of `keys` within five tiles of the player who can see them, or none. */
const watcher = (player: Player, keys: string[], fighting: boolean): Npc | undefined =>
    activeWorld.npcList.find(
        npc =>
            npc !== null &&
            npc.exists &&
            keys.includes(npc.key) &&
            npc.position.withinInteractionDistance(player.position, STALL_WATCH_RANGE) &&
            (fighting || !inCombat(npc)) &&
            hasLineOfSight(npc.position, player.position, npc.size, 1, player.instance),
    ) ?? undefined;

/** Whether a quest keeps the player from the stall. A quest that is not on the server yet keeps nobody from it. */
const keptByQuest = (player: Player, { quest }: Stall): boolean =>
    quest !== undefined && findQuest(quest) !== null && !questStageReached(questProgressOf(player, quest), 'complete');

/** 2004Scape's attempt_steal_from_stall and steal_from_stall. */
const stealFromStall = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const stall = stalls.get(`rs:object/${object.objectId}`);
    if (!stall) {
        return;
    }
    if (keptByQuest(player, stall)) {
        if (stall.refusal) {
            player.sendMessage(stall.refusal);
        }
        return;
    }
    if (skillTurnTaken(player, { work: 'stalls', object })) {
        return;
    }
    if (inCombat(player, STALL_COMBAT_TICKS)) {
        player.sendMessage("You can't steal from the market stall during combat!");
        return;
    }
    if (stall.what) {
        player.sendMessage(`You attempt to steal ${stall.what} from the ${stall.stall}.`);
    }
    if (thievingLevel(player) < stall.level) {
        mesbox(player, `You need to be level ${stall.level} to steal from the ${stall.stall}.`);
        return;
    }
    if (player.inventory.isFull()) {
        mesbox(player, 'Your inventory is too full to hold any more.');
        return;
    }
    // A guard who sees it stops the theft and goes for the thief; the stall's owner only stops it
    const guard = watcher(player, stall.guards, false);
    if (guard) {
        guard.say('Hey! Get your hands off there!');
        turnOn(guard, player);
        return;
    }
    const owner = stall.owner ? watcher(player, [stall.owner], true) : undefined;
    if (owner) {
        owner.say('Hey! Get your hands off there!');
        return;
    }
    player.playAnimation(Seq.STEAL);
    player.playSound(ThievingSound.PICK);
    try {
        await hold(player, 1);
    } catch {
        return;
    }
    // The owner remembers it (Lost City sets the stall's timer before the reward)
    rememberStallTheft(player, stall.object);
    const loot = rollOne(stall.loot, stall.lootTotal);
    if (loot) {
        // Bread sounds again as it comes away (recorded, OSRS cap1554 t1104)
        if (loot.item === BREAD) {
            player.playSound(ThievingSound.PICK);
        }
        giveOrDrop(player, { itemId: gameId(loot.item), amount: loot.min });
        player.sendMessage(`You steal ${loot.message}.`);
    }
    player.skills.addExp('thieving', stall.xp);
    void player.instance.replaceGameObject(
        stall.empty ? objectId(stall.empty) : MARKET_STALL,
        object,
        respawnTicks(stall.respawnTicks, playersOnline()),
    );
};

type Chest = (typeof data.chests)[number];
const chests = new Map<string, Chest>(data.chests.map(chest => [chest.object, chest]));

/** "Open" on a trapped chest springs the trap; the locked one only rattles. */
const openChest = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const chest = chests.get(`rs:object/${object.objectId}`);
    if (!chest) {
        return;
    }
    if (chest.lockpick) {
        player.sendMessage('This chest is locked');
        player.playSound(ThievingSound.LOCKED);
        return;
    }
    player.sendMessage('You have activated a trap on the chest.');
    player.playAnimation(Seq.SEARCH_CHEST);
    player.playSound(ThievingSound.LEVER);
    try {
        await hold(player, 1);
    } catch {
        return;
    }
    // The OSRS wiki's nature rune chest formula, as 2004Scape takes it: 12% of the hitpoints the player has now, plus three
    dealDamage(player, { damage: Math.floor((player.skills.hitpoints.level * 12) / 100) + 3, atOnce: true });
};

const CHEST_OPEN_TICKS = 3;
/** Sooner on a full world, but for the locked chest of arrowtips (Lost City 377's attempt_locked_chest). */
const stockedAgainAfter = ({ respawnTicks: ticks, lockpick }: Chest): number =>
    lockpick ? standsFor(ticks) : respawnTicks(ticks, playersOnline());

/** The chest is opened, its treasure taken, and it stands looted for its respawn. */
const lootChest = async (player: Player, object: ObjectInteractionAction['object'], chest: Chest): Promise<void> => {
    player.sendMessage('You find treasure inside!');
    player.playAnimation(Seq.OPEN_CHEST);
    rollEach(player, chest.loot as Loot[]);
    player.skills.addExp('thieving', chest.xp);
    // Open for a moment, then looted until it is stocked again (Lost City's two loc_changes; recorded, OSRS cap3273: open three
    // ticks), on the world's clock, so the chest changes whether or not the player stays to see it
    const instance = player.instance;
    const open = { ...object, objectId: objectId(data.openChest) };
    const emptied = { ...object, objectId: objectId(data.lootedChest) };
    instance.hideGameObject(object);
    instance.spawnGameObject(open);
    void (async () => {
        await activeWorld.ticks(CHEST_OPEN_TICKS);
        instance.despawnGameObject(open);
        instance.spawnGameObject(emptied);
        await activeWorld.ticks(stockedAgainAfter(chest));
        instance.despawnGameObject(emptied);
        instance.showGameObject(object);
    })();
    await hold(player, CHEST_OPEN_TICKS);
    if (chest.teleport) {
        player.sendMessage('Suddenly a second magical trap triggers.');
        player.playSound(ThievingSound.LEVER);
        const [x, y, level] = chest.teleport;
        player.teleport(new Position(x, y, level));
    }
};

/** "Search for traps": too low and nothing is found; else the trap is disarmed and the chest looted. */
const searchChest = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const chest = chests.get(`rs:object/${object.objectId}`);
    if (!chest) {
        return;
    }
    try {
        if (chest.lockpick) {
            await pickChestLock(player, object, chest);
            return;
        }
        if (skillTurnTaken(player, { work: 'chests', object })) {
            return;
        }
        player.sendMessage('You search the chest for traps.');
        player.playAnimation(Seq.SEARCH_CHEST);
        if (thievingLevel(player) < chest.level) {
            player.sendMessage('You find nothing.');
            return;
        }
        player.sendMessage('You find a trap on the chest, ');
        await hold(player, 2);
        player.sendMessage('You disable the trap.');
        player.playSound(ThievingSound.LOCKED);
        await hold(player, 2);
        player.sendMessage('You open the chest.');
        player.playSound(ThievingSound.CHEST_OPEN);
        await hold(player, 2);
        await lootChest(player, object, chest);
    } catch {
        // The player did something else
    }
};

/** The steel arrowtip chest: a lock to pick, with a lockpick. */
const pickChestLock = async (player: Player, object: ObjectInteractionAction['object'], chest: Chest): Promise<void> => {
    player.sendMessage('You attempt to pick the lock.');
    if (thievingLevel(player) < chest.level) {
        mesbox(player, 'You are not a high enough level to pick this lock.');
        return;
    }
    player.playSound(ThievingSound.LOCKED);
    if (!player.hasItemInInventory('rs:lockpick')) {
        player.sendMessage('You need a lockpick for this lock.');
        return;
    }
    player.sendMessage('You manage to pick the lock.');
    await hold(player, 2);
    player.sendMessage('You open the chest.');
    player.playSound(ThievingSound.CHEST_OPEN);
    await hold(player, 2);
    await lootChest(player, object, chest);
};

const looted = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('It looks like this chest has already been looted.');
};

const pocketNpcs = data.pickpocket.flatMap(pocket => pocket.npcs);
const chestObjects = data.chests.map(chest => chest.object);

export default {
    pluginId: 'rs:thieving',
    hooks: [
        { type: 'npc_interaction', npcs: pocketNpcs, options: 'pickpocket', walkTo: true, handler: pickpocket },
        {
            type: 'object_interaction',
            objectIds: data.stalls.map(stall => stall.object),
            // The seed stall's is written without the hyphen
            options: ['steal-from', 'steal from'],
            walkTo: true,
            handler: stealFromStall,
        },
        { type: 'object_interaction', objectIds: chestObjects, options: 'open', walkTo: true, handler: openChest },
        { type: 'object_interaction', objectIds: chestObjects, options: 'search for traps', walkTo: true, handler: searchChest },
        { type: 'object_interaction', objectIds: [data.lootedChest], options: ['open', 'search for traps'], walkTo: true, handler: looted },
        {
            type: 'item_on_object',
            objectIds: chestObjects.filter((_, index) => data.chests[index].lockpick),
            itemIds: 'rs:lockpick',
            walkTo: true,
            handler: (action: ObjectInteractionAction) => searchChest(action),
        },
    ],
} as ContentPlugin;
