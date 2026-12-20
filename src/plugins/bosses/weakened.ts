import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { combatStateOf, maxHitpointsOf, setHitpoints } from '../combat/core/combat-state';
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
    /**
     * Asks the player for the answer: true when right, false when wrong, null when they did not answer (the chatbox
     * closed: walked off, or a hit closed it). Unanswered, the boss stays weakened and may be asked again.
     */
    ask: (player: Player) => Promise<boolean | null>;
    /** A wrong answer: the boss's animation and the box the player reads as it rises again. */
    wrong: { animation?: number; message: string };
    /** The right answer: the boss's animation, the boxes the player reads, and the ticks before it is gone. */
    right: { animation?: number; messages: string[]; ticks: number };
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
const box = (player: Player, message: string): Promise<boolean> => dialogue([player], [(text: unknown) => message]);

/**
 * Weakens a boss brought to nothing: nobody fights it, it becomes its weakened form, and the player is asked at once.
 */
export const weaken = (npc: Npc, player: Player, step: WeakenedStep): void => {
    for (const actor of [npc, player]) {
        const state = combatStateOf(actor);
        if (state.target === npc || state.target === player) {
            state.target = null;
        }
    }
    const boss = npc.key;
    npc.changeType(step.into);
    weakened.set(npc, { player, boss, step, asking: false });
    void askAgain(npc, player);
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

// How long a restored boss waits before it fights again, unless the box saying so is read sooner: a hit closes the box
const RISES_AFTER_TICKS = 5;

const restore = async (npc: Npc, { player, boss, step }: Weakened): Promise<void> => {
    npc.changeType(boss);
    combatStateOf(npc).maxHitpoints = npc.skills.hitpoints.level;
    setHitpoints(npc, maxHitpointsOf(npc));
    if (step.wrong.animation !== undefined) {
        npc.playAnimation(step.wrong.animation);
    }
    await Promise.race([box(player, step.wrong.message), activeWorld.ticks(RISES_AFTER_TICKS)]);
    if (!npc.exists) {
        return;
    }
    turnOn(npc, player);
    // The fight's phases start over from the first, as from a fresh boss
    fightOf(npc)?.enter(0);
};

const finish = async (npc: Npc, { player, step }: Weakened): Promise<void> => {
    if (step.right.animation !== undefined) {
        npc.playAnimation(step.right.animation);
    }
    const [first, ...rest] = step.right.messages;
    if (first) {
        void box(player, first);
    }
    await activeWorld.ticks(step.right.ticks);
    const fight = fightOf(npc);
    if (npc.exists) {
        npc.despawn();
    }
    for (const message of rest) {
        await box(player, message);
    }
    await fight?.won();
};
