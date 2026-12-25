import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { queueHit, showBlock } from '@plugins/combat/core/hits';
import { type ProjectileProfile, fireProjectile, flightCycles, flightDistance, flightTicks } from '@plugins/combat/core/projectiles';
import { withinMeleeReach } from '@plugins/combat/core/reach';
import { npcMagicRoll, npcMeleeRoll, npcRangedRoll, resolveMelee, resolveSwing } from '@plugins/combat/core/rolls';
import { playFightSound } from '@plugins/combat/core/sounds';
import { freeTileAround } from '@plugins/combat/core/squares';
import { turnOn } from '@plugins/combat/core/turn-on';
import { comesIn } from './comes-in';
import { FROM_ANYWHERE, HEALER, HEALERS_COME_AT, JAD } from './waves';

/**
 * TzTok-Jad and the Yt-HurKot who heal him. Jagex's manual (article 1991, 12 September 2006) has his ways: he "will go up on his back
 * legs" for his magic, "slam his feet down to the ground" for his ranged attack, which "will come from above", and strikes only one
 * who stands next to him; and one has to "'protect' against the attack in time". The ticks are OSRS's, from 108 of his attacks
 * recorded (captures 3276, 83, 1141 and 552).
 *
 * He shows which it is, and looses it three ticks later: a prayer lit by then stops it (44 of 48 recorded), one lit in the tick after
 * does not (0 of 2). From afar it is the one or the other evenly (49 to 56).
 */
const LOOSES_AFTER = 3;
const EVERY_TICKS = 8;
const AFTER_A_BITE = 4;
/**
 * 97: "All of TzTok-Jad's attacks can deal up to 97 damage" (the RuneScape wiki from 18 May 2007, after "93" and "96" that spring).
 *
 * UNVERIFIED (TZ-17): that all of it was so in 2006, and that his magic does two less, which is OSRS's (95, as his level and bonus give
 * it). That wiki had "over 99" from July to October 2006, and Tip.it on 12 October 2006 that he "can one-hit all but the very best (90+
 * hp)". A film of him striking somebody of 98 or 99 hitpoints without a prayer would settle it.
 */
const MAX_HIT = { magic: 95, ranged: 97, melee: 97 };

const REARS_UP = { animation: 2656, sound: 159 };
/** Three fires in a row, each a little after the other, from over his head. */
export const FIRES: { graphic: number; profile: ProjectileProfile }[] = [
    [448, 2, 16],
    [449, 6, 16],
    [450, 10, 18],
].map(([graphic, delay, length]) => ({
    graphic,
    profile: { startHeight: 128, endHeight: 31, delay, slope: 16, length, offset: 32, step: 8 },
}));
const FIRE_LEAVES = { graphic: 447, height: 512, sound: 162 };
const BURST = 157;
const BURST_SOUND = 163;

const SLAMS = 2652;
const ROCKS = { graphic: 451, height: 92, landsAfter: 2, burstDelay: 60 };

const BITES = { animation: 2655, sound: 408 };

const fire = async (jad: Npc, target: Player): Promise<void> => {
    const distance = flightDistance(jad, target);
    const landing = flightCycles(FIRES[0].profile, distance);
    jad.playGraphics({ id: FIRE_LEAVES.graphic, delay: 0, height: FIRE_LEAVES.height });
    for (const { graphic, profile } of FIRES) {
        fireProjectile(jad, target, graphic, distance, profile);
    }
    playFightSound([target], FIRE_LEAVES.sound);
    playFightSound([target], BURST_SOUND, landing);
    target.playGraphics({ id: BURST, delay: landing, height: 0 });
    queueHit(target, await resolveSwing(jad, target, npcMagicRoll(jad, MAX_HIT.magic), 'magic', flightTicks(landing)));
    showBlock(target, landing);
};

const rocks = async (jad: Npc, target: Player): Promise<void> => {
    jad.instance.playGraphic(target.position.copy(), ROCKS.graphic, ROCKS.height);
    playFightSound([target], BURST_SOUND);
    target.playGraphics({ id: BURST, delay: ROCKS.burstDelay, height: 0 });
    const roll = { ...npcRangedRoll(jad), maxHit: MAX_HIT.ranged };
    queueHit(target, await resolveSwing(jad, target, roll, 'ranged', ROCKS.landsAfter));
    showBlock(target, ROCKS.burstDelay);
};

const bite = async (jad: Npc, target: Player): Promise<void> => {
    jad.playAnimation(BITES.animation);
    playFightSound([target], BITES.sound);
    queueHit(target, await resolveMelee(jad, target, { ...npcMeleeRoll(jad, 'stab'), maxHit: MAX_HIT.melee }));
    showBlock(target);
};

/** Shows what is coming, and looses it when its ticks are up, if both are still there to it. */
const windUp = (jad: Npc, target: Player, loose: (jad: Npc, target: Player) => Promise<void>): void => {
    jad.tickQueue.requestTicks({ ticks: LOOSES_AFTER, type: QueueType.SOFT }).then(
        () => {
            if (!isDying(jad) && !isDying(target) && !target.hasLeft && target.instance === jad.instance) {
                return loose(jad, target);
            }
        },
        () => undefined,
    );
};

const attacks: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (!isPlayer(target)) {
        return;
    }
    const kind = randomBetween(0, withinMeleeReach(npc, target) ? 2 : 1);
    if (kind === 2) {
        replace(() => bite(npc, target), { speed: AFTER_A_BITE });
        return;
    }
    replace(
        () => {
            npc.playAnimation(kind === 0 ? REARS_UP.animation : SLAMS);
            if (kind === 0) {
                playFightSound([target], REARS_UP.sound);
            }
            windUp(npc, target, kind === 0 ? fire : rocks);
        },
        { speed: EVERY_TICKS },
    );
};

/**
 * "When TzTok-Jad is at half health", in round numbers, four Yt-HurKot come, one by each of the cave's outer places, "and begin to heal
 * him"; "hit them all once" and each turns on the player instead; let them "restore him to full health", and they "keep returning".
 * Recorded: each heals 5 every four ticks it stands by him, in a glow.
 *
 * They come above the half: on film the first walks in with some 134 to 142 of his 250 left and nobody yet near enough to have healed
 * him (video fXhfyjqhiNc, 28 August 2006, at 1:52); in OSRS he had 131 to 137 as they came. Below 150 is the OSRS wiki's, and fits both.
 */
const CALLS_BELOW = 150;
const HEALERS = 4;
const HEALS = { hitpoints: 5, everyTicks: 4, animation: 2639, glow: 444, glowHeight: 256 };

/** The Jads whose healers have been called, till they have him whole again. */
const called = new WeakSet<Npc>();
const healersOf = (jad: Npc): Npc[] =>
    activeWorld.npcList.filter(npc => npc?.exists && npc.key === HEALER && npc.instance === jad.instance);

const callHealers = async (jad: Npc): Promise<void> => {
    for (const { x, y } of HEALERS_COME_AT.slice(0, HEALERS - healersOf(jad).length)) {
        const place = new Position(x, y, jad.position.level);
        const at = freeTileAround(jad, place, 0, 1) ?? place;
        if (!(await comesIn(HEALER, at, jad.instance))) {
            return;
        }
    }
};

const struck: combatHitActionHandler = ({ target }) => {
    const jad = target as Npc;
    const left = hitpointsOf(jad);
    if (left > 0 && left < CALLS_BELOW && !called.has(jad)) {
        called.add(jad);
        void callHealers(jad);
    }
};

const heal = (healer: Npc, jad: Npc): void => {
    healer.playAnimation(HEALS.animation);
    jad.playGraphics({ id: HEALS.glow, delay: 0, height: HEALS.glowHeight });
    setHitpoints(jad, Math.min(maxHitpointsOf(jad), hitpointsOf(jad) + HEALS.hitpoints));
    if (hitpointsOf(jad) === maxHitpointsOf(jad)) {
        called.delete(jad);
    }
};

/** Goes to him and heals him, turn after turn, for as long as nobody has it fight. */
const tend = (healer: Npc, jad: Npc): void => {
    let next = 0;
    healer.interact({
        target: { kind: 'actor', actor: jad },
        repeat: true,
        arriveDelay: false,
        reach: actor => withinMeleeReach(actor, jad),
        run: () => {
            if (isDying(jad)) {
                return false;
            }
            const now = healer.tickQueue.currentTick;
            if (now >= next) {
                next = now + HEALS.everyTicks;
                heal(healer, jad);
            }
        },
    });
};

/** One struck leaves him, and is the player's from then on. */
const turnsAway: combatHitActionHandler = ({ source, target }) => {
    const healer = target as Npc;
    if (source && isPlayer(source) && combatStateOf(healer).target === null) {
        healer.interaction.cancel();
        turnOn(healer, source, { leash: FROM_ANYWHERE });
    }
};

/**
 * One that fights the player heals too, itself or another beside it: 18 of 72 turns once one of them is hurt, 5 each, with the staff, the glow and a sound to
 * whom it fights (OSRS, rsprox 83, 1141 and 3276).
 *
 * UNVERIFIED (TZ-19): that they did so in 2006, when nobody wrote of it; and that it is one chance in four, by those three fights. A film of 2005-07 of a
 * player at the healers would settle the first.
 */
const HEALS_ONE_IN = 4;
const HEALS_HEARD = 167;
const isHurt = (npc: Npc): boolean => !isDying(npc) && hitpointsOf(npc) < maxHitpointsOf(npc);
const isBeside = ({ position: one }: Npc, { position: other }: Npc): boolean =>
    Math.max(Math.abs(one.x - other.x), Math.abs(one.y - other.y)) <= 1;

const healsInstead: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (!isPlayer(target)) {
        return;
    }
    const hurt = isHurt(npc) ? npc : healersOf(npc).find(other => other !== npc && isHurt(other) && isBeside(npc, other));
    if (!hurt || randomBetween(1, HEALS_ONE_IN) !== 1) {
        return;
    }
    replace(() => {
        npc.playAnimation(HEALS.animation);
        playFightSound([target], HEALS_HEARD);
        hurt.playGraphics({ id: HEALS.glow, delay: 0, height: HEALS.glowHeight });
        setHitpoints(hurt, Math.min(maxHitpointsOf(hurt), hitpointsOf(hurt) + HEALS.hitpoints));
    });
};

const arrives: npcInitActionHandler = ({ npc }) => {
    const watch = async (): Promise<void> => {
        while (npc.exists) {
            const jad = activeWorld.npcList.find(other => other?.exists && other.key === JAD && other.instance === npc.instance);
            if (!jad || isDying(jad)) {
                return;
            }
            if (!isDying(npc) && !npc.interaction.active && combatStateOf(npc).target === null) {
                tend(npc, jad);
            }
            await npc.tickQueue.requestTicks({ ticks: 1, type: QueueType.SOFT });
        }
    };
    void watch().catch(() => undefined);
};

export default {
    pluginId: 'rs:tztok_jad',
    hooks: [
        { type: 'npc_attack', npcs: JAD, handler: attacks },
        { type: 'combat_hit', targets: 'npc', npcs: JAD, handler: struck },
        { type: 'combat_hit', targets: 'npc', npcs: HEALER, handler: turnsAway },
        { type: 'npc_attack', npcs: HEALER, handler: healsInstead },
        { type: 'npc_init', npcs: HEALER, handler: arrives },
    ],
} satisfies ContentPlugin;
