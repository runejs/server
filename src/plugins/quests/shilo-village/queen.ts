import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import { type Area, areaContains } from '@engine/world/map/area';
import type { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import { isDying } from '@plugins/combat/core/combat-state';
import { freeTileAround } from '@plugins/combat/core/squares';
import { SWAMP_GAS } from '@plugins/npcs/shilo-village/green-mist';
import { SMOKE_SOUND } from '@plugins/random-events/core/smoke';
import { hurt } from '@plugins/skills/agility/obstacles';
import { isDone, wearsBeads } from './stages';
import { undeadCome } from './undead';

/** Rashiliyia, who comes to whoever walks in her tomb without the Beads of the Dead: rashiliyia.rs2 and `rash_summon`. */
export const RASHILIYIA = 'rs:rashiliyia';
export const TOMB: Area = { x: 2880, y: 9472, w: 64, h: 64, level: 0 };
export const MINIONS_STAY = standsFor(500);

/** The mist she comes and goes in; with its sound as she comes. UNVERIFIED (CB-128): the sound, a note of Lost City's that it does not play. */
const MIST = { id: 184, height: 5 } as const;
export const mistAt = (instance: WorldInstance, at: Position): void => instance.playGraphic(at.copy(), MIST.id, MIST.height);
export const comesInMist = (player: Player, at: Position): void => {
    mistAt(player.instance, at);
    player.playSound(SWAMP_GAS);
};

const COMES_AGAIN_AFTER = 200;
const STRIKES = 123;
const GHOST_SOUND = 'rs:sound/ghost_attack';
/** The tick from which she may come to somebody again. */
const mayCome = new WeakMap<Player, number>();

export const isInTomb = (player: Player): boolean => player.inWorld && !isDying(player) && areaContains(TOMB, player.position);

export const queenComes = async (player: Player): Promise<void> => {
    if (isDone(player) || wearsBeads(player) || !isInTomb(player) || (mayCome.get(player) ?? 0) > activeWorld.currentTick) {
        return;
    }
    const at = freeTileAround(player, player.position, 1, 1);
    if (!at) {
        return;
    }
    mayCome.set(player, activeWorld.currentTick + COMES_AGAIN_AFTER);
    const { instance } = player;
    player.sendMessage('Rashiliyia appears!');
    comesInMist(player, at);
    player.face(at, false, false, false);
    const queen = await activeWorld.spawnNpc(RASHILIYIA, at, 'SOUTH', 0, instance, { respawn: false });
    queen.face(player);
    // Not to whoever has left the tomb meanwhile: Lost City plays it to them all the same, and asks itself "distance check?"
    const hears = (sound: string): void => {
        if (isInTomb(player)) {
            player.playSound(sound);
        }
    };
    const strikes = (): void => {
        hears(GHOST_SOUND);
        queen.playAnimation(STRIKES);
    };
    try {
        await schedule(3);
        queen.say('Which non-kin dares enter my tomb?');
        await schedule(3);
        queen.say('Let me squeeze the life from your mortal frame.');
        strikes();
        await schedule(3);
        if (isInTomb(player)) {
            player.sendMessage('You feel invisible hands starting to choke you...');
            hurt(player, randomBetween(1, 3));
            player.forceChat('* Gaaaa.... *');
        }
        await schedule(2);
        queen.say('My minions will finish thee!');
        await schedule(2);
        strikes();
        await schedule(2);
        hears(SMOKE_SOUND.comes);
        mistAt(instance, queen.position);
    } finally {
        if (queen.exists) {
            queen.despawn();
        }
    }
    await schedule(5);
    if (isInTomb(player)) {
        await undeadCome(player, MINIONS_STAY, true);
    }
};
