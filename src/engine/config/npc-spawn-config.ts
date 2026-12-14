import type { Direction } from '@engine/world/direction';
import { Position } from '@engine/world/position';
import { loadConfigurationFiles } from '@runejs/common/fs';

export interface NpcSpawnConfiguration {
    npc: string;
    spawn_x: number;
    spawn_y: number;
    spawn_level?: number;
    movement_radius?: number;
    face?: Direction;
}

export class NpcSpawn {
    public npcKey: string;
    public spawnPosition: Position;
    public movementRadius: number;
    public faceDirection: Direction;
    /**
     * Whether an NPC from this spawn comes back after it dies. The spawn files' NPCs do; one that content adds at
     * run time (a quest's foe, an admin's test subject) does not, as the game's `npc_add` does not.
     */
    public respawns: boolean;

    public constructor(
        npcKey: string,
        spawnPosition: Position,
        movementRadius: number = 0,
        faceDirection: Direction = 'WEST',
        respawns: boolean = true,
    ) {
        this.npcKey = npcKey;
        this.spawnPosition = spawnPosition;
        this.movementRadius = movementRadius;
        this.faceDirection = faceDirection;
        this.respawns = respawns;
    }
}

export function translateNpcSpawnConfig(config: NpcSpawnConfiguration): NpcSpawn {
    return new NpcSpawn(
        config.npc,
        new Position(config.spawn_x, config.spawn_y, config.spawn_level || 0),
        config.movement_radius || 0,
        config.face || 'WEST',
    );
}

export async function loadNpcSpawnConfigurations(path: string): Promise<NpcSpawn[]> {
    const npcSpawns: NpcSpawn[] = [];

    const files = await loadConfigurationFiles<NpcSpawnConfiguration[]>(path);
    files.forEach(spawns => spawns.forEach(npcSpawn => npcSpawns.push(translateNpcSpawnConfig(npcSpawn))));

    return npcSpawns;
}
