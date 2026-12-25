import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { schedule } from '@engine/world/task';
import { dealDamage } from '@plugins/combat/core/hits';
import { hasFreeHand, holdsBall, isOnPitch, setBall } from './pitch';
import { throwBall } from './throw';

/**
 * The pitch's gnomes. The red, orange and yellow ones go for whoever has the ball beside them, and may be tackled for it; the green
 * wingers throw back what is thrown to them. Lost City 377's gnome_baller.rs2 and gnome_winger.rs2, with every animation, sound and
 * tick of a tackle as recorded (OSRS 3275, t10288 to t10465), and the odds as Mod Ash gave them on 22 June 2024: a tackle comes off
 * 12% of the time at Agility 1 and 78% at 99, or 86% from an orange or yellow gnome that has the ball.
 */
/** Each colour's first NPC; the next three are the same gnome with the ball, knocked over, and fallen after a tackle that failed. */
const COLOURS = { red: 621, orange: 625, yellow: 629 };
const [PLAIN, WITH_BALL, TACKLED, FALLEN] = [0, 1, 2, 3];
const TACKLE = { low: 30, high: 200, highWithBall: 220 };

export const BALLERS = Object.values(COLOURS).map(id => `rs:gnome_baller:${id}`);
export const BALLERS_WITH_BALL = Object.values(COLOURS).map(id => `rs:gnome_baller:${id + WITH_BALL}`);
export const WINGER = 'rs:gnome_winger';
export const WINGER_WITH_BALL = 'rs:gnome_winger:634';

const CENTRE = new Position(2396, 3488, 0);
const AROUND = 34;

const Seq = { catches: 200, throws: 201, knockedOver: 203, dodges: 204, getsUp: 206, misses: 207, getsUpAgain: 209, tackles: 210 };
const PlayerSeq = { tackles: 778, isTackled: 779, misses: 780 };
const Sound = { gnomeTackled: 1571, gnomeDodges: 1572, gnomeMisses: 1573, playerTackled: 1574 };
/** The three grunts of a player who is hurt. */
const HURT = [518, 520];
const HURT_DELAY = 20;

/** The ticks nobody else may tackle a gnome somebody is at. */
const TACKLE_TICKS = 3;
const DOWN = { tackled: 11, fallen: 7 };
/** A winger throws back after this many ticks, and looks again as often until its player can catch it. */
const WINGER_WAITS: [number, number] = [2, 11];
const WINGER_KEEPS = 60;

interface Part {
    tackledAt?: number;
    /** On the ground until then. */
    downUntil?: number;
    /** The player it goes for, a tick after it turned to them. */
    marks?: Player;
    /** Whose ball it has. */
    ballOf?: Player;
    throwsAt?: number;
    keepsUntil?: number;
}
const parts = new WeakMap<Npc, Part>();
const partOf = (gnome: Npc): Part => {
    const part = parts.get(gnome) ?? {};
    parts.set(gnome, part);
    return part;
};

const idOf = (gnome: Npc): number => Number(gnome.key.split(':')[2]);
const formOf = (gnome: Npc): number => (idOf(gnome) - COLOURS.red) % 4;
const become = (gnome: Npc, form: number): void => gnome.changeType(`rs:gnome_baller:${idOf(gnome) - formOf(gnome) + form}`);

const onThePitch = (keys: (key: string) => boolean): Npc[] =>
    activeWorld.findNearbyNpcs(CENTRE, AROUND).filter(npc => npc.exists && keys(npc.key));
const ballers = (): Npc[] => onThePitch(key => key.startsWith('rs:gnome_baller:'));
const wingers = (): Npc[] => onThePitch(key => key === WINGER || key === WINGER_WITH_BALL);

const isBeside = (gnome: Npc, { position }: Player): boolean =>
    gnome.position.level === position.level &&
    Math.max(Math.abs(gnome.position.x - position.x), Math.abs(gnome.position.y - position.y)) === 1;

/** Whether a gnome has the player's ball, so that they get no other from the ref. */
export const isInPlay = (player: Player): boolean => [...ballers(), ...wingers()].some(gnome => partOf(gnome).ballOf === player);

/** Takes the ball from the gnome that has the player's, as they leave. */
export const endPlayOf = (player: Player): void => {
    for (const gnome of [...ballers(), ...wingers()]) {
        const part = partOf(gnome);
        if (part.ballOf === player) {
            part.ballOf = undefined;
            if (gnome.key === WINGER_WITH_BALL) {
                gnome.changeType(WINGER);
            } else if (formOf(gnome) === WITH_BALL) {
                become(gnome, PLAIN);
            }
        }
        if (part.marks === player) {
            part.marks = undefined;
        }
    }
};

const lieDown = (gnome: Npc, form: number, ticks: number): void => {
    become(gnome, form);
    gnome.walkingQueue.clear();
    gnome.haltRandomMovement();
    partOf(gnome).downUntil = activeWorld.currentTick + ticks;
};

const getUp = (gnome: Npc): void => {
    gnome.playAnimation(formOf(gnome) === TACKLED ? Seq.getsUp : Seq.getsUpAgain);
    become(gnome, PLAIN);
    partOf(gnome).downUntil = undefined;
    gnome.initiateRandomMovement();
};

/** A gnome's tackle, a tick after it turned to the player, wherever they have got to. */
const goFor = (gnome: Npc, player: Player): void => {
    if (!holdsBall(player) || !isOnPitch(player.position)) {
        return;
    }
    player.interfaceState.closeAllSlots();
    if (statRandom(player.skills.getLevel(Skill.AGILITY), TACKLE.low, TACKLE.high)) {
        gnome.playAnimation(Seq.misses);
        player.playSound(Sound.gnomeMisses);
        lieDown(gnome, FALLEN, DOWN.fallen);
        return;
    }
    become(gnome, WITH_BALL);
    partOf(gnome).ballOf = player;
    gnome.playAnimation(Seq.tackles);
    player.interrupt('interaction');
    player.walkingQueue.clear();
    player.playAnimation(PlayerSeq.isTackled);
    player.playSound(Sound.playerTackled);
    player.playSound(randomBetween(HURT[0], HURT[1]), 1, HURT_DELAY);
    setBall(player, false);
    dealDamage(player, { damage: randomBetween(1, 2) });
};

const playBaller = (gnome: Npc, players: Set<Player>, now: number): void => {
    const part = partOf(gnome);
    if (part.downUntil !== undefined) {
        if (now >= part.downUntil) {
            getUp(gnome);
        }
        return;
    }
    if (formOf(gnome) !== PLAIN || (part.tackledAt ?? Number.NEGATIVE_INFINITY) + TACKLE_TICKS > now) {
        part.marks = undefined;
        return;
    }
    if (part.marks) {
        const { marks } = part;
        part.marks = undefined;
        goFor(gnome, marks);
        return;
    }
    const near = [...players].find(
        player => holdsBall(player) && isBeside(gnome, player) && hasLineOfSight(gnome.position, player.position, 1, 1, gnome.instance),
    );
    if (near) {
        part.marks = near;
        gnome.walkingQueue.clear();
        gnome.face(near);
    }
};

/** Throws the ball back to its player: heard and seen as Lost City 377 has it. */
const throwBack = async (gnome: Npc, player: Player): Promise<void> => {
    partOf(gnome).throwsAt = undefined;
    player.sendMessage('The gnome passes the ball back.');
    gnome.playAnimation(Seq.throws);
    gnome.face(player.position);
    const lands = throwBall(gnome, player, { startHeight: 36, endHeight: 40, delay: 34, slope: 15, length: 6 });
    player.playSound('rs:sound/throw', 1, 0);
    player.playAnimation({ id: 782, delay: Math.max(0, lands - 33) });
    player.playSound('rs:sound/catch', 1, lands);
    await schedule(2);
    partOf(gnome).ballOf = undefined;
    if (gnome.key === WINGER_WITH_BALL) {
        gnome.changeType(WINGER);
    }
    if (isOnPitch(player.position) && hasFreeHand(player)) {
        setBall(player, true);
    }
};

const playWinger = (gnome: Npc, now: number): void => {
    const part = partOf(gnome);
    if (gnome.key !== WINGER_WITH_BALL || part.throwsAt === undefined || now < part.throwsAt) {
        return;
    }
    const player = part.ballOf;
    if (player && isOnPitch(player.position) && hasFreeHand(player)) {
        void throwBack(gnome, player);
    } else if (!player || now >= (part.keepsUntil ?? now)) {
        part.ballOf = undefined;
        gnome.changeType(WINGER);
    } else {
        part.throwsAt = now + randomBetween(...WINGER_WAITS);
    }
};

/** One tick of all of them. */
export const playGnomes = (players: Set<Player>): void => {
    const now = activeWorld.currentTick;
    ballers().forEach(gnome => playBaller(gnome, players, now));
    wingers().forEach(gnome => playWinger(gnome, now));
};

export const isWithSomebody = (winger: Npc): boolean => partOf(winger).ballOf !== undefined;

/** The winger catches what the player has thrown. */
export const catches = async (winger: Npc, player: Player, lands: number): Promise<void> => {
    const now = activeWorld.currentTick;
    const part = partOf(winger);
    part.ballOf = player;
    part.throwsAt = now + randomBetween(...WINGER_WAITS);
    part.keepsUntil = now + WINGER_KEEPS;
    winger.walkingQueue.clear();
    winger.face(player.position);
    winger.playAnimation({ id: Seq.catches, delay: Math.max(0, lands - 33) });
    await schedule(2);
    if (part.ballOf === player) {
        winger.changeType(WINGER_WITH_BALL);
    }
};

/** A player's tackle: a tick to square up, one more to go in, and from a gnome with the ball it is theirs a tick later. */
export const tackle = async (player: Player, gnome: Npc): Promise<void> => {
    if (holdsBall(player)) {
        player.sendMessage('You may not tackle when you have a ball.');
        return;
    }
    const now = activeWorld.currentTick;
    const part = partOf(gnome);
    if ((part.tackledAt ?? Number.NEGATIVE_INFINITY) + TACKLE_TICKS > now) {
        player.sendMessage('That gnome is being tackled.');
        return;
    }
    part.tackledAt = now;
    gnome.walkingQueue.clear();
    gnome.haltRandomMovement();
    gnome.face(player.position);
    player.face(gnome.position);
    await player.delayManager.scriptDelay(1);
    if (part.downUntil !== undefined) {
        return;
    }
    const hadBall = formOf(gnome) === WITH_BALL;
    const high = hadBall && idOf(gnome) >= COLOURS.orange ? TACKLE.highWithBall : TACKLE.high;
    if (!statRandom(player.skills.getLevel(Skill.AGILITY), TACKLE.low, high)) {
        player.playAnimation({ id: PlayerSeq.misses, delay: 33 });
        gnome.playAnimation({ id: Seq.dodges, delay: 33 });
        player.playSound(Sound.gnomeDodges);
        gnome.initiateRandomMovement();
        return;
    }
    player.playAnimation({ id: PlayerSeq.tackles, delay: 33 });
    gnome.playAnimation({ id: Seq.knockedOver, delay: 30 });
    player.playSound(Sound.gnomeTackled);
    // Down from here on, so that nobody else has the ball off it
    part.downUntil = now + 2 + 1 + DOWN.tackled;
    part.ballOf = undefined;
    await schedule(1);
    lieDown(gnome, TACKLED, DOWN.tackled);
    if (hadBall && isOnPitch(player.position) && hasFreeHand(player)) {
        setBall(player, true);
    }
};
