import { PASS } from '@engine/action/hook/action-hook';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { waitsThere } from '@plugins/quests/waits-there';
import { CASKET, COINS, EMERALD, GARDENER, GOLD_RING, QUEST_ID, Stage, stageOf, stateOf, tilesApart, updateState } from './stages';

/**
 * Digging for the treasure in Falador park, where Saradomin's statue points: 2004scape's spade.rs2 and dig.rs2 for
 * the spot (within a tile of 2999, 3383), the lines and the treasure. The flowers' defender is OSRS's (its transcript;
 * 2009scape's PiratesTreasurePlugin has him too): the first dig brings the Gardener (1217, level 4), for this player
 * alone, and no treasure comes up while he is at them; once he is dead or gone, the next dig finds it. 2004scape's
 * Wyson the gardener fought instead, but the 435 gives Wyson no Attack.
 *
 * A spade dug anywhere else is passed on to whoever digs there (the barrows' mounds, or the plain dig).
 */

export const DIG_SPOT = { x: 2999, y: 3383, level: 0 };
const DIG_ANIMATION = 830;
const DIG_SOUND = 'rs:sound/digspade';
/** A casket opens with the chests' sound: Gk55SKrpRGE 19:05.2, and every casket opened in OSRS's recordings, in the tick of its line. */
const CASKET_SOUND = 'rs:sound/chest_open';

/** The spade's movement and sound together, as in every recording of one; here on Gk55SKrpRGE (25 February 2013), 18:57.65. */
const swingSpade = (player: Player): void => {
    player.playAnimation(DIG_ANIMATION);
    player.playSound(DIG_SOUND);
};
/** Four ticks between the hole and the treasure: SInMQzx1K1I (15 May 2007) 6:39.0 and 6:41.5. Lost City 377's p_delay(4) is five. */
const DIGGING = 3;
/** How far the Gardener follows before he gives up and goes. */
// UNVERIFIED (CQ-40): 2009scape's alone. A video of someone running from him would settle it.
const GARDENER_LEASH = 16;

export const TREASURE_COINS = 450;

/** What a dig at the spot comes to. */
export type Dig = 'flowers' | 'gardenerComes' | 'beingAttacked' | 'treasure';

export const digOutcome = (stage: number | 'complete', gardenerCame: boolean, gardenerAttacking: boolean): Dig => {
    if (stage !== Stage.readNote) {
        return 'flowers';
    }
    if (gardenerAttacking) {
        return 'beingAttacked';
    }
    return gardenerCame ? 'treasure' : 'gardenerComes';
};

export const atDigSpot = (at: { x: number; y: number; level: number }): boolean =>
    at.level === DIG_SPOT.level && tilesApart(at, DIG_SPOT) <= 1;

/** Each player's gardener while he is about. */
const gardeners = new WeakMap<Player, Npc>();

/** Those he is on his way to: two digs may reach the server together, and he takes a moment to be there. */
const awaiting = new WeakSet<Player>();

const gardenerOf = (player: Player): Npc | undefined => {
    const gardener = gardeners.get(player);
    return gardener?.exists && !isDying(gardener) ? gardener : undefined;
};

const isAttacked = (player: Player): boolean => awaiting.has(player) || gardenerOf(player) !== undefined;

const isOnline = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;

/** He goes when the player is gone or has run off (checked every tick); the arrow over him goes with him, or as he dies. */
const watchGardener = async (gardener: Npc, player: Player): Promise<void> => {
    while (gardener.exists && !isDying(gardener)) {
        await activeWorld.ticks(1);
        const strayed =
            !isOnline(player) ||
            player.position.level !== gardener.position.level ||
            tilesApart(player.position, gardener.position) > GARDENER_LEASH;
        if (strayed && gardener.exists && !isDying(gardener)) {
            gardener.despawn();
        }
    }
    if (isOnline(player)) {
        player.outgoingPackets.hideHintIcon();
    }
};

const spawnsGardener = async (player: Player): Promise<Npc> => {
    const { x, y, level } = player.position;
    awaiting.add(player);
    try {
        // South of the player: SInMQzx1K1I (15 May 2007) 6:29.4, his shout and his first blow together
        const gardener = await activeWorld.spawnNpc(GARDENER, new Position(x, y - 1, level), 'NORTH', 0, player.personalInstance, {
            respawn: false,
        });
        gardeners.set(player, gardener);
        return gardener;
    } finally {
        awaiting.delete(player);
    }
};

const gardenerComes = async (player: Player): Promise<void> => {
    swingSpade(player);
    updateState(player, { gardenerCame: true });
    const gardener = await spawnsGardener(player);
    gardener.say('First moles, now this! Take this, vandal!');
    // The yellow arrow over him until he dies: videos of 15 May and 18 November 2007 (SInMQzx1K1I, vR0OxHCkSeg)
    player.outgoingPackets.showNpcHintIcon(gardener);
    turnOn(gardener, player, { leash: GARDENER_LEASH });
    void watchGardener(gardener, player);
};

const findTreasure = async (player: Player): Promise<void> => {
    swingSpade(player);
    player.sendMessage('You dig a hole in the ground...');
    // The line, the casket and the scroll are in one still of both films, SInMQzx1K1I 6:41.5 and Gk55SKrpRGE 19:00.5
    if (!(await waitsThere(player, DIGGING)) || stageOf(player) !== Stage.readNote) {
        return;
    }
    // The 22 May 2006 rework's ending (OSRS transcript; 2009scape's TreasureDigPlugin and finish): a little chest,
    // Hector's casket, whose treasure comes out when it is opened
    player.sendMessage('and find a little chest of treasure.');
    player.setQuestProgress(QUEST_ID, 'complete');
    giveOrDrop(player, { itemId: gameId(CASKET), amount: 1 });
};

/** Opening Hector's casket: 2009scape's rewards, and the line in the chat, as on videos of 15 May and 18 November 2007. */
export const openCasket: itemInteractionActionHandler = ({ player, itemSlot }) => {
    if (player.inventory.remove(itemSlot) === null) {
        return;
    }
    player.playSound(CASKET_SOUND);
    giveOrDrop(player, { itemId: gameId(COINS), amount: TREASURE_COINS });
    giveOrDrop(player, { itemId: gameId(GOLD_RING), amount: 1 });
    giveOrDrop(player, { itemId: gameId(EMERALD), amount: 1 });
    player.sendMessage(`You open the casket, and find One-Eyed Hector's treasure.`);
};

export const digWithSpade: itemInteractionActionHandler = async ({ player }) => {
    if (!atDigSpot(player.position)) {
        return PASS;
    }
    switch (digOutcome(stageOf(player), stateOf(player).gardenerCame, isAttacked(player))) {
        case 'flowers':
            player.sendMessage('It seems a shame to dig up these nice flowers for no reason.');
            return;
        case 'beingAttacked':
            player.sendMessage("I can't dig up anything with him attacking me!");
            return;
        case 'gardenerComes':
            await gardenerComes(player);
            return;
        case 'treasure':
            await findTreasure(player);
    }
};
