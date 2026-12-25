import type { Npc } from '@engine/world/actor/npc';
import { underAttackBy } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Multi-way combat: in a multi-way area every aggressive NPC in range goes for the player; anywhere else the
 * single-way rule leaves the player to whoever got there first.
 */
const targets = (scene: Scene, npc: Npc): string | null => scene.truth().npcs.find(found => found.index === npc.worldIndex)?.target ?? null;

describe('two scorpions in Barbarian Village, a multi-way area', () => {
    const SEED = 45;
    const START = { x: 3084, y: 3425 };
    const WEST = { x: 3082, y: 3424 };
    const EAST = { x: 3086, y: 3424 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let west: Npc;
    let east: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: START, skills: { hitpoints: 50 } });
        west = await scene.spawnNpc('rs:scorpion', WEST);
        east = await scene.spawnNpc('rs:scorpion', EAST);
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has both after the player', async () => {
        await time.until({ observation: 'self.hit', maxTicks: 20 });
        await time.advance(6);
        expect(targets(scene, west)).toBe(scene.username);
        expect(targets(scene, east)).toBe(scene.username);
        expect((await player.look(2)).entities.filter(({ type, name }) => type === 'npc' && name === 'Scorpion').length).toBe(2);
    });
});

describe('two scorpions in Lumbridge, single-way', () => {
    const SEED = 46;
    const START = { x: 3223, y: 3221 };
    const NEAR = { x: 3225, y: 3221 };
    const FAR = { x: 3225, y: 3219 };

    let scene: Scene;
    let time: Lockstep;
    let near: Npc;
    let far: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: START, skills: { hitpoints: 50 } });
        near = await scene.spawnNpc('rs:scorpion', NEAR);
        far = await scene.spawnNpc('rs:scorpion', FAR);
        const begun = await scene.begin();
        time = begun.time;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('leaves the player to one of them', async () => {
        await time.until({ observation: 'self.hit', maxTicks: 20 });
        // Both may set out, seeing the player in the same tick; only the first to strike goes on to
        const player = scene.world.findPlayer(scene.username)!;
        const struck = new Set<unknown>();
        for (let tick = 0; tick < 20; tick++) {
            underAttackBy(player).forEach(attacker => struck.add(attacker));
            await time.advance(1);
        }
        expect([near, far].filter(npc => struck.has(npc)).length).toBe(1);
    });
});

describe('a player under attack in single-way combat who clicks another NPC', () => {
    const AT = { x: 3222, y: 3218 };
    let scene: Scene;
    let said: string[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 397 });
        scene.placePlayer({ at: AT, skills: { defence: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const attacker = await scene.spawnNpc('rs:goblin', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        await scene.spawnNpc('rs:goblin', { x: AT.x - 2, y: AT.y }, 'EAST', { respawn: false });
        const { player, time } = await scene.begin();
        turnOn(attacker, scene.world.findPlayer(scene.username)!);
        await time.until({ observation: 'self.hit', maxTicks: 20 });
        const other = (await player.look(4)).entities.find(
            entity => entity.type === 'npc' && entity.name === 'Goblin' && entity.index !== attacker.worldIndex,
        )!;
        await player.click(other.ref, 'Attack');
        said = (await time.advance(4)).observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is told "I\'m already under attack.", with the 2006 full stop', () => {
        expect(said).toContain("I'm already under attack.");
    });
});
