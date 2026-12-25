import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { inWilderness } from '@plugins/combat/core/areas';
import { isDying } from '@plugins/combat/core/combat-state';
import { revive } from '@plugins/combat/core/death';
import { type FightGround, setFightGround } from '@plugins/combat/core/pvp-terms';
import { showRedSkull } from '@plugins/combat/core/skull';
import { setNoEventsRule } from '@plugins/random-events/core/events';
import { logger } from '@runejs/common';
import { casteName } from './caste';
import { owe, payDues } from './dues';
import { MEJ_KAH, kahSays } from './mej-kah';
import { callOffAssault, pressAssault } from './pit-assault';
import { inWaitingRoom, somewhereInPit } from './pit-places';
import { isViewing, stopViewing, viewersNow } from './viewing-orb';

/**
 * The TzHaar Fight Pit (19 September 2005): everybody against everybody, on the city's own ground, till one is left. Jagex's manual,
 * article 1990, 9 December 2006, and two films of March 2007 (SofE4ylLApU, the 24th; toS7kJ6gNps, the 8th):
 * - "as soon as there are 2 or more people waiting, the game will begin": all of them are set down about the pit, and are to wait for
 *   TzHaar-Mej-Kah's signal. They have Attack on each other from the first, and the champion's name on their screens;
 * - at the signal, 30.7 seconds on (film), the count of foes comes under it;
 * - one who falls is back in the waiting room with all they had; whoever goes out is out of it;
 * - the last is champion, with a red skull. "They stay in the pit for next fight", or leave through the fire wall and are paid: "more
 *   fights the more TokKul they get" (Mej-Kah), the combat levels of all who fell added up, not of those who walked out (the
 *   RuneScape wiki, 19 March 2007).
 *
 * UNVERIFIED (TZ-9): the pause between a win and the next round. On the film of the 24th it is between 19 and 34 seconds; a film of a
 * champion who stays in the pit would settle it.
 */
type Stage = 'open' | 'gathered' | 'fight';

const OVERLAY = { widgetId: 373, champion: 0, foes: 2 };
/** The foes left, which the overlay counts: at none it says "You're the Winner!". */
const FOES_VARP = 560;
const FIRST_CHAMPION = 'TzHaar-Xil-Huz';
const LAST_STANDING_JINGLE = 'rs:jingle_75';
const PLAYERS_NEEDED = 2;
const SIGNAL_AFTER = 51;
const PAUSE = 50;
/** The TokKul a champion has won and not yet come out for. */
const OWED_KEY = 'tzhaarFightPitTokkul';

let stage: Stage = 'open';
let championName = FIRST_CHAMPION;
/** Everybody in the pit to fight, or who has won there and stayed. */
const inside = new Set<Player>();
/** The combat levels of all who have fallen this round. */
let fallen = 0;
let signalAt = 0;
let nextRoundAt = 0;

export const isInPitFight = (player: Player): boolean => inside.has(player);
export const currentChampion = (): string => championName;

const showFoes = (player: Player, foes: number | null): void => {
    if (foes !== null) {
        player.outgoingPackets.updateClientConfig(FOES_VARP, foes);
    }
    player.modifyWidget(OVERLAY.widgetId, { childId: OVERLAY.foes, hidden: foes === null });
};

/** Those a round takes in: whoever is in the waiting room or looking into its orb, but for one on the way through its door. */
const waiting = (): Player[] =>
    activeWorld.playerList.filter(
        player => player && (inWaitingRoom(player) || isViewing(player)) && !isDying(player) && !player.lock.has('cutscene'),
    );

const gather = (): void => {
    for (const player of waiting()) {
        stopViewing(player);
        inside.add(player);
        player.interaction.cancel();
        player.walkingQueue.clear();
        player.teleport(somewhereInPit(player));
        player.showPlayerOption('Attack', true);
    }
    fallen = 0;
    stage = 'gathered';
    signalAt = activeWorld.currentTick + SIGNAL_AFTER;
    for (const player of inside) {
        player.interfaceState.openScreenOverlayWidget(OVERLAY.widgetId);
        player.modifyWidget(OVERLAY.widgetId, { childId: OVERLAY.champion, text: `Current Champion: ${championName}` });
        showFoes(player, null);
        void kahSays(player, 'wait');
    }
};

const giveSignal = (): void => {
    stage = 'fight';
    for (const player of inside) {
        showFoes(player, inside.size - 1);
        void kahSays(player, 'fight');
    }
};

const kah = (): Npc | undefined => activeWorld.npcList.find(npc => npc?.exists && npc.key === MEJ_KAH);

const crown = (winner: Player): void => {
    championName = casteName(winner);
    winner.savedMetadata[OWED_KEY] = (Number(winner.savedMetadata[OWED_KEY]) || 0) + fallen;
    winner.modifyWidget(OVERLAY.widgetId, { childId: OVERLAY.champion, text: `Current Champion: ${championName}` });
    winner.music.jingle(LAST_STANDING_JINGLE);
    void markChampion(winner);
    kah()?.say(`${championName} is the champion!`);
};

/**
 * "You will have the 'red skull' mark to show everyone else" (article 1990).
 *
 * UNVERIFIED (TZ-10): how long. An hour is the OSRS wiki's, and that logging out ends it; of what else does there (a teleport, other
 * armour, an overhead prayer, a monster's blow) nothing says since when, and it is left out. A film of a champion about town would help.
 */
const SKULL_TICKS = 6000;
const skulledAt = new WeakMap<Player, number>();
const markChampion = async (player: Player): Promise<void> => {
    const now = activeWorld.currentTick;
    skulledAt.set(player, now);
    showRedSkull(player, true);
    await activeWorld.ticks(SKULL_TICKS);
    if (skulledAt.get(player) === now) {
        showRedSkull(player, false);
    }
};

/** One fewer in the pit: the count goes down for the rest, and the last of them has won. */
const oneFewer = (): void => {
    if (stage === 'gathered' && inside.size < PLAYERS_NEEDED) {
        // Too few to fight before the signal came: whoever is left waits there for more
        stage = 'open';
        nextRoundAt = activeWorld.currentTick;
        return;
    }
    if (stage !== 'fight') {
        return;
    }
    for (const player of inside) {
        showFoes(player, inside.size - 1);
    }
    if (inside.size < PLAYERS_NEEDED) {
        callOffAssault();
        stage = 'open';
        nextRoundAt = activeWorld.currentTick + PAUSE;
        const [last] = inside;
        // The last two can fall together, and then nobody has won
        if (last && !isDying(last)) {
            crown(last);
        }
    }
};

const takeOut = (player: Player): boolean => {
    if (!inside.delete(player)) {
        return false;
    }
    player.interfaceState.closeScreenOverlayWidget(OVERLAY.widgetId);
    // Who teleported from here into the Wilderness has been given it there already
    player.showPlayerOption('Attack', inWilderness(player.position));
    return true;
};

/**
 * A player has fallen in the pit: whether they were in it.
 *
 * UNVERIFIED (TZ-11): that a champion who falls in a later round has lost the TokKul they had not come out for. "If you are the
 * champion and leave the pits (by passing through the fire wall), you will be rewarded" (article 1990). A film of a champion beaten
 * after a win would settle it.
 */
export const falls = (player: Player): boolean => {
    const level = player.skills.getCombatLevel();
    if (!takeOut(player)) {
        return false;
    }
    delete player.savedMetadata[OWED_KEY];
    fallen += level;
    oneFewer();
    return true;
};

/** A champion is out of the pit: what they have won is due to them, now or, should they be leaving the world, as they come back. */
export const settleWith = (player: Player, after = 1): void => {
    owe(player, { tokkul: Number(player.savedMetadata[OWED_KEY]) || 0 });
    delete player.savedMetadata[OWED_KEY];
    void payDues(player, after);
};

/** A player goes out of the pit alive, by whatever way. */
export const goesOut = (player: Player): void => {
    if (takeOut(player)) {
        settleWith(player);
        oneFewer();
    }
};

/** A player leaves the world. One struck down has fallen, and is saved whole: a server may stop before their death is over. */
export const leavesWorld = (player: Player): void => {
    if (isInPitFight(player) && isDying(player)) {
        falls(player);
        revive(player);
        return;
    }
    goesOut(player);
};

const turn = (): void => {
    const now = activeWorld.currentTick;
    if (stage === 'open' && now >= nextRoundAt) {
        const more = waiting().length;
        if (more > 0 && more + inside.size >= PLAYERS_NEEDED) {
            gather();
        }
    } else if (stage === 'gathered' && now >= signalAt) {
        giveSignal();
    } else if (stage === 'fight') {
        pressAssault(now - signalAt, [...inside]);
    }
};

let keepingTime = false;

/** Runs the rounds for as long as there is anybody in the waiting room or the pit. */
export const keepTime = async (): Promise<void> => {
    if (keepingTime) {
        return;
    }
    keepingTime = true;
    const anybody = (): boolean =>
        inside.size > 0 || viewersNow().length > 0 || activeWorld.playerList.some(player => player && inWaitingRoom(player));
    try {
        while (anybody()) {
            try {
                turn();
            } catch (error) {
                // One turn's fault ends no round: the next is taken all the same
                logger.error("Error in the Fight Pit's round", error);
            }
            await activeWorld.ticks(1);
        }
    } finally {
        keepingTime = false;
    }
};

const ground: FightGround = (player, other) => {
    if (!inside.has(player) || !inside.has(other)) {
        return undefined;
    }
    // UNVERIFIED (TZ-12): the words are 2009scape's; the films show no attack before the signal. One that does would settle them
    return stage === 'fight' ? { allowed: true } : { refusal: "The fight hasn't started yet." };
};
setFightGround('tzhaar-fight-pit', ground);

// UNVERIFIED (MR-90): that no random event comes to one in the pit. No source names it; it is a fight between players, as the Duel Arena and
// Castle Wars are, which Lost City 377 keeps free of them from film. A film of somebody thrown out of a pit, or left alone in it, would settle it
setNoEventsRule('tzhaar-fight-pit', isInPitFight);
