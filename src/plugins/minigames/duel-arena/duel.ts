import { randomUUID } from 'crypto';
import { findItem, widgets } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Hold } from '@engine/world/actor/player/lock';
import type { Player } from '@engine/world/actor/player/player';
import { FULL_RUN_ENERGY } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { isDying } from '@plugins/combat/core/combat-state';
import { revive } from '@plugins/combat/core/death';
import { loseBlowsOnTheWay } from '@plugins/combat/core/departure';
import { restoreStats } from '@plugins/combat/core/effects';
import { curePoison } from '@plugins/combat/core/poison';
import { FIGHT_OPTION } from '@plugins/combat/core/pvp';
import { FULL_SPECIAL_ENERGY, setSpecialArmed, setSpecialEnergy } from '@plugins/combat/core/specials';
import { freeTileIn, isFree } from '@plugins/combat/core/squares';
import { deactivateAllPrayers } from '@plugins/combat/prayer/prayers';
import { online, stacks } from '@plugins/player/trade/trade';
import { type Offer, inventoryLessOffer, offerItems, offerLess, offerMore, offerStillHeld } from '@plugins/player/trade/trade-offer';
import type { Subscription } from 'rxjs';
import { HOSPITAL, OBSTACLE_RINGS, PLAIN_RINGS, inChallengeArea } from './arenas';
import { RULES_VARP, SLOT_BUTTONS, hasRule, ruleOfButton, toggleRule, toggleSlot } from './rules';
import { putOnBoard } from './scoreboard';
import { CONFIRM_SCREEN, RULES_SCREEN, VICTORY_SCREEN, openConfirm, openRules, openVictory, showStakes } from './screens';
import { claimSpoils, lacksRoom, layDown, settle, spoilsOf, takeBackOwn, undress } from './stakes';

/**
 * A duel between two players at the Duel Arena, from the challenge to the winner's screen, on the 435's own screens. What it is
 * made after, with the date and the second of each film, is in the plans' DUEL-ARENA-CHECKLIST.md; what only Lost City 377
 * tells carries its row there.
 *
 * The stages: the rules and stakes (107), where any change takes back both accepts; "Are you sure" (106); the countdown and the
 * fight in one of six rings; and the end. Declining, walking off or logging out before the fight ends it with nothing moved. From the
 * countdown on neither can leave but by the end (`player.lock`), and one whose connection is lost stays and can be beaten for a
 * minute. Every ending comes through `finish` or `callOff`, once.
 */
type Stage = 'rules' | 'confirm' | 'countdown' | 'fight' | 'over';

interface Side {
    player: Player;
    offer: Offer;
    accepted: boolean;
    closed: Subscription;
    offLogout: () => void;
    hold: Hold | null;
}

export interface Duel {
    /** Its number, by which a save knows it. */
    readonly id: string;
    stage: Stage;
    rules: number;
    sides: [Side, Side];
}

/** A ring takes a duel while fewer than this many are in it (Lost City 377). */
const RING_PLAYERS = 24;
/**
 * UNVERIFIED (DA-5): an hour, and the words at the end of it, are Lost City 377's, after RuneScape 3. A page or a film of 2005-07 about
 * a duel that would not end would settle it.
 */
const LIMIT_TICKS = 6000;
const COUNTDOWN = ['3', '2', '1', 'FIGHT!'];

const duels = new WeakMap<Player, Duel>();
/** Whom each player last challenged. */
const challenges = new WeakMap<Player, Player>();
/** Winners who were dying themselves as they won: what is shown them once they are back. */
const wonDying = new WeakMap<Player, () => void>();
/** Players who have lost by dying, until they are back. */
const beaten = new WeakSet<Player>();

export const sideOf = (duel: Duel, player: Player): Side => duel.sides[duel.sides[0].player === player ? 0 : 1];
export const opponentOf = (duel: Duel, player: Player): Player => duel.sides[duel.sides[0].player === player ? 1 : 0].player;

/** The duel a player is in the ring for, counting down or fighting. */
export const duelInRing = (player: Player): Duel | undefined => {
    const duel = duels.get(player);
    return duel?.stage === 'countdown' || duel?.stage === 'fight' ? duel : undefined;
};

const busy = (player: Player): boolean =>
    duels.has(player) ||
    player.interfaceState.hasModalOpen() ||
    player.lock.has('cutscene') ||
    player.lock.has('encounter') ||
    isDying(player);

const showRules = (duel: Duel): void =>
    duel.sides.forEach(({ player }) => player.outgoingPackets.updateClientConfig(RULES_VARP, duel.rules));

const itemsOf = ({ player, offer }: Side) => offerItems(player.inventory.items, offer);

const setStatus = (duel: Duel, player: Player, text: string): void => {
    const { widgetId, status } = duel.stage === 'rules' ? RULES_SCREEN : CONFIRM_SCREEN;
    player.outgoingPackets.updateWidgetString(widgetId, status, text);
};

/** Shows both what is staked, and takes back both accepts: something has changed, or the duel has just been opened. */
const changed = (duel: Duel): void => {
    const [first, second] = duel.sides;
    for (const [side, other] of [
        [first, second],
        [second, first],
    ]) {
        side.accepted = false;
        setStatus(duel, side.player, '');
        showStakes(side.player, inventoryLessOffer(side.player.inventory.items, side.offer), itemsOf(side), itemsOf(other));
    }
};

const letGo = (duel: Duel): void => {
    duel.stage = 'over';
    for (const side of duel.sides) {
        side.closed.unsubscribe();
        side.offLogout();
        side.hold?.release();
        duels.delete(side.player);
        challenges.delete(side.player);
    }
};

/** Ends a duel before anybody has staked a thing: the screens close, and the inventories are as they were. */
const callOff = (duel: Duel, by: Player | null): void => {
    if (duel.stage !== 'rules' && duel.stage !== 'confirm') {
        return;
    }
    letGo(duel);
    for (const { player } of duel.sides) {
        if (!online(player)) {
            continue;
        }
        if (player !== by) {
            player.interfaceState.closeAllSlots();
            if (by) {
                player.sendMessage('Other player declined stake and duel options.');
            }
        }
        player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    }
};

const watch = (duel: Duel, player: Player): Side => ({
    player,
    offer: [],
    accepted: false,
    hold: null,
    closed: player.interfaceState.closed.subscribe(({ widget: { widgetId } }) => {
        if (widgetId === RULES_SCREEN.widgetId || widgetId === CONFIRM_SCREEN.widgetId) {
            callOff(duel, player);
        }
    }),
    offLogout: player.onLogout(() => leaves(duel, player)),
});

const open = (first: Player, second: Player): void => {
    for (const player of [first, second]) {
        player.interfaceState.closeAllSlots();
        challenges.delete(player);
    }
    const duel: Duel = { id: randomUUID(), stage: 'rules', rules: 0, sides: [] as unknown as [Side, Side] };
    duel.sides = [watch(duel, first), watch(duel, second)];
    for (const { player } of duel.sides) {
        duels.set(player, duel);
        openRules(player, opponentOf(duel, player));
    }
    showRules(duel);
    changed(duel);
};

/** "Challenge" on another player, or accepting theirs from the chatbox: the same packet. */
export const challenge = (player: Player, other: Player): void => {
    if (!inChallengeArea(player.position) || duels.has(player)) {
        return;
    }
    if (!inChallengeArea(other.position)) {
        // On film: video YlnPnlfgMQ4, 25 July 2007, at 0:40
        player.sendMessage('That player is not in the duel challenge area.');
        return;
    }
    if (busy(other)) {
        // On film: video RthhbKLkkfw, 8 May 2006, at 0:27
        player.sendMessage('Other player is busy at the moment.');
        return;
    }
    player.sendMessage('Sending duel offer...');
    if (challenges.get(other) === player) {
        open(other, player);
        return;
    }
    challenges.set(player, other);
    other.sendMessage(`${player.displayName}:duelreq:`);
};

const inStage = (player: Player, stage: Stage): Duel | undefined => {
    const duel = duels.get(player);
    return duel?.stage === stage ? duel : undefined;
};

/** A click on a rule, or on a place something is worn, on the first screen: turned over for both. */
export const clickRule = (player: Player, button: number): void => {
    const duel = inStage(player, 'rules');
    if (!duel) {
        return;
    }
    const slot = SLOT_BUTTONS[button];
    const rule = ruleOfButton(button);
    if (slot) {
        duel.rules = toggleSlot(duel.rules, slot);
    } else if (rule) {
        const toggled = toggleRule(duel.rules, rule);
        if ('refusal' in toggled) {
            player.sendMessage(toggled.refusal);
            return;
        }
        duel.rules = toggled.rules;
    } else {
        return;
    }
    showRules(duel);
    changed(duel);
};

export const stake = (player: Player, slot: number, itemId: number, amount: number): void => {
    const duel = inStage(player, 'rules');
    if (!duel || player.inventory.items[slot]?.itemId !== itemId) {
        return;
    }
    if (findItem(itemId)?.tradable === false) {
        // UNVERIFIED (DA-4): the words are Lost City 377's
        player.sendMessage("You can't stake that item.");
        return;
    }
    const side = sideOf(duel, player);
    const next = offerMore(player.inventory.items, side.offer, slot, amount, stacks);
    if (next !== side.offer) {
        side.offer = next;
        changed(duel);
    }
};

export const unstake = (player: Player, place: number, itemId: number, amount: number): void => {
    const duel = inStage(player, 'rules');
    const side = duel && sideOf(duel, player);
    if (!side || side.offer[place]?.itemId !== itemId) {
        return;
    }
    side.offer = offerLess(side.offer, place, amount, stacks);
    changed(duel);
};

/**
 * Whether both have room for what the duel may bring them, told to both when one has not.
 * UNVERIFIED (DA-1): that it is asked, and the words of it, are Lost City 377's; that the room for one's own stake is asked too, so that all of
 * it always comes back to the inventory, is ours. A film of 2005-07 of a duel with a full inventory would settle it.
 */
const haveRoom = (duel: Duel): boolean => {
    for (const side of duel.sides) {
        const other = sideOf(duel, opponentOf(duel, side.player));
        const lacking = lacksRoom(side.player, duel.rules, side.offer, itemsOf(other));
        if (lacking) {
            const what = lacking === 'items' ? 'for the items removed.' : 'for the stake.';
            side.player.sendMessage(`You do not have enough space ${what}`);
            other.player.sendMessage(`Other player does not have enough space ${what}`);
            return false;
        }
    }
    return true;
};

/** Accept, on either screen. */
export const accept = (player: Player, stage: 'rules' | 'confirm'): void => {
    const duel = inStage(player, stage);
    if (!duel) {
        return;
    }
    const other = opponentOf(duel, player);
    if (duel.sides.some(each => isDying(each.player) || !inChallengeArea(each.player.position))) {
        // Dead or teleported meanwhile: the ring is no way out of either
        callOff(duel, null);
        return;
    }
    sideOf(duel, player).accepted = true;
    if (!sideOf(duel, other).accepted) {
        // On film: video sdZA8TBeCXM, 1 September 2006, at 2:12
        setStatus(duel, player, 'Waiting for other player...');
        setStatus(duel, other, 'Other player has accepted.');
        return;
    }
    if (duel.sides.some(side => !offerStillHeld(side.player.inventory.items, side.offer))) {
        callOff(duel, null);
        return;
    }
    if (!haveRoom(duel)) {
        if (stage === 'rules') {
            changed(duel);
        } else {
            callOff(duel, null);
        }
        return;
    }
    if (stage === 'confirm') {
        begin(duel);
        return;
    }
    duel.stage = 'confirm';
    const [first, second] = duel.sides;
    first.accepted = second.accepted = false;
    openConfirm(first.player, duel.rules, itemsOf(first), itemsOf(second));
    openConfirm(second.player, duel.rules, itemsOf(second), itemsOf(first));
};

/** A tile for each in a ring that takes them: anywhere in it, or side by side when neither may move. */
const placesFor = (duel: Duel): { ring: Area; tiles: [Position, Position] } | null => {
    const [first, second] = duel.sides.map(({ player }) => player);
    const players = [...activeWorld.playerList].filter(Boolean);
    for (const ring of hasRule(duel.rules, 'obstacles') ? OBSTACLE_RINGS : PLAIN_RINGS) {
        if (players.filter(player => areaContains(ring, player.position)).length >= RING_PLAYERS) {
            continue;
        }
        for (let attempt = 0; attempt < RING_PLAYERS; attempt++) {
            const one = freeTileIn(first, ring);
            const two = one && (hasRule(duel.rules, 'noMovement') ? tileBeside(first, one, ring) : freeTileIn(second, ring));
            if (one && two && !one.equals(two)) {
                return { ring, tiles: [one, two] };
            }
        }
    }
    return null;
};

const tileBeside = (player: Player, { x, y, level }: Position, ring: Area): Position | null => {
    const beside = [
        new Position(x + 1, y, level),
        new Position(x - 1, y, level),
        new Position(x, y + 1, level),
        new Position(x, y - 1, level),
    ];
    const from = new Position(x, y, level);
    return beside.find(tile => areaContains(ring, tile) && isFree(player, tile) && player.pathfinding.canMoveTo(from, tile)) ?? null;
};

const begin = (duel: Duel): void => {
    const places = placesFor(duel);
    if (!places) {
        callOff(duel, null);
        // On film: video TcrIr9O92sw, at 1:29
        const full =
            'All arenas of this type are full! Select another type of arena, try again in a few minutes or try a different server.';
        duel.sides.forEach(({ player }) => player.sendMessage(full, true));
        return;
    }
    // From here on a screen that closes ends nothing
    duel.stage = 'countdown';
    duel.sides.forEach(side => side.closed.unsubscribe());
    duel.sides.forEach(({ player, offer }) => layDown(player, duel.id, offer));
    duel.sides.forEach(({ player }, index) => {
        player.interfaceState.closeAllSlots();
        // On film, many times over
        player.sendMessage('Accepted stake and duel options.');
        enterRing(duel, player, places.ring, places.tiles[index]);
    });
    duel.sides.forEach(({ player }) => {
        player.outgoingPackets.showPlayerHintIcon(opponentOf(duel, player));
        player.save();
    });
    void fight(duel);
};

/** Whatever a player was at, and whatever was on its way to them, ends. */
const still = (player: Player): void => {
    player.interaction.cancel();
    player.walkingQueue.clear();
    loseBlowsOnTheWay(player);
};

/**
 * Puts one of the two in the ring, by the duel's rules, with its jingle.
 *
 * UNVERIFIED (MT-68): that jingle, duel_start, and the winner's, duel_win2, are Lost City 377's, with both moments; in none of 486 recordings, and on no
 * film here with its sound. A film of 2005-07 of a duel with its sound would settle both.
 */
const enterRing = (duel: Duel, player: Player, ring: Area, tile: Position): void => {
    const { rules } = duel;
    still(player);
    undress(player, rules);
    // Prayers and what a potion lent are left alone unless the rules say so (Jagex's own picture of the second screen)
    if (hasRule(rules, 'noPrayer')) {
        deactivateAllPrayers(player);
    }
    if (hasRule(rules, 'noDrinks')) {
        restoreStats(player, 'boosted');
    }
    if (hasRule(rules, 'noSpecials')) {
        setSpecialArmed(player, false);
    }
    player.teleport(tile);
    // UNVERIFIED (DA-4): both lines are Lost City 377's. A film of 2005-07 of either tried in a duel would settle it
    sideOf(duel, player).hold = player.lock.hold('encounter', {
        bounds: ring,
        message: "Coward! You can't teleport from a duel.",
        logoutMessage: "You can't log out during a duel.",
    });
    if (hasRule(rules, 'noMovement')) {
        // UNVERIFIED (DA-7): what a click on the ground is told; these are the second screen's words for the rule
        player.freeze(Number.POSITIVE_INFINITY, 'You can not move.');
    }
    player.showPlayerOption(FIGHT_OPTION, true);
    player.music.jingle('rs:duel_start');
};

/** Counts down, a tick a word (on film: video HFp6hOkiCns, 16 July 2006, 8:03 to 8:08), and stops a fight that will not end. */
const fight = async (duel: Duel): Promise<void> => {
    await schedule(1);
    for (const word of COUNTDOWN) {
        await schedule(1);
        if (duel.stage !== 'countdown') {
            return;
        }
        duel.sides.forEach(({ player }) => player.overhead(word));
    }
    duel.stage = 'fight';
    await schedule(LIMIT_TICKS);
    // One who is dying has lost, and is about to
    while (duel.stage === 'fight' && duel.sides.some(({ player }) => isDying(player))) {
        await schedule(1);
    }
    if (duel.stage === 'fight') {
        draw(duel, null);
        duel.sides.forEach(({ player }) => player.sendMessage('Your duel ended in an honourable draw.', true));
    }
};

/** Takes away what the ring put on a player, and gives back what a duel takes: Jagex's manual has both "healed". */
const restore = (player: Player): void => {
    still(player);
    player.freeze(0);
    player.outgoingPackets.hideHintIcon();
    player.showPlayerOption(FIGHT_OPTION, false);
    deactivateAllPrayers(player);
    setSpecialArmed(player, false);
    setSpecialEnergy(player, FULL_SPECIAL_ENERGY);
    curePoison(player);
    restoreStats(player);
    player.setRunEnergy(FULL_RUN_ENERGY);
};

const hospitalTile = (player: Player): Position =>
    freeTileIn(player, HOSPITAL) ?? new Position(HOSPITAL.x, HOSPITAL.y, HOSPITAL.level ?? 0);

/** Whole again where they stand, for one who is leaving the world: their next login takes them out of the ring. */
export const makeWhole = (player: Player): void => {
    restore(player);
    revive(player);
};

/** Takes a living player to the hospital, whole. */
export const bringOut = (player: Player): void => {
    makeWhole(player);
    player.teleport(hospitalTile(player));
    player.stopAnimation();
};

const showVictory = (winner: Player, loser: { name: string; level: number }, resigned: boolean): void => {
    openVictory(winner, loser, resigned, spoilsOf(winner));
    // The spoils stay in the winner's save, and are given at the next login, should they leave with the screen open
    const offLogout = winner.onLogout(() => closed.unsubscribe());
    const closed = winner.interfaceState.closed.subscribe(({ widget: { widgetId } }) => {
        if (widgetId === VICTORY_SCREEN.widgetId) {
            closed.unsubscribe();
            offLogout();
            claimSpoils(winner);
        }
    });
};

/** A duel is won: the loser is dying, or has resigned. `gone` is whichever of them is leaving the world as it is. */
const finish = (duel: Duel, winner: Player, resigned: boolean, gone: Player | null = null): void => {
    const loser = opponentOf(duel, winner);
    letGo(duel);
    // What does not fit an inventory falls where its owner stands, so both are taken out first
    const winnerDying = winner !== gone && isDying(winner);
    if (winner !== gone && !winnerDying) {
        bringOut(winner);
    }
    if (resigned) {
        bringOut(loser);
    }
    if (gone) {
        makeWhole(gone);
    }
    settle(duel.id, winner, loser);
    if (resigned) {
        takeBackOwn(loser);
    }
    putOnBoard(winner, loser);
    if (winner === gone) {
        // The spoils are in their save, for their next login
        return;
    }
    winner.sendMessage(resigned ? `Well done! ${loser.displayName} resigned!` : `Well done! You have defeated ${loser.displayName}!`);
    winner.music.jingle('rs:duel_win2');
    const beaten = { name: loser.displayName, level: loser.skills.getCombatLevel() };
    if (winnerDying) {
        wonDying.set(winner, () => showVictory(winner, beaten, resigned));
    } else {
        showVictory(winner, beaten, resigned);
    }
};

/** Nobody has won: each has their own back. */
const draw = (duel: Duel, gone: Player | null): void => {
    letGo(duel);
    for (const { player } of duel.sides) {
        if (player !== gone) {
            bringOut(player);
        }
        takeBackOwn(player);
        player.save();
    }
};

/**
 * A player leaves the world in the middle of a duel: the server stops, or their connection was lost and did not come back. One who
 * was dying has lost, and so has one whose opponent leaves so; otherwise there is no winner.
 */
const leaves = (duel: Duel, player: Player): void => {
    if (duel.stage === 'rules' || duel.stage === 'confirm') {
        callOff(duel, player);
        return;
    }
    if (duel.stage === 'over') {
        return;
    }
    const other = opponentOf(duel, player);
    if (isDying(player) || isDying(other)) {
        finish(duel, isDying(player) ? other : player, false, player);
        if (!isDying(player) && isDying(other)) {
            // The other's death is still to end, with nothing lost by it
            beaten.add(other);
        } else {
            takeBackOwn(player);
        }
        return;
    }
    draw(duel, player);
    // On film: video 17Hz8axv2hI, 13 February 2007
    other.sendMessage('Your opponent timed out, there was no winner!');
};

/** The trapdoors and the ways in, which are the ways out for one who gives up. */
export const forfeit = async (player: Player): Promise<void> => {
    const duel = duelInRing(player);
    if (!duel) {
        return;
    }
    if (duel.stage === 'countdown') {
        player.sendMessage('The duel has not started yet!');
        return;
    }
    if (hasRule(duel.rules, 'noForfeit')) {
        // UNVERIFIED (DA-7): the words are RuneScape 3's, by way of Lost City 377
        player.sendMessage('This duel cannot be forfeited.', true);
        return;
    }
    let sure = false;
    await dialogue([player], [options => titled('Do you wish to forfeit?', ['Yes', [execute(() => (sure = true))], 'No', []])]);
    if (sure && duel.stage === 'fight' && !duel.sides.some(side => isDying(side.player))) {
        finish(duel, opponentOf(duel, player), true);
    }
};

/** Whether a death is a duel's, and where it takes the player: the duel is lost by it, unless it was over before. */
export const diedInRing = (player: Player): Position | null => {
    const duel = duelInRing(player);
    if (duel) {
        finish(duel, opponentOf(duel, player), false);
        beaten.add(player);
    } else if (!wonDying.has(player) && !beaten.has(player)) {
        return null;
    }
    return hospitalTile(player);
};

/** A player who died in the ring is back at the hospital. */
export const backFromRing = (player: Player): void => {
    const show = wonDying.get(player);
    if (!beaten.delete(player) && !show) {
        return;
    }
    wonDying.delete(player);
    restore(player);
    takeBackOwn(player);
    show?.();
};
