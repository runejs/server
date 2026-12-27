import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { freeTileAround, isFree } from '@plugins/combat/core/squares';
import { turnOn } from '@plugins/combat/core/turn-on';
import { untilUnfought } from '@plugins/combat/core/unfought';

/**
 * The war tortoise's riders. "When it is killed the Gnome Driver, Gnome Archer, and Gnome Mage will fall off and become individual,
 * agressive monsters", aggressive "to all players in the area (no matter what their combat level is)", and the driver "yells things at you
 * as he fights you" (tip.it's bestiary, October 2006). Where each lands, what they call out and in what tick: OSRS 4155, tick 1155, the
 * one time it is recorded. There the archer shot the tick after, the mage once the archer was dead and the driver last, one to one.
 *
 * UNVERIFIED (CB-105): the tiles, the cries, how often the driver yells (one of his four swings) and that this is all he yells are of that one
 * recording, revision 238; that they go when they have nobody left to fight is the mogre's way. A film of 2006 of a tortoise killed would settle it.
 */
const TORTOISE = 'rs:tortoise';
const DRIVER = 'rs:gnome_driver';
const RIDERS = [
    { key: 'rs:gnome_archer', dx: 2, dy: 2, cries: 'Argh!' },
    { key: DRIVER, dx: 2, dy: -1, cries: "Nooooo! Dobbie's dead!" },
    { key: 'rs:gnome_mage', dx: 0, dy: 0, cries: 'Attack the infidel!' },
];
const YELLS_ONE_IN = 4;

const ridersFallOff: npcDeathActionHandler = async ({ npc: tortoise, killer }) => {
    const { x, y, level } = tortoise.position;
    const riders: Npc[] = [];
    for (const { key, dx, dy, cries } of RIDERS) {
        const lands = new Position(x + dx, y + dy, level);
        const at = isFree(tortoise, lands)
            ? lands
            : (freeTileAround(tortoise, new Position(x, y, level), 0, 2) ?? tortoise.position.copy());
        const rider = await activeWorld.spawnNpc(key, at, 'SOUTH', 0, tortoise.instance, { respawn: false });
        rider.say(cries);
        riders.push(rider);
        void untilUnfought(rider).then(
            () => rider.despawn(),
            () => undefined, // Killed
        );
    }
    // The other two look for somebody by themselves, and wait their turn where one fights one
    if (killer && isPlayer(killer) && !isDying(killer)) {
        turnOn(riders[0], killer);
    }
};

const driverYells: npcAttackActionHandler = ({ npc }) => {
    if (randomBetween(1, YELLS_ONE_IN) === 1) {
        npc.say('Tortoise Murderer!');
    }
};

export default {
    pluginId: 'rs:tortoise_riders',
    hooks: [
        { type: 'npc_death', npcs: TORTOISE, handler: ridersFallOff },
        { type: 'npc_attack', npcs: DRIVER, handler: driverYells },
    ],
} satisfies ContentPlugin;
