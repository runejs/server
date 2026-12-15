import { once } from 'events';
import { LINK_DEAD_TICKS } from '@engine/world/actor/player/player';
import { type BossOutcome, startBossFight } from '@plugins/bosses/boss-fight';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A player whose connection drops in a boss fight is not let off: the character stays in the world, held in the arena,
 * and the fight goes on. The client reconnects by itself, as the game's client does, and takes the same character
 * back, still in the fight. Dropped a second time and never reconnecting, the character is logged out once
 * LINK_DEAD_TICKS have passed, and the fight counts as left.
 */
/** Wall-clock time between client steps while it reconnects, for the login server to answer. */
const RECONNECT_STEP_MS = 20;

describe('a dropped connection in a boss fight', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, unknown> = {};

    const owner = () => scene.world.findPlayer(scene.username);
    /** The world's clock alone, without stepping the client: as if it were gone. */
    const tickWithoutClient = async (ticks: number) => {
        const driver = (scene as unknown as { harness: { tickDriver: { advance(n: number): Promise<void> } } }).harness.tickDriver;
        for (let tick = 0; tick < ticks; tick++) {
            await driver.advance(1);
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 75 });
        scene.placePlayer({
            at: { x: 2758, y: 3496 },
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            // A player away from their keyboard does not win the fight for them: no fighting back
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());

        const starting = startBossFight(owner()!, 'boss:false_knight');
        await time.advance(12);
        const fight = await starting;
        const outcome: { value?: BossOutcome } = {};
        fight.outcome.then(value => (outcome.value = value));
        const character = owner()!;

        // The connection drops
        const socket = character.socket;
        socket.destroy();
        await once(socket, 'close');
        seen.linkDead = character.linkDead;
        seen.stillInWorld = owner() === character;
        seen.stillHeld = character.lock.has('encounter');
        await tickWithoutClient(5);
        seen.fightGoesOn = fight.arena.open && fight.boss.exists && outcome.value === undefined;

        // The client notices and reconnects by itself. Until it has, the lockstep's byte count is the dead
        // connection's, which the new one never reaches, so the client is stepped without waiting on bytes
        const client = (scene as unknown as { client: { call<T>(op: string, args: object): Promise<T> } }).client;
        let status = { gameStatus: 0, inGame: false };
        // The reconnection is paced by the network and the login server's password check, not by ticks: the client
        // gets a moment of wall-clock time between steps, or its own patience runs out before the reply arrives
        for (let step = 0; step < 600 && (character.linkDead || !status.inGame); step++) {
            await new Promise(resolve => setTimeout(resolve, RECONNECT_STEP_MS));
            status = await client.call<{ gameStatus: number; inGame: boolean }>('tick', { loops: 30, awaitBytes: 0, serverTick: 0 });
        }
        seen.reconnected = !character.linkDead && owner() === character;
        seen.clientInGame = status.inGame;
        await time.advance(3);
        seen.stillInFight = fight.arena.open && character.arena === fight.arena;
        seen.clientSeesBoss = (await player.look(10)).entities.some(entity => entity.type === 'npc' && entity.name === 'White Knight');

        // Dropped again, and never back
        const second = character.socket;
        second.destroy();
        await once(second, 'close');
        await tickWithoutClient(LINK_DEAD_TICKS - 5);
        seen.inWorldBeforeTheEnd = owner() === character;
        await tickWithoutClient(10);
        seen.loggedOutAfter = owner() === null;
        seen.outcome = outcome.value;
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('keeps the character in the world, held in the fight, when the connection drops', () => {
        expect(seen.linkDead).toBe(true);
        expect(seen.stillInWorld).toBe(true);
        expect(seen.stillHeld).toBe(true);
        expect(seen.fightGoesOn).toBe(true);
    });

    it('gives the reconnecting client the same character, still in the fight', () => {
        expect(seen.reconnected).toBe(true);
        expect(seen.clientInGame).toBe(true);
        expect(seen.stillInFight).toBe(true);
        expect(seen.clientSeesBoss).toBe(true);
    });

    it('logs the character out after LINK_DEAD_TICKS when nobody comes back, and the fight counts as left', () => {
        expect(seen.inWorldBeforeTheEnd).toBe(true);
        expect(seen.loggedOutAfter).toBe(true);
        expect(seen.outcome).toBe('left');
    });
});
