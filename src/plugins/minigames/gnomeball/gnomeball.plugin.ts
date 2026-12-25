import type { AreaEnterAction } from '@engine/action/pipe/area-enter.action';
import type { AreaLeaveAction } from '@engine/action/pipe/area-leave.action';
import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnPlayerAction } from '@engine/action/pipe/item-on-player.action';
import { type NpcInteractionAction, PASS as PASS_ON } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { PlayerInitAction } from '@engine/action/pipe/player-init.action';
import type { PlayerInteractionAction } from '@engine/action/pipe/player-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { setEquipRule } from '@engine/world/actor/player/equip-rules';
import type { Hold } from '@engine/world/actor/player/lock';
import { type Player, registerPlayerOption } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { setDropRule } from '@plugins/items/item-rules';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { setNoEventsRule } from '@plugins/random-events/core/events';
import {
    BALLERS,
    BALLERS_WITH_BALL,
    WINGER,
    WINGER_WITH_BALL,
    catches,
    endPlayOf,
    isInPlay,
    isWithSomebody,
    playGnomes,
    tackle,
} from './gnomes';
import { BALL, PITCH, gameOf, hasFreeHand, holdsBall, isOnPitch, setBall, takeBalls } from './pitch';
import { talkToRef } from './referee';
import { shoot, showScore } from './shoot';
import { throwBall } from './throw';

/**
 * Gnomeball in the Tree Gnome Stronghold, as it is since 14 October 2004: clicks on the goal, the wingers, the other gnomes and
 * the other players shoot, pass and tackle. Played on film on 6 June 2006 (YouTube 1ITDFFB7aiI and FMHqwKTd7XY), whose words these
 * are, and recorded (OSRS 3275, t10130 to t10476); Lost City 377 has its scripts (minigames/game_gnomeball).
 */
// UNVERIFIED (MT-56): that a player who is taken off the pitch without passing the gate (a teleport, a death, a lost connection) has a
// ball of their own back in the pack: Lost City 377 has them lose it when they teleport and find it in their hand when they log in;
// the line "I can't reach that!" of a pass or shot too far off, the walk to it instead; and what is said of a pack too full for what
// the hands hold. A recording of each would settle them.
const GATE = 'rs:object/2394';
const OPEN_GATE = 2395;
const OUTSIDE = new Position(2382, 3488, 0);
const GOAL = 'rs:object/2393';
const REF = 'rs:gnome_ball_referee';
const SCORE_PANEL = 139;
const PASS = 'Pass';
const [MAIN_HAND, OFF_HAND] = ['main_hand', 'off_hand'] as const;

const THROWS = 783;
const CATCHES = 782;
const [THROW_SOUND, CATCH_SOUND] = ['rs:sound/throw', 'rs:sound/catch'];
const TO_A_GNOME = { startHeight: 40, endHeight: 36, delay: 41, slope: 15, length: 5 };
const TO_A_PLAYER = { ...TO_A_GNOME, endHeight: 40 };
const PASS_RANGE = 10;
const PUTS_DOWN = 827;

// The first place, which it shares with the Duel Arena's "Challenge"; the third is "Follow"'s
registerPlayerOption({ option: PASS, index: 0, placement: 'TOP', onlyWhenShown: true });

const onPitch = new Set<Player>();
const holds = new WeakMap<Player, Hold>();

const isOnline = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;

/** The gnomes play while there is anybody to play with. */
const playOn = async (): Promise<void> => {
    while (onPitch.size > 0) {
        for (const player of onPitch) {
            if (!isOnline(player)) {
                onPitch.delete(player);
                endPlayOf(player);
            }
        }
        playGnomes(onPitch);
        await schedule(1);
    }
};

const entered = ({ player, from }: AreaEnterAction): void => {
    if (isOnPitch(from)) {
        return;
    }
    player.interfaceState.openScreenOverlayWidget(SCORE_PANEL);
    showScore(player);
    player.showPlayerOption(PASS, true);
    holds.set(player, player.lock.hold('encounter', { message: `You can't log out on a gnomeball pitch.` }));
    const nobody = onPitch.size === 0;
    onPitch.add(player);
    if (nobody) {
        void playOn();
    }
};

/** The game is over for the player: no score, no ball in hand or in a gnome's, and what they are owed. */
const endGame = (player: Player): void => {
    const game = gameOf(player);
    endPlayOf(player);
    setBall(player, false);
    takeBalls(player);
    game.playing = false;
    game.score = 0;
    if (game.owed) {
        game.owed = false;
        giveOrDrop(player, { itemId: gameId(BALL), amount: 1 });
    }
};

const left = ({ player, to, teleporting }: AreaLeaveAction): void => {
    if (isOnPitch(to)) {
        return;
    }
    onPitch.delete(player);
    holds.get(player)?.release();
    holds.delete(player);
    player.interfaceState.closeScreenOverlayWidget(SCORE_PANEL);
    player.showPlayerOption(PASS, false);
    if (teleporting && gameOf(player).playing) {
        player.sendMessage('You hear the ref call you out of the game as you leave.');
    }
    endGame(player);
};

const openGate = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const leaves = onDoorAxis(player, object);
    if (!leaves) {
        const inHands = [MAIN_HAND, OFF_HAND].filter(slot => player.getEquippedItem(slot));
        if (player.inventory.getOpenSlotCount() < inHands.length) {
            player.sendMessage('You do not have free inventory space for what you carry.');
            return;
        }
        inHands.forEach(slot => player.unequipItem(slot));
        if (takeBalls(player)) {
            gameOf(player).owed = true;
            player.sendMessage('The ref takes your ball for safe keeping. You will get it back when you leave.');
        }
    }
    await walkThroughDoor(player, object, OPEN_GATE, leaves);
};

/** Nobody logs in on the pitch: who lost their connection there stands outside the gate, their game over. */
const loggedIn = ({ player }: PlayerInitAction): void => {
    if (isOnPitch(player.position)) {
        player.teleport(OUTSIDE.copy());
        endGame(player);
    }
};

const needsBall = (player: Player): boolean => {
    if (holdsBall(player)) {
        return false;
    }
    player.sendMessage('You need a ball in your hand to throw.');
    return true;
};

const passToWinger = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (needsBall(player)) {
        return;
    }
    if (isWithSomebody(npc)) {
        player.sendMessage('This gnome is helping someone else at the moment.');
        return;
    }
    player.sendMessage('You throw the ball.');
    player.face(npc.position);
    player.playAnimation(THROWS);
    player.playSound(THROW_SOUND);
    setBall(player, false);
    await catches(npc, player, throwBall(player, npc, TO_A_GNOME));
};

const throwTo = (player: Player, other: Player): void => {
    player.sendMessage('You throw the ball in play.');
    player.face(other.position);
    player.playAnimation(THROWS);
    player.playSound(THROW_SOUND);
    throwBall(player, other, TO_A_PLAYER);
    other.interfaceState.closeAllSlots();
    other.face(player.position);
    other.playAnimation(CATCHES);
    player.playSound(CATCH_SOUND);
    other.playSound(CATCH_SOUND);
    setBall(other, true);
};

const cannotCatch = (player: Player, other: Player): boolean => {
    if (other.delayManager.isDelayed()) {
        player.sendMessage('The other player is busy at the moment.');
        return true;
    }
    if (!hasFreeHand(other)) {
        const their = other.appearance.gender === 0 ? 'his' : 'her';
        player.sendMessage(holdsBall(other) ? 'They already have a ball in play.' : `${other.displayName} has something in ${their} hand.`);
        return true;
    }
    return false;
};

/** From one player on the pitch to another. */
const pass = ({ player, otherPlayer: other }: PlayerInteractionAction): void => {
    if (needsBall(player)) {
        return;
    }
    if (!isOnPitch(other.position)) {
        player.sendMessage(`${other.displayName} is not playing gnomeball.`);
        return;
    }
    if (isInPlay(other)) {
        player.sendMessage('They already have a ball in play.');
        return;
    }
    if (!cannotCatch(player, other)) {
        setBall(player, false);
        throwTo(player, other);
    }
};

/** A ball of one's own, thrown to anybody anywhere but into the game. */
const throwOwn = ({ player, otherPlayer: other }: ItemOnPlayerAction): void => {
    if (isOnPitch(player.position)) {
        pass({ player, otherPlayer: other, position: other.position });
        return;
    }
    if (!hasFreeHand(player)) {
        player.sendMessage('You need your right hand free to pass a ball.');
        return;
    }
    if (isOnPitch(other.position)) {
        player.sendMessage('You cannot pass to someone in the game from here.');
        return;
    }
    if (!cannotCatch(player, other) && player.removeFirstItem(BALL) !== -1) {
        throwTo(player, other);
    }
};

setDropRule('rs:gnomeball', (player, item, slot) => {
    if (item.itemId !== gameId(BALL) || !isOnPitch(player.position)) {
        return false;
    }
    player.sendMessage('The ball magically returns to the ref as you put it down.');
    player.removeItem(slot);
    player.playAnimation(PUTS_DOWN);
    player.playSound('rs:sound/pick');
    return true;
});

setEquipRule('rs:gnomeball', (player, item) => {
    const slot = item.equipmentData?.equipmentSlot;
    return isOnPitch(player.position) && (slot === MAIN_HAND || slot === OFF_HAND)
        ? ['You feel it would be cheating to hold anything other than a gnomeball on the', 'gnomeball pitch']
        : undefined;
});

/** The two cheerleaders dance one of eight dances after another; the coach shouts every 35 ticks (OSRS 3275, 424 dances and 7 shouts). */
const CHEERLEADER = 'rs:cheerleader';
const COACH = 'rs:coach';
const DANCES: [number, number] = [211, 218];
const SHOUTS_EVERY = 35;
const SHOUTS = [
    'Take him out you wuss',
    'One-Two, One-Two!',
    'Hey human, get moving!',
    `Run faster! Don't be so lazy!`,
    'Pass to your left! Pass now!',
    'There are others to pass to you know',
];
const WITNESSED_FROM = 31;
const isSeen = (npc: Npc): boolean => activeWorld.findNearbyPlayers(npc.position, WITNESSED_FROM, npc.instance.instanceId).length > 0;
const goesOn = async (npc: Npc, ticks: () => number, does: () => void): Promise<void> => {
    try {
        for (;;) {
            await npc.tickQueue.requestTicks({ ticks: ticks() });
            if (isSeen(npc)) {
                does();
            }
        }
    } catch {
        // Gone from the world
    }
};
const appears = ({ npc }: { npc: Npc }): void => {
    if (npc.key === CHEERLEADER) {
        void goesOn(
            npc,
            () => randomBetween(1, 2),
            () => npc.playAnimation(randomBetween(...DANCES)),
        );
    } else {
        void goesOn(
            npc,
            () => SHOUTS_EVERY,
            () => npc.say(SHOUTS[randomBetween(0, SHOUTS.length - 1)]),
        );
    }
};

/** One's own is worn by Hold, and on the pitch the ball in play stays in the hand. */
const hold = ({ player, itemId, itemSlot }: ItemInteractionAction): boolean => player.equipItem(itemId, itemSlot, MAIN_HAND);
const keepInHand = ({ player }: ItemInteractionAction): unknown => {
    if (!isOnPitch(player.position)) {
        return PASS_ON;
    }
    player.sendMessage('You feel it would be cheating to put the ball in your pack whilst on the pitch.');
    return undefined;
};

const notInterested = ({ player }: NpcInteractionAction): void => {
    player.sendMessage('The gnome is not interested in chatting.');
};
const goesIn = ({ player, npc }: NpcInteractionAction): Promise<void> => tackle(player, npc);

// Lost City 377's macro_event_area keeps the random events off the pitch
setNoEventsRule('gnomeball', player => isOnPitch(player.position));

export default {
    pluginId: 'rs:gnomeball',
    hooks: [
        { type: 'object_interaction', objectIds: GATE, options: 'open', walkTo: true, handler: openGate },
        { type: 'object_interaction', objectIds: GOAL, options: 'shoot', walkTo: true, approachRange: PASS_RANGE, handler: shoot },
        { type: 'area_enter', areas: PITCH, handler: entered },
        { type: 'area_leave', areas: PITCH, handler: left },
        { type: 'player_init', handler: loggedIn },
        { type: 'npc_init', npcs: [CHEERLEADER, COACH], handler: appears },
        { type: 'npc_interaction', npcs: REF, options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talkToRef },
        { type: 'npc_interaction', npcs: [...BALLERS, ...BALLERS_WITH_BALL], options: 'tackle', walkTo: true, handler: goesIn },
        { type: 'npc_interaction', npcs: WINGER, options: 'pass-to', walkTo: true, approachRange: PASS_RANGE, handler: passToWinger },
        {
            type: 'npc_interaction',
            npcs: WINGER_WITH_BALL,
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: notInterested,
        },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: BALL, options: 'hold', handler: hold },
        {
            type: 'item_interaction',
            widgets: [widgets.equipment, widgets.equipmentStats],
            itemIds: BALL,
            options: 'remove',
            priority: 1,
            mayPass: true,
            handler: keepInHand,
        },
        { type: 'player_interaction', options: PASS.toLowerCase(), walkTo: true, handler: pass },
        { type: 'item_on_player', itemIds: BALL, walkTo: true, handler: throwOwn },
    ],
} as ContentPlugin;
