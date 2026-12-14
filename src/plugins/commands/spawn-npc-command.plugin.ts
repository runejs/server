import type { commandActionHandler } from '@engine/action/pipe/player-command.action';
import { activeWorld } from '@engine/world';

/**
 * `::npc <key or id> [radius]`: spawns the NPC on the player's tile, in the player's instance. Spawning by id still
 * finds the NPC's config, so a configured NPC can be fought and talked to as it would be from a spawn file.
 */
const action: commandActionHandler = async ({ player, args }) => {
    let npcKey: string | number = args.npcKey;
    if (typeof npcKey === 'string' && npcKey.match(/^[0-9]+$/)) {
        npcKey = parseInt(npcKey, 10);
    }

    const movementRadius: number = args.movementRadius as number;
    await activeWorld.spawnNpc(npcKey, player.position.clone(), 'WEST', movementRadius, player.instance);
};

export default {
    pluginId: 'rs:spawn_npc_command',
    hooks: [
        {
            type: 'player_command',
            commands: ['npc', 'spawnnpc', 'spawn_npc'],
            args: [
                {
                    name: 'npcKey',
                    type: 'either',
                },
                {
                    name: 'movementRadius',
                    type: 'number',
                    defaultValue: 0,
                },
            ],
            handler: action,
        },
    ],
};
