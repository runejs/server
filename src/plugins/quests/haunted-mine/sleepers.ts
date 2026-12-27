import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import type { Area } from '@engine/world/map/area';
import { setPhase } from '@plugins/combat/core/boss';
import { startCombat } from '@plugins/combat/core/combat-loop';
import { combatStateOf, forgetAttackers, inCombat, isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { loseBlowsOnTheWay } from '@plugins/combat/core/departure';
import { huntTargets } from '@plugins/combat/core/hunt';
import { npcStrategy } from '@plugins/combat/core/strategies/npc';
import { npcsOf, whileWatched } from './while-watched';

/**
 * What lies about the mine and gets up: pickaxes, corpses, and hazes that are ghosts. hauntedmine_misc.rs2 for how they wake and lie down.
 *
 * WHOM they wake for is not Lost City's, which has them wake for anybody. In both recordings of the mine their players, of combat levels 114
 * and 126, stood within two tiles of them dozens of times, and none woke (OSRS 1768 and 1846): more than twice the level of what each
 * becomes, 50, 42 and 29. So they go by the game's own rule, with whoever hunts (CQ-104 g: settled, coordinator, 26 December 2026).
 */
interface Sleeper {
    awake: string;
    /** The level it then has, in the 435 cache. */
    level: number;
    wakes: number;
    liesDown: number;
    /** How far it strays, once up: Lost City's `wanderrange`. */
    strays: number;
    /** From the tick it wakes in to the one it lies down in: Old School's, by the ticks written down in Lost City (1434 to 1487, 6845 to 6898, 1677 to 1729). */
    staysUp: number;
    /** Whether it stays up for as long as it fights. */
    fightsOn?: true;
}

export const SLEEPERS: Record<string, Sleeper> = {
    // pickaxe_summon, and what Lost City saw it lie down with
    'rs:iron_pickaxe': { awake: 'rs:possessed_pickaxe', level: 50, wakes: 1446, liesDown: 1448, strays: 10, staysUp: 53 },
    // skeleton_summon and skeleton_sitdown
    'rs:corpse': { awake: 'rs:skeletal_miner', level: 42, wakes: 1443, liesDown: 1444, strays: 5, staysUp: 53, fightsOn: true },
    // bossghost_fade_in and bossghost_fade_out
    'rs:haze': { awake: 'rs:ghost:1549', level: 29, wakes: 1438, liesDown: 1439, strays: 8, staysUp: 52 },
};
const ASLEEP = Object.keys(SLEEPERS);

const NOTICES_WITHIN = 2;
/** The movement it gets up with is broken off two ticks on, and it strikes from the next (Old School's own, by the ticks written down in Lost City). */
const IS_UP_AFTER = 2;
const STRIKES_AFTER = 1;
// UNVERIFIED (CQ-104): how long one that still fights then stays up before it is asked again, Lost City's timer; nobody recorded one awake
const ASKED_AGAIN_AFTER = 50;

/** The galleries with the corpses and the glowing pools, the level above them, and the flooded one. */
export const SLEEPERS_LEVELS: Area[] = [
    { x: 2752, y: 4480, w: 64, h: 64, level: 0 },
    { x: 2752, y: 4544, w: 64, h: 64, level: 0 },
    { x: 2688, y: 4416, w: 64, h: 64, level: 0 },
];

const lieDown = (npc: Npc, asleep: string): void => {
    const { liesDown } = SLEEPERS[asleep];
    const state = combatStateOf(npc);
    for (const actor of [...state.attackers.keys(), ...state.damageLog.keys()]) {
        const theirs = combatStateOf(actor);
        if (theirs.target === npc) {
            theirs.target = null;
        }
    }
    state.target = null;
    npc.interaction.cancel();
    npc.haltRandomMovement();
    npc.walkingQueue.clear();
    npc.movementRadius = 0;
    setPhase(npc, asleep);
    forgetAttackers(npc);
    loseBlowsOnTheWay(npc);
    npc.playAnimation(liesDown);
};

const staysUpAWhile = (npc: Npc, asleep: string, ticks: number = SLEEPERS[asleep].staysUp): void => {
    npc.tickQueue.requestTicks({ ticks, type: QueueType.SOFT }).then(
        () => {
            if (isDying(npc) || npc.key !== SLEEPERS[asleep].awake) {
                return;
            }
            if (SLEEPERS[asleep].fightsOn && inCombat(npc)) {
                staysUpAWhile(npc, asleep, ASKED_AGAIN_AFTER);
            } else {
                lieDown(npc, asleep);
            }
        },
        // It died first, and is asleep when it comes back
        () => undefined,
    );
};

/** A ghost's fading in runs for eight ticks, and no blow is seen over it: it has to be ended, in a tick of its own before the first. */
const getsUp = async (npc: Npc, awake: string): Promise<void> => {
    await npc.tickQueue.requestTicks({ ticks: IS_UP_AFTER, type: QueueType.SOFT });
    if (npc.key === awake && !isDying(npc)) {
        npc.stopAnimation();
    }
    await npc.tickQueue.requestTicks({ ticks: STRIKES_AFTER, type: QueueType.SOFT });
};

const wake = (npc: Npc, player: Player): void => {
    const asleep = npc.key;
    const { awake, wakes, strays } = SLEEPERS[asleep];
    // The chase is bounded by it too, where a config has no max_range
    npc.movementRadius = strays;
    setPhase(npc, awake);
    setHitpoints(npc, maxHitpointsOf(npc));
    npc.playAnimation(wakes);
    npc.face(player, false);
    // Held where it is while it gets up, as in hauntedmine_misc.rs2: a haze strolls, and would be off on its way before it has turned on anybody
    npc.walkingQueue.clear();
    npc.delayManager.scriptDelay(IS_UP_AFTER + STRIKES_AFTER - 1).catch(() => undefined);
    staysUpAWhile(npc, asleep);
    getsUp(npc, awake).then(
        () => {
            if (npc.key === awake && !isDying(npc) && !isDying(player) && player.position.level === npc.position.level) {
                startCombat(npc, player, npcStrategy(npc));
            }
        },
        () => undefined,
    );
};

const mayWakeFor = (npc: Npc, player: Player): boolean => player.skills.getCombatLevel() <= 2 * SLEEPERS[npc.key].level;

export const sleepersWake = SLEEPERS_LEVELS.map(area => ({
    area,
    watch: whileWatched(area, () => {
        const sleepers = npcsOf([...ASLEEP, ...ASLEEP.map(key => SLEEPERS[key].awake)], area);
        return () => {
            for (const npc of sleepers) {
                if (!npc.exists || isDying(npc) || !(npc.key in SLEEPERS)) {
                    continue;
                }
                const [found] = huntTargets(npc, NOTICES_WITHIN, { anyLevel: true }).filter(player => mayWakeFor(npc, player));
                if (found) {
                    wake(npc, found);
                }
            }
        };
    }),
}));

/** Who bends for a pickaxe that lies there has it get up, however strong they are. */
export const takePickaxe: npcInteractionActionHandler = ({ player, npc }) => {
    if (npc.key in SLEEPERS) {
        wake(npc, player);
    }
};
