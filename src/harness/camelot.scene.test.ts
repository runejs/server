import { Position } from '@engine/world/position';
import type { Look, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { findNpc } from '@engine/config/config-handler';

/**
 * Camelot as a quest needs it: the courtyard gate opens, the Round Table's knights stand where 2004 put them under
 * their own keys, and a quest can spawn an NPC that stays dead and that it removes when it is done.
 */
describe('Camelot', () => {
    // Where the Camelot teleport lands, south of the courtyard gate
    const TELEPORT_LANDING = { x: 2757, y: 3478 };
    const GATE = { id: 1557, x: 2757, y: 3482 };
    const GATE_OPEN = 1560;
    const COURTYARD = { x: 2758, y: 3495 };
    const THRONE_ROOM = { x: 2763, y: 3513 };
    // Camelot castle and its grounds, every floor, measured from the throne room
    const CASTLE_REACH = 32;

    const objectAt = (look: Look, x: number, y: number) => look.entities.filter(e => e.type === 'object' && e.at.x === x && e.at.y === y);

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 11 });
        scene.placePlayer({ at: TELEPORT_LANDING, rights: 'admin' });
        ({ player, time } = await scene.begin());
    });

    afterAll(async () => {
        await scene.destroy();
    });

    describe('the courtyard gate', () => {
        let blockedBefore: Awaited<ReturnType<PlayerChannel['walkTo']>>;
        let gateAfterOpening: Array<number | null | undefined>;
        let reached: { x: number; y: number };

        beforeAll(async () => {
            blockedBefore = await player.walkTo(COURTYARD.x, COURTYARD.y);
            const gate = objectAt(await player.look(8), GATE.x, GATE.y).find(e => e.id === GATE.id);
            await player.click(gate!.ref, 'Open');
            await time.advance(6);
            gateAfterOpening = objectAt(await player.look(8), GATE.x, GATE.y).map(e => e.id);
            await player.walkTo(COURTYARD.x, COURTYARD.y);
            // A tile a tick from just south of the gate
            await time.advance(20);
            reached = (await player.look(0)).self.position;
        });

        it('keeps the castle closed until it is opened', () => {
            expect(blockedBefore.targetReachable).toBe(false);
            expect(blockedBefore.blockedBy?.name).toBe('Gate');
        });

        it('swings open', () => {
            expect(gateAfterOpening).not.toContain(GATE.id);
        });

        it('lets the player walk into the courtyard', () => {
            expect(reached).toEqual({ x: COURTYARD.x, y: COURTYARD.y });
            expect(gateAfterOpening.length === 0 || gateAfterOpening.includes(GATE_OPEN)).toBe(true);
        });
    });

    describe('the Round Table', () => {
        let arthurInClient: { name: string | null; options: string[] } | undefined;
        let arthurKey: string | undefined;
        let knightKeys: string[];

        beforeAll(async () => {
            scene.world.findPlayer(scene.username)!.teleport(new Position(THRONE_ROOM.x, THRONE_ROOM.y, 0));
            await time.advance(4);
            const arthur = (await player.look(8)).entities.find(e => e.type === 'npc' && e.id === findNpc('rs:king_arthur').gameId);
            arthurInClient = arthur && { name: arthur.name, options: arthur.options };
            arthurKey = scene.world.npcList.find(npc => npc && npc.worldIndex === arthur?.index)?.key;
            // Camelot's own knights: Sir Mordred, a cast member too, stands guard at Keep Le Faye, far to the south
            const inCastle = (at: Position) =>
                Math.abs(at.x - THRONE_ROOM.x) <= CASTLE_REACH && Math.abs(at.y - THRONE_ROOM.y) <= CASTLE_REACH;
            knightKeys = scene.world.npcList
                .filter(npc => npc && npc.key.startsWith('rs:sir_') && inCastle(npc.position))
                .map(npc => npc.key);
        });

        it('has King Arthur in his throne room', () => {
            expect(arthurInClient).toEqual({ name: 'King Arthur', options: ['Talk-to'] });
        });

        it('knows Arthur by his key, so a quest can hook him', () => {
            // The key the hooks match on; read from the server, since a quest may answer him
            expect(arthurKey).toBe('rs:king_arthur');
        });

        it('seats the eight knights', () => {
            expect(knightKeys.sort()).toEqual([
                'rs:sir_bedivere',
                'rs:sir_gawain',
                'rs:sir_kay',
                'rs:sir_lancelot',
                'rs:sir_lucan',
                'rs:sir_palomedes',
                'rs:sir_pelleas',
                'rs:sir_tristram',
            ]);
        });
    });

    describe('NPCs a quest spawns', () => {
        const SPAWN_AT = new Position(2760, 3510, 0);
        const RESPAWN_TICKS = 25;
        let ownedSeenAfterDeath: boolean;
        let ordinarySeenAfterDeath: boolean;
        let despawnedSeen: boolean;
        let unconfiguredKey: string;
        let commandKey: string | undefined;

        const seesNpc = async (index: number) => (await player.look(10)).entities.some(e => e.type === 'npc' && e.index === index);

        beforeAll(async () => {
            const world = scene.world;
            const owned = await world.spawnNpc('rs:goblin', SPAWN_AT, 'SOUTH', 0, null, { respawn: false });
            const ordinary = await world.spawnNpc('rs:goblin', new Position(SPAWN_AT.x + 2, SPAWN_AT.y, 0), 'SOUTH');
            await time.advance(2);

            // The death path ends in kill(true), which respawns whatever its spawn allows
            owned.kill(true);
            ordinary.kill(true);
            await time.advance(RESPAWN_TICKS + 3);
            const look = await player.look(10);
            ownedSeenAfterDeath = look.entities.some(
                e => e.type === 'npc' && e.id === owned.id && e.at.x === SPAWN_AT.x && e.at.y === SPAWN_AT.y,
            );
            ordinarySeenAfterDeath = look.entities.some(e => e.type === 'npc' && e.id === ordinary.id && e.at.x === SPAWN_AT.x + 2);

            const temporary = await world.spawnNpc('rs:goblin', new Position(SPAWN_AT.x, SPAWN_AT.y - 2, 0), 'SOUTH', 0, null, {
                respawn: false,
            });
            await time.advance(2);
            temporary.despawn();
            await time.advance(2);
            despawnedSeen = await seesNpc(temporary.worldIndex);

            const imported = findNpc('rs:ignatius_vulcan').gameId;
            unconfiguredKey = (await world.spawnNpc(imported, new Position(SPAWN_AT.x - 2, SPAWN_AT.y, 0), 'SOUTH')).key;

            // The command takes a number, as a player types it: Sir Kay's, whatever the registry gives him
            const kay = findNpc('rs:sir_kay').gameId;
            await player.say(`::npc ${kay}`);
            await time.advance(3);
            const commanded = world.npcList.filter(npc => npc && npc.id === kay);
            commandKey = commanded[commanded.length - 1]?.key;
        });

        it('stays dead when the quest says so', () => {
            expect(ownedSeenAfterDeath).toBe(false);
        });

        it('leaves ordinary spawns respawning', () => {
            expect(ordinarySeenAfterDeath).toBe(true);
        });

        it('can be removed by the quest', () => {
            expect(despawnedSeen).toBe(false);
        });

        it('keys an NPC no hand-written config names by the key the import gave it', () => {
            expect(unconfiguredKey).toBe('rs:ignatius_vulcan');
        });

        it('gives an NPC spawned by command its config key', () => {
            expect(commandKey).toBe('rs:sir_kay');
        });

        it('refuses an instance that does not exist', async () => {
            await expect(scene.world.spawnNpc('rs:goblin', SPAWN_AT, 'SOUTH', 0, 'no-such-instance')).rejects.toThrow('No world instance');
        });
    });
});
