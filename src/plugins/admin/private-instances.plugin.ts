import { Position } from '@engine/world/position';
import { registerAdminOp, requirePlayer, requireTile } from '@server/admin/admin-server';
import { type PrivateInstanceSize, PrivateInstances } from './private-instances';

/**
 * The admin channel's private instances, for live tests (see `private-instances.ts`):
 * - `instance_create { username, around: {x, y, level?}, chunks? | size?: {width, height} }` opens a copy of the place
 *   around the tile, owned by the player and with them in it, and answers `{ id, owner, bounds }`;
 * - `teleport` and `spawn_npc` with `instance: id` move the owner within it and spawn NPCs that live only there;
 * - `instance_close { instance: id }` closes it; it also closes itself when its owner leaves it or logs out;
 * - `instance_list` says which are open.
 */
const instances = new PrivateInstances();

registerAdminOp('instance_create', request => {
    const player = requirePlayer(request.username);
    const around = requireTile(request.around);
    const size: PrivateInstanceSize = {
        ...(typeof request.chunks === 'number' ? { chunks: request.chunks } : {}),
        ...((request.size as PrivateInstanceSize | undefined) ?? {}),
    };
    return instances.create(player, new Position(around.x, around.y, around.level ?? 0), size);
});

// `instance`, not `id`: a request's id is the channel's own, echoed with the reply
registerAdminOp('instance_close', request => {
    if (typeof request.instance !== 'string') {
        throw new Error('instance is required: the id instance_create answered');
    }
    return instances.close(request.instance);
});

registerAdminOp('instance_list', () => instances.list());

export default {
    pluginId: 'rs:admin_private_instances',
    hooks: [],
};
