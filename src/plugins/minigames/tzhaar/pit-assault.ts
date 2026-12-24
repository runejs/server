import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import { PIT, PIT_DOOR, somewhereInPit } from './pit-places';
import { FROM_ANYWHERE } from './waves';

/**
 * What the TzHaar do with a round that will not end: "sending in at first a wave of level 22 Tz-Kih", then "a wave of level 45 Tz-Kek",
 * "finally, a large amount of level 90 Tok-Xil", "and after these, you will get constantly hit with 1's" (Jagex's manual, article 1990,
 * 9 December 2006). The 435 cache has the pit's own of just these three kinds, 2627 to 2632. They "attack random players" (the
 * RuneScape wiki, 11 February 2006).
 *
 * UNVERIFIED (TZ-13): when, how many, and where. A minute and a half, three and a half, and five and a half from the signal are the
 * OSRS wiki's, and the hits every tick; it has two kinds more between, so that the hits come two minutes after the Tok-Xil is ours.
 * Two for each still standing, anywhere in the pit, is 2009scape's. A film before 2008 of a round that long would settle all of it.
 */
const WAVES = [
    { after: 150, npcs: ['rs:tz_kih', 'rs:tz_kih:2628'] },
    { after: 350, npcs: ['rs:tz_kek', 'rs:tz_kek:2630'] },
    { after: 550, npcs: ['rs:tok_xil', 'rs:tok_xil:2632'] },
];
const HITS_AFTER = 750;
const SMALL_TZ_KEK = 'rs:tz_kek:2738';
const KINDS = new Set([...WAVES.flatMap(({ npcs }) => npcs), SMALL_TZ_KEK]);
/** A square of this many tiles a side about the door has all of the pit. */
const SEARCHED = 100;

/** Counts the rounds called off, so that a monster on its way into one does not come into the next. */
let round = 0;
/** How many of the waves this round has had. */
let wavesSent = 0;

const sentIn = (): Npc[] =>
    activeWorld.findNearbyNpcs(PIT_DOOR.pit, SEARCHED).filter(npc => npc.exists && KINDS.has(npc.key) && areaContains(PIT, npc.position));

const anyOf = (fighters: Player[]): Player => fighters[randomBetween(0, fighters.length - 1)];

const sendIn = async (key: string, fighters: Player[]): Promise<void> => {
    const target = anyOf(fighters);
    const inRound = round;
    const npc = await activeWorld.spawnNpc(key, somewhereInPit(target), 'SOUTH', 0, activeWorld.globalInstance, { respawn: false });
    if (inRound === round) {
        turnOn(npc, target, { leash: FROM_ANYWHERE });
    } else {
        npc.despawn();
    }
};

/** What comes so many ticks after the signal, for those who still stand. */
export const pressAssault = (sinceSignal: number, inPit: Player[]): void => {
    const fighters = inPit.filter(player => !isDying(player));
    if (fighters.length === 0 || sinceSignal < WAVES[0].after) {
        return;
    }
    const next = WAVES[wavesSent];
    if (next && sinceSignal >= next.after) {
        wavesSent++;
        for (const key of fighters.flatMap(() => next.npcs)) {
            void sendIn(key, fighters);
        }
    }
    // One whose player has fallen goes for another
    for (const npc of sentIn()) {
        if (!isDying(npc) && combatStateOf(npc).target === null) {
            turnOn(npc, anyOf(fighters), { leash: FROM_ANYWHERE });
        }
    }
    if (sinceSignal >= HITS_AFTER) {
        fighters.forEach(player => dealDamage(player, { damage: 1 }));
    }
};

export const callOffAssault = (): void => {
    round++;
    wavesSent = 0;
    sentIn().forEach(npc => npc.despawn());
};
