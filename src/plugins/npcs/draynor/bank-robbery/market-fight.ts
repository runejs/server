import type { ActorStep, Step, Tile } from '@engine/world/actor/player/cutscene/schema';

/**
 * The fight that goes on by the market all through the robbery: the guard catches Cool Mom227 with her hands in a stall.
 * It is fought afresh each time the tape is shown, on the films of 2006 as in the recording, and may end with either of
 * them dead before the tape is over.
 */
export const THIEF = 'cool_mom227';
export const MARKET_GUARD = 'market_guard';

interface Fighter {
    hitpoints: number;
    swings: number[];
    attack: number;
    block: number;
    /** What each swing did in the recording (0 for none): a swing takes one of them. */
    damages: number[];
}

const every = (ticks: number, from: number, to: number): number[] =>
    Array.from({ length: Math.floor((to - from) / ticks) + 1 }, (_, index) => from + index * ticks);

const times = (count: number, damage: number): number[] => new Array<number>(count).fill(damage);

// UNVERIFIED (MT-37): how often each hits, and how hard, is the tally of one showing (OSRS recording 321); several films of
// 2006 counted swing by swing would settle it. The hitpoints are what its health bars come to.
const FIGHTERS: Record<string, Fighter> = {
    [MARKET_GUARD]: {
        hitpoints: 22,
        swings: every(5, 14, 154),
        attack: 401, // human_blunt_pound
        block: 388, // human_sword_def
        damages: [...times(18, 0), ...times(5, 1), ...times(3, 2), ...times(3, 3)],
    },
    [THIEF]: {
        hitpoints: 26,
        swings: every(4, 17, 157),
        attack: 422, // human_unarmedpunch
        block: 425, // human_unarmed_def
        damages: [...times(20, 0), ...times(11, 1), ...times(3, 2), ...times(2, 3)],
    },
};
const DEATH = 836; // human_death
const DIES_AFTER = 1;
const GONE_AFTER = 3;

/** The fight's steps up to `until`, with `random` (0 to 1) rolling its hits. Whoever dies leaves bones on their tile. */
export const marketFight = (random: () => number, stands: Record<string, Tile>, until: number): Step[] => {
    const left = new Map(Object.entries(FIGHTERS).map(([name, { hitpoints }]) => [name, hitpoints]));
    const steps: Step[] = [];
    let landing: { on: string; damage: number }[] = [];
    for (let at = 0; at < until; at++) {
        const doing = new Map<string, ActorStep>();
        const does = (actor: string, what: Partial<ActorStep>): void => {
            doing.set(actor, { ...doing.get(actor), ...what, at, actor });
        };
        for (const { on, damage } of landing) {
            const { hitpoints } = FIGHTERS[on];
            const remaining = Math.max(0, left.get(on)! - damage);
            left.set(on, remaining);
            does(on, { hit: { damage, left: remaining, of: hitpoints } });
        }
        const dead = landing.map(({ on }) => on).filter(name => left.get(name) === 0);
        landing = [];
        if (dead.length !== 0) {
            steps.push(...doing.values());
            for (const actor of dead) {
                steps.push({ at: at + DIES_AFTER, actor, anim: DEATH });
            }
            for (const actor of dead) {
                steps.push({ at: at + GONE_AFTER, actor, despawn: true });
                steps.push({ at: at + GONE_AFTER, groundItem: { add: { item: 'rs:bones', at: stands[actor] } } });
            }
            return steps.filter(step => step.at < until);
        }
        const swinging = Object.keys(FIGHTERS).filter(name => FIGHTERS[name].swings.includes(at));
        for (const attacker of swinging) {
            const { attack, damages } = FIGHTERS[attacker];
            const target = attacker === THIEF ? MARKET_GUARD : THIEF;
            does(attacker, { anim: attack });
            if (!swinging.includes(target)) {
                does(target, { anim: FIGHTERS[target].block });
            }
            landing.push({ on: target, damage: damages[Math.floor(random() * damages.length)] });
        }
        steps.push(...doing.values());
    }
    return steps;
};
