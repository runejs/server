import { findNpc } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { Player } from '@engine/world/actor/player/player';
import { openArena } from '@engine/world/arena';
import { tileFlagsIn } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import type { ManualTickDriver } from '@engine/world/tick-driver';
import type { World } from '@engine/world/world';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { farthestReach } from '@plugins/combat/core/npc-attacks';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { LandscapeObject } from '@runejs/filestore';

/** Nothing between the two; or railings on all four edges of the player's tile, which bar a step and a blow and no arrow, spell or breath. */
export type Ground = 'open' | 'fence';

/** How far off it is set on the player: it has a way to go in the open, and is near enough for all that is shot, cast or breathed. */
const DISTANCE = 3;
const TICKS = 40;
/** So many of its own turns without a thing done are no pause between two attacks. */
const TURNS_IDLE = 3;
/**
 * One who only fights hand to hand has shown what it can do with so many blows. One who has another way is watched to the end: a metal dragon breathed
 * once or several times before it chose the other, and froze.
 */
const BLOWS_BY_HAND = 2;
/** So many fights at once, each in a private copy of the same field. */
const AT_ONCE = 100;
const DEFAULT_SPEED = 4;
const RAILING = 14;
const FIELD_REACH = 16;

export interface Idle {
    key: string;
    ground: Ground;
    /** The longest it did nothing at all, in ticks, though it still had the player for its target. */
    ticks: number;
}

interface Fight {
    key: string;
    ground: Ground;
    player: Player;
    npc?: Npc;
    turn: number;
    at: string;
    moved: boolean;
    rest: number;
    longest: number;
    /** Blows until it need not be watched any more. */
    blows: number;
    over: boolean;
}

/** A field with nothing on it, sixteen tiles about the player. */
const openField = (world: World): Position => {
    const isBare = (x: number, y: number): boolean => {
        for (let dx = -FIELD_REACH; dx < FIELD_REACH; dx++) {
            for (let dy = -FIELD_REACH; dy < FIELD_REACH; dy++) {
                const at = new Position(x + dx, y + dy, 0);
                if (tileFlagsIn(world.globalInstance, at.x, at.y, 0) !== 0 || world.chunkManager.getTile(at)?.blocked) {
                    return false;
                }
            }
        }
        return true;
    };
    for (let y = 3000; y < 3520; y += 4) {
        for (let x = 2500; x < 3500; x += 4) {
            if (isBare(x, y)) {
                return new Position(x, y, 0);
            }
        }
    }
    throw new Error('There is no bare field on the map: it did not load.');
};

/** Whether it has a way to fight from further than a tile: only such a one ought to do something behind a railing. */
const reachesFurther = (key: string): boolean => {
    const combat = findNpc(key)?.combat;
    return !!combat && Math.max(farthestReach(combat.attacks), combat.dragonfire?.range ?? 1) > 1;
};

const speedOf = (key: string): number => findNpc(key)?.offensiveStats?.speed || DEFAULT_SPEED;

/**
 * Sets every one of these monsters on a player who stands still, in the open and behind railings, and gives back who stood there for more than
 * three of its own turns and did nothing: no attack, no movement, no step, and had not let go either.
 */
export const whoStandsIdle = async (world: World, driver: ManualTickDriver, keys: readonly string[]): Promise<Idle[]> => {
    const field = openField(world);
    const idle: Idle[] = [];
    const reaching = keys.filter(reachesFurther);
    // Those who fight hand to hand first, and all together: they are soon done
    const wanted = [
        ...keys.filter(key => !reaching.includes(key)).map(key => ({ key, ground: 'open' as Ground, blows: BLOWS_BY_HAND })),
        ...(['open', 'fence'] as const).flatMap(ground => reaching.map(key => ({ key, ground, blows: Number.POSITIVE_INFINITY }))),
    ];
    let joined = 0;

    const begin = async ({ key, ground, blows }: (typeof wanted)[number]): Promise<Fight> => {
        const player = new Player(null!, null!, null!, joined, `idle-check-${joined++ % 1000}`, '', true);
        player.metadata.clientFeatures = ~0;
        if (!world.registerPlayer(player)) {
            throw new Error('The world is full.');
        }
        await player.init();
        player.settings.autoRetaliateEnabled = false;
        const { instance } = openArena(player, { around: field, radiusChunks: 3, sealed: true });
        if (ground === 'fence') {
            for (const [dx, dy, orientation] of [
                [-1, 0, 2],
                [1, 0, 0],
                [0, -1, 1],
                [0, 1, 3],
            ]) {
                const railing = { objectId: RAILING, x: field.x + dx, y: field.y + dy, level: 0, type: 0, orientation } as LandscapeObject;
                instance.spawnGameObject(railing);
            }
        }
        return { key, ground, player, turn: 0, at: '', moved: false, rest: 0, longest: 0, blows, over: false };
    };
    const enter = async (fight: Fight): Promise<void> => {
        const at = new Position(field.x + DISTANCE, field.y, 0);
        const npc = await world.spawnNpc(fight.key, at, 'WEST', 0, fight.player.instance, { respawn: false });
        const { playAnimation } = npc;
        npc.playAnimation = animation => {
            fight.moved = true;
            playAnimation.call(npc, animation);
        };
        fight.npc = npc;
        fight.over = !turnOn(npc, fight.player);
        fight.turn = combatStateOf(npc).nextAttackTick;
        fight.at = npc.position.key;
    };
    const look = (fight: Fight): void => {
        const npc = fight.npc!;
        const { target, nextAttackTick } = combatStateOf(npc);
        if (fight.over || !npc.exists || target !== fight.player) {
            fight.over = true;
            return;
        }
        const struck = nextAttackTick !== fight.turn;
        const acted = struck || fight.moved || npc.position.key !== fight.at;
        fight.blows -= struck ? 1 : 0;
        fight.rest = acted ? 0 : fight.rest + 1;
        fight.longest = Math.max(fight.longest, fight.rest);
        fight.turn = nextAttackTick;
        fight.at = npc.position.key;
        fight.moved = false;
        fight.over = fight.blows <= 0;
    };

    for (let first = 0; first < wanted.length; first += AT_ONCE) {
        const fights: Fight[] = [];
        for (const each of wanted.slice(first, first + AT_ONCE)) {
            fights.push(await begin(each));
        }
        await driver.advance(1);
        for (const fight of fights) {
            await enter(fight);
        }
        for (let tick = 0; tick < TICKS && fights.some(({ over }) => !over); tick++) {
            // Nobody dies of it
            fights.forEach(({ player }) => player.skills.setLevel('hitpoints', 99));
            await driver.advance(1);
            fights.forEach(look);
        }
        for (const { key, ground, longest, npc, player } of fights) {
            if (longest > TURNS_IDLE * speedOf(key)) {
                idle.push({ key, ground, ticks: longest });
            }
            if (npc?.exists) {
                npc.despawn();
            }
            player.logout();
        }
        await driver.advance(2);
    }
    return idle;
};
