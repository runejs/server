import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';

/**
 * Where Tamayu hunts the Shaikahan, away from the map: one place for everybody who watches. A pair of them strikes every three ticks for as
 * long as the world stands, and a second pair a little to the east plays the end. OSRS 75, t4523 to 4547 and t4599 to 4630, whose movements
 * and sounds these are; tbwt_tamayu.rs2 has a stab for the spear and other cries.
 *
 * The first pair fights on during the end, and is not heard there (t4616 to 4628): only by those within three tiles of it, as Lost City has it.
 */
export const ARENA: Area = { x: 2512, y: 4544, w: 48, h: 64, level: 0 };

const FIGHTERS = { tamayu: 'rs:tamayu:1169', beast: 'rs:the_shaikahan:1173', near: { x: 2523, y: 4567 } };
const AT_THE_END = { tamayu: 'rs:tamayu:1170', beast: 'rs:the_shaikahan:1173', near: { x: 2541, y: 4565 } };

// UNVERIFIED (CQ-109 h): the beast does not fall. At the last thrust the recording has its flinch again, with the cry of its death (t4625),
// and nothing after; Lost City has it fall and lie there (1202). A film of the end from 2004 to 2007 would settle which it was then.
const Seq = { thrusts: 428, wardsOff: 430, claws: 1199, isHit: 1200 };
const Sound = {
    spear: 'rs:sound/staff_crush',
    beastStrikes: 'rs:sound/beast_attack',
    beastHit: 'rs:sound/beast_hit',
    beastDies: 'rs:sound/beast_death',
    cries: ['rs:sound/human_hit', 'rs:sound/human_hit2', 'rs:sound/human_hit3'],
} as const;
const JINGLE = 'rs:tbwt_hunting';

export const BLOW_TICKS = 3;
/** Lost City's count: with every fifth blow the end may begin, so whoever will see it sees one to five pictures of the fight before. */
const BLOWS_ROUND = 5;

const now = (): number => activeWorld.currentTick;
export const isBlowTick = (tick: number = now()): boolean => tick % BLOW_TICKS === 0;
export const isLastOfRound = (tick: number = now()): boolean => Math.floor(tick / BLOW_TICKS) % BLOWS_ROUND === 0;

const watchers = (): Player[] =>
    activeWorld.playerList.filter((player): player is Player => !!player && areaContains(ARENA, player.position));
const HEARD_WITHIN = 3;
const heard = (sound: (typeof Sound)[Exclude<keyof typeof Sound, 'cries'>] | (typeof Sound)['cries'][number]): void =>
    watchers()
        .filter(({ position: { x, y } }) => Math.max(Math.abs(x - FIGHTERS.near.x), Math.abs(y - FIGHTERS.near.y)) <= HEARD_WITHIN)
        .forEach(player => player.playSound(sound));

/** One of a pair: there are two beasts of the same kind, so by where they stand. */
const WITHIN = 2;
const fighter = (key: string, { x, y }: { x: number; y: number }): Npc | undefined =>
    activeWorld.npcList.find(
        npc => npc?.exists && npc.key === key && Math.abs(npc.position.x - x) <= WITHIN && Math.abs(npc.position.y - y) <= WITHIN,
    ) ?? undefined;
const pairOf = ({ tamayu, beast, near }: typeof FIGHTERS): { tamayu?: Npc; beast?: Npc } => {
    const pair = { tamayu: fighter(tamayu, near), beast: fighter(beast, near) };
    return pair;
};

const thrust = ({ tamayu, beast }: ReturnType<typeof pairOf>): void => {
    tamayu?.playAnimation(Seq.thrusts);
    beast?.playAnimation(Seq.isHit);
};

let lastBlow = -1;

/** The blow of this tick, if there is one and it has not fallen yet. Whoever is taken on to the end in it still hears it (t4613). */
export const blowFalls = (): void => {
    if (!isBlowTick() || lastBlow === now()) {
        return;
    }
    lastBlow = now();
    const pair = pairOf(FIGHTERS);
    if (pair.tamayu && pair.beast) {
        pair.tamayu.face(pair.beast.position.copy(), false);
        pair.beast.face(pair.tamayu.position.copy(), false);
    }
    if (randomBetween(0, 1) === 0) {
        thrust(pair);
        heard(Sound.spear);
        heard(Sound.beastHit);
    } else {
        pair.tamayu?.playAnimation(Seq.wardsOff);
        pair.beast?.playAnimation(Seq.claws);
        heard(Sound.beastStrikes);
        heard(Sound.cries[randomBetween(0, Sound.cries.length - 1)]);
    }
};

let isFighting = false;

/** The fight, for as long as there is anybody to see it; its blows fall by the world's clock, so nobody can tell that it ever stood still. */
export const goesOnFighting = async (): Promise<void> => {
    if (isFighting) {
        return;
    }
    isFighting = true;
    try {
        while (watchers().length) {
            blowFalls();
            await activeWorld.ticks(1);
        }
    } finally {
        isFighting = false;
    }
};

/** The four thrusts of the end, each so many ticks after it began: what he calls out with them, and the last of them kills. */
const LAST_THRUSTS: { at: number; says?: string; jingle?: true; kills?: true }[] = [
    { at: 3, says: 'The end approaches, Shaikahan!' },
    { at: 6 },
    { at: 9, says: 'Gods! Witness this triumph!', jingle: true },
    { at: 12, kills: true },
];
export const END_TICKS = 17;

let endBegan = -1;

const looksAlong = (npc: Npc | undefined, north: number): void => {
    npc?.face(new Position(npc.position.x, npc.position.y + north, npc.position.level), false);
};

/** The end, as it begins on this tick: once for all who come to it together. */
export const endBegins = async (): Promise<void> => {
    if (endBegan === now()) {
        return;
    }
    const began = now();
    endBegan = began;
    const seers = (): Player[] => watchers().filter(({ position }) => position.x >= AT_THE_END.near.x - 8);
    for (const { at, says, jingle, kills } of LAST_THRUSTS) {
        await activeWorld.ticks(began + at - now());
        const pair = pairOf(AT_THE_END);
        // He to the north and it to the south, each past the other (npc_facesquare, Lost City)
        looksAlong(pair.tamayu, 1);
        looksAlong(pair.beast, -8);
        thrust(pair);
        if (says) {
            pair.tamayu?.say(says);
        }
        for (const player of seers()) {
            player.playSound(Sound.spear);
            player.playSound(kills ? Sound.beastDies : Sound.beastHit);
            if (jingle) {
                player.music.jingle(JINGLE);
            }
        }
    }
};
