import { type Server, type Socket, createServer } from 'net';
import { createInterface } from 'readline';
import { unhandledActions } from '@engine/action/unhandled';
import { findNpc } from '@engine/config/config-handler';

import { activeWorld } from '@engine/world';
import { npcSizeOf } from '@engine/world/actor/npc';
import { type Player, Rights } from '@engine/world/actor/player/player';
import { playerExists, saveDirectory } from '@engine/world/actor/player/player-data';
import type { SkillName } from '@engine/world/actor/skills';
import type { Direction } from '@engine/world/direction';
import type { Item } from '@engine/world/items/item';
import { areaContains } from '@engine/world/map/area';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { type PlayerPlacement, writePlacedSave } from '@harness/save';
import { playerTruth } from '@harness/truth';
import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * A privileged, loopback-only channel into a running game world: the Director's powers, against live players.
 *
 * One JSON object per line each way. A request is `{ id, op, ...params }`; the reply is `{ id, result }` or
 * `{ id, error }`. It exists so that a harness, or a person with a second client, can set up and verify a situation
 * on a server that is ticking normally. It never speaks the game protocol and it is only opened when
 * `adminPort` is configured.
 *
 * `ensure_account` writes a placed save for a name that has none, so a harness can log in as a fresh account
 * without meeting the character-design screen; an existing account is left exactly as it is.
 *
 * `spawn_npc` and `teleport` take an optional `instance`, a world instance's id (a player's private copy of a place,
 * from the `instance_create` op): the NPC lives only there, and the player is moved within their own copy. `spawn_npc`
 * refuses a tile the NPC could not stand on (a tree, a wall's loc, water) for every tile of its size, unless `force`.
 */

export interface AdminRequest {
    id?: number;
    op?: string;
    [param: string]: unknown;
}

type Tile = { x: number; y: number; level?: number };

const position = (at: Tile): Position => new Position(at.x, at.y, at.level ?? 0);

export const requireUsername = (username: unknown): string => {
    if (typeof username !== 'string' || username.trim().length === 0) {
        throw new Error('username is required');
    }
    return username;
};

export const requirePlayer = (username: unknown): Player => {
    const player = activeWorld.findPlayer(requireUsername(username));
    if (!player) {
        throw new Error(`No player named ${username} is online`);
    }
    return player;
};

export const requireTile = (at: unknown): Tile => {
    const tile = at as Tile | undefined;
    if (!tile || typeof tile.x !== 'number' || typeof tile.y !== 'number') {
        throw new Error('at must be { x, y, level? }');
    }
    return tile;
};

export type AdminOpHandler = (request: AdminRequest) => unknown | Promise<unknown>;

const pluginOps = new Map<string, AdminOpHandler>();

/**
 * Lets a plugin answer admin ops of its own (the dynamic quests' `dq_*`), so the channel's core stays the
 * Director's powers. The core ops cannot be replaced; registering a plugin op again (plugins reloaded) replaces it.
 */
export const registerAdminOp = (op: string, handler: AdminOpHandler): void => {
    pluginOps.set(op, handler);
};

export const handleAdminRequest = async (request: AdminRequest): Promise<unknown> => {
    switch (request.op) {
        case 'status':
            return {
                tick: activeWorld.currentTick,
                players: activeWorld.playerList
                    .filter(player => player !== null)
                    .map(player => ({
                        username: player.username,
                        position: { x: player.position.x, y: player.position.y, level: player.position.level },
                        rights: Rights[player.rights],
                    })),
            };
        case 'truth':
            return playerTruth(requirePlayer(request.username));
        case 'spawn_npc': {
            const at = position(requireTile(request.at));
            const instance = activeWorld.resolveInstance(typeof request.instance === 'string' ? request.instance : null);
            const details = findNpc(request.npc as string | number);
            const size = npcSizeOf(details, details.gameId);
            if (request.force !== true && !canStandAt(instance, at, size)) {
                throw new Error(
                    `${details.key} (${size} tiles across) cannot stand at ${at.x},${at.y},${at.level}: something solid or ` +
                        'unwalkable is there. Pick a clear tile, or force: true to spawn it anyway',
                );
            }
            const npc = await activeWorld.spawnNpc(
                request.npc as string | number,
                at,
                ((request.face as string | undefined) ?? 'SOUTH') as Direction,
                0,
                instance,
            );
            return { index: npc.worldIndex, id: npc.id, key: npc.key, instance: instance.instanceId };
        }
        case 'spawn_object': {
            const at = requireTile(request.at);
            const object = {
                objectId: request.id as number,
                x: at.x,
                y: at.y,
                level: at.level ?? 0,
                type: (request.type as number | undefined) ?? 10,
                orientation: (request.orientation as number | undefined) ?? 0,
            } as LandscapeObject;
            activeWorld.globalInstance.spawnGameObject(object);
            return object;
        }
        case 'give_item': {
            const player = requirePlayer(request.username);
            const item = request.item as number | Item;
            if (!player.giveItem(item)) {
                throw new Error(`${player.username}'s inventory is full`);
            }
            return playerTruth(player).player.inventory;
        }
        case 'set_skill': {
            const player = requirePlayer(request.username);
            const skill = request.skill as SkillName;
            const level = request.level as number;
            const exp = player.skills.getExpForLevel(level);
            player.skills.setLevel(skill, level);
            player.skills.setExp(skill, exp);
            player.outgoingPackets.updateSkill(player.skills.getSkillId(skill), level, exp);
            return { skill, level, exp };
        }
        case 'unhandled_actions':
            // What players tried that nothing handles, most players first: the builder's backlog
            return unhandledActions.ranked(typeof request.limit === 'number' ? request.limit : 100);
        case 'run_energy': {
            // energy: hundredths of a percent, 0 to 10000 (the game's cap); unlimited: running costs nothing
            const player = requirePlayer(request.username);
            if (typeof request.unlimited === 'boolean') {
                player.unlimitedRun = request.unlimited;
            }
            if (typeof request.energy === 'number') {
                player.setRunEnergy(request.energy);
            }
            return { energy: player.runEnergy, unlimited: player.unlimitedRun };
        }
        case 'teleport': {
            const player = requirePlayer(request.username);
            const at = position(requireTile(request.at));
            if (request.instance === undefined) {
                player.teleport(at);
            } else {
                // Within the player's own private copy: the copy's own teleport, which does not close it
                const arena = player.arena;
                if (!arena?.open || arena.instance.instanceId !== request.instance) {
                    throw new Error(`${player.username} is not in instance ${String(request.instance)}`);
                }
                if (!areaContains(arena.bounds, at)) {
                    throw new Error(`${at.x},${at.y},${at.level} is outside instance ${String(request.instance)}`);
                }
                player.teleport(at, true, true);
            }
            return playerTruth(player).player.position;
        }
        case 'message': {
            const player = requirePlayer(request.username);
            player.sendMessage(String(request.text ?? ''));
            return { sent: true };
        }
        case 'kick': {
            const player = requirePlayer(request.username);
            player.logout();
            return { kicked: player.username };
        }
        case 'ensure_account': {
            const username = requireUsername(request.username);
            if (playerExists(username)) {
                return { username, created: false };
            }
            const { at, skills, inventory, equipment, rights } = request as PlayerPlacement;
            writePlacedSave(saveDirectory(), username, { at, skills, inventory, equipment, rights });
            return { username, created: true };
        }
        default: {
            const handler = pluginOps.get(String(request.op));
            if (!handler) {
                throw new Error(`Unknown op: ${String(request.op)}`);
            }
            return handler(request);
        }
    }
};

const serve = (socket: Socket): void => {
    socket.setNoDelay(true);
    const lines = createInterface({ input: socket });
    // It gives the socket's errors again, and one nobody listens for would end the process: a tunnel that drops, say
    lines.on('error', () => undefined);
    lines.on('line', async line => {
        if (line.trim().length === 0) {
            return;
        }
        let request: AdminRequest = {};
        try {
            request = JSON.parse(line);
            const result = await handleAdminRequest(request);
            socket.write(`${JSON.stringify({ id: request.id, result })}\n`);
        } catch (error) {
            socket.write(`${JSON.stringify({ id: request.id, error: (error as Error).message })}\n`);
        }
    });
    socket.on('error', error => logger.warn(`Admin connection error: ${error.message}`));
};

/**
 * Opens the admin channel, on the loopback interface unless told otherwise. Anything that can reach it owns
 * the world, so a container that binds wider should publish the port to the host's loopback only.
 */
export const startAdminServer = (port: number, host: string = '127.0.0.1'): Promise<Server> =>
    new Promise((resolve, reject) => {
        const server = createServer(serve);
        server.once('error', reject);
        server.listen(port, host, () => {
            const address = server.address();
            const bound = address && typeof address !== 'string' ? address.port : port;
            logger.warn(`Admin channel listening @ ${host}:${bound} — privileged; whoever reaches it owns the world.`);
            resolve(server);
        });
    });
