import type { CacheRef } from '@engine/config/cache-refs';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { combatStateOf, maxHitpointsOf, setHitpoints } from '../combat/core/combat-state';
import { callOffRetreat } from '../combat/core/retreat';
import { turnOn } from '../combat/core/turn-on';
import { fightOf } from './boss-fight';

/**
 * A boss that is not killed but weakened, then finished by something the player says: Delrith brought to nothing
 * becomes Weakened Delrith, and only the right incantation banishes him; the wrong one restores him at full
 * hitpoints and the fight goes on. The boss's content spares it at defeat (`npc_defeat`) and hands it here.
 */
export interface WeakenedStep {
    /** The NPC the boss becomes while weakened (Weakened Delrith, who has no Attack). */
    into: string;
    /** A sound the player hears as the boss weakens (Delrith's portal opening). */
    sound?: CacheRef;
    /**
     * How many ticks the boss stays weakened before it is itself again, at full hitpoints, unless the
     * player has finished it by then. For ever when absent.
     */
    lasts?: number;
    /**
     * Asks the player for the answer: true when right, false when wrong, null when they did not answer (the chatbox
     * closed: walked off, or a hit closed it). Unanswered, the boss stays weakened and may be asked again.
     */
    ask: (player: Player) => Promise<boolean | null>;
    /** A wrong answer: the boss's animation and the box the player reads as it rises again. */
    wrong: { animation?: number; message: string };
    /**
     * The right answer: the boss's animation and sound (after `delay` client cycles), the boxes the player reads, and
     * the ticks before it is gone. A `held` first box has no "Click here to continue": the game times it, and the
     * next box replaces it. `gone` plays as the boss is taken away, before the boxes after the first.
     */
    right: {
        animation?: number;
        sound?: { id: CacheRef; delay?: number };
        messages: string[];
        held?: boolean;
        ticks: number;
        gone?: (npc: Npc, player: Player) => void;
    };
}

interface Weakened {
    player: Player;
    boss: string;
    step: WeakenedStep;
    asking: boolean;
}

const weakened = new WeakMap<Npc, Weakened>();

/** Whether an NPC is a boss lying weakened. */
export const isWeakened = (npc: Npc): boolean => weakened.has(npc);

// The dialogue engine takes a line's kind from its function's parameter name: `text` is a plain box
const box = (player: Player, message: string, held = false): Promise<boolean> =>
    dialogue([player], [(text: unknown) => message], held ? { held: true } : undefined);

/**
 * Weakens a boss brought to nothing: nobody fights it from now on, and the tick after the blow it becomes its weakened form, is heard to,
 * and the player is asked. It does not stir from its tile until it is finished or rises (OSRS recording 1843, t10167 to t10209).
 */
export const weaken = (npc: Npc, player: Player, step: WeakenedStep): void => {
    for (const actor of [npc, player]) {
        const state = combatStateOf(actor);
        if (state.target === npc || state.target === player) {
            state.target = null;
        }
    }
    combatStateOf(npc).laidLow = true;
    // The blow that brings it to nothing has it run from the player, or turn on them, before that is known: neither goes on
    callOffRetreat(npc);
    npc.interrupt('interaction');
    npc.interaction.cancel();
    npc.haltRandomMovement();
    npc.walkingQueue.clear();
    const state: Weakened = { player, boss: npc.key, step, asking: true };
    weakened.set(npc, state);
    void sink(npc, state);
};

const sink = async (npc: Npc, state: Weakened): Promise<void> => {
    const { player, step } = state;
    await activeWorld.ticks(1);
    if (weakened.get(npc) !== state || !npc.exists) {
        return;
    }
    npc.changeType(step.into);
    if (step.sound !== undefined) {
        player.playSound(step.sound);
    }
    if (step.lasts !== undefined) {
        void wearOff(npc, state, step.lasts);
    }
    state.asking = false;
    void askAgain(npc, player);
};

/** Left weakened too long, the boss is itself again: an answer still being given then is too late. */
const wearOff = async (npc: Npc, state: Weakened, ticks: number): Promise<void> => {
    await activeWorld.ticks(ticks);
    if (weakened.get(npc) !== state || !npc.exists) {
        return;
    }
    weakened.delete(npc);
    rise(npc, state);
};

/**
 * Asks the player again (the weakened form's own option, Delrith's Banish), unless they are being asked already or
 * the boss is not theirs to finish.
 */
export const askAgain = async (npc: Npc, player: Player): Promise<void> => {
    const state = weakened.get(npc);
    if (!state || state.player !== player || state.asking) {
        return;
    }
    state.asking = true;
    let answer: boolean | null;
    try {
        answer = await state.step.ask(player);
    } finally {
        state.asking = false;
    }
    if (answer === null || weakened.get(npc) !== state) {
        return;
    }
    weakened.delete(npc);
    if (answer) {
        await finish(npc, state);
    } else {
        await restore(npc, state);
    }
};

/** The boss itself again, at full hitpoints. */
const healed = (npc: Npc, boss: string): void => {
    npc.changeType(boss);
    delete combatStateOf(npc).laidLow;
    npc.resumeWandering();
    combatStateOf(npc).maxHitpoints = npc.skills.hitpoints.level;
    setHitpoints(npc, maxHitpointsOf(npc));
};

/** The fight over again, as from a fresh boss: one that leaves the player alone until struck does so now too. */
const fightOn = (npc: Npc, player: Player): void => {
    const fight = fightOf(npc);
    if (fight) {
        fight.begin();
    } else {
        turnOn(npc, player);
    }
};

const rise = (npc: Npc, { player, boss }: Weakened): void => {
    healed(npc, boss);
    fightOn(npc, player);
};

/**
 * Risen after a wrong answer, the fight goes on once the box saying so is gone.
 *
 * Delrith then waits to be struck, as at the fight's start. On a video uploaded 5 January 2007 (rjQprrDDUfE, 5:57 to 6:01) the
 * box is clicked away, he stands there, the player's blow lands and only then does he strike back; Lost City 377 cites it for
 * the same ("On restore Delrith does not keep attacking you"). It shows the quest before its rework of 2006; one after it, of
 * 12 April 2007 (dNKWBS7xVls, 1:04 to 1:07), has him stand for nearly six ticks too, up to where it is cut.
 */
const restore = async (npc: Npc, { player, boss, step }: Weakened): Promise<void> => {
    healed(npc, boss);
    if (step.wrong.animation !== undefined) {
        npc.playAnimation(step.wrong.animation);
    }
    await box(player, step.wrong.message);
    // Struck down again meanwhile, he is asked about afresh
    if (npc.exists && !weakened.has(npc)) {
        fightOn(npc, player);
    }
};

const finish = async (npc: Npc, { player, step }: Weakened): Promise<void> => {
    const { right } = step;
    if (right.animation !== undefined) {
        npc.playAnimation(right.animation);
    }
    if (right.sound) {
        player.playSound(right.sound.id, 1, right.sound.delay ?? 0);
    }
    const [first, ...rest] = right.messages;
    if (first) {
        void box(player, first, right.held);
    }
    await activeWorld.ticks(right.ticks);
    const fight = fightOf(npc);
    if (npc.exists) {
        npc.despawn();
    }
    right.gone?.(npc, player);
    for (const message of rest) {
        await box(player, message);
    }
    await fight?.won();
};
