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
     * Whether the NPC comes back after it dies. A spawn that a quest owns sets this to false, so that a boss beaten
     * once stays beaten and the quest can remove it when it is done.
     */
    public respawns: boolean;
    /** Where the game first spawned the NPC, and how far it wandered, before content gave it a new home. */
    public original?: { position: Position; movementRadius: number };
    /**
     * Whether a script placed the NPC (world.spawnNpc: bosses, quests, cutscenes) or content has claimed it (a
     * dynamic quest's cast): such an NPC stays where it is put, and one with no wander radius never walks back to
     * its spawn by itself after a fight, as the game's own NPCs do.
     */
    public scripted = false;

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
