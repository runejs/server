import { findNpc } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { standDown, turnOn } from '@plugins/combat/core/turn-on';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * NPCs that content adds at run time, the way a quest stages a fight: one spawned with `respawn: false` dies for
 * good rather than coming back on the spawn files' timer, and one added to a player's instance is seen in that
 * instance alone. The `::npc`
 * command, given a configured NPC's game id, spawns one that can be fought.
 */
const PLAYER = { x: 3222, y: 3218 };

const npcNamed = async (player: PlayerChannel, name: string) =>
    (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.name === name);

describe('a goblin a quest spawned, killed', () => {
    let scene: Scene;
    let before: number;
    const goblinCount = () => scene.truth().npcs.filter(npc => npc.key === 'rs:goblin').length;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 91 });
        scene.placePlayer({ at: PLAYER, skills: { attack: 60, strength: 60, hitpoints: 40 } });
        await scene.spawnNpc('rs:goblin', { x: PLAYER.x + 1, y: PLAYER.y }, 'SOUTH', { respawn: false });
        const { player, time } = await scene.begin();
        before = goblinCount();
        await player.click((await npcNamed(player, 'Goblin'))!.ref, 'Attack');
        await time.until({ observation: 'npc.animation', where: { animation: 313 }, maxTicks: 60 });
        await time.advance(findNpc('rs:goblin')!.respawnTime! + 10);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('does not come back', () => {
        // Every goblin in the world is counted, so the spawn files' own goblins, which do come back, cancel out
        expect(goblinCount()).toBe(before - 1);
    });
});

describe('a black knight spawned in a player instance', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 92 });
        scene.placePlayer({ at: PLAYER });
        ({ player, time } = await scene.begin());
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is not seen from the global world', async () => {
        const elsewhere = new WorldInstance('elsewhere');
        const harness = activeWorld.findPlayer('harness')!;
        const stash = harness.instance;
        harness.instance = elsewhere;
        await activeWorld.spawnNpc('rs:black_knight', new Position(PLAYER.x + 2, PLAYER.y), 'WEST', 0, elsewhere.instanceId);
        harness.instance = stash;
        await time.advance(2);
        expect(await npcNamed(player, 'Black Knight')).toBeUndefined();
    });

    it('is refused when the instance does not exist', async () => {
        await expect(activeWorld.spawnNpc('rs:black_knight', new Position(PLAYER.x + 2, PLAYER.y), 'WEST', 0, 'nowhere')).rejects.toThrow(
            'No world instance nowhere.',
        );
    });
});

describe('::npc with a configured game id', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 93 });
        scene.placePlayer({ at: PLAYER, rights: 'admin', skills: { attack: 60, strength: 60, defence: 60, hitpoints: 60 } });
        ({ player, time } = await scene.begin());
        await player.say('::npc 178');
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('spawns a black knight that can be fought', async () => {
        const knight = await npcNamed(player, 'Black Knight');
        expect(knight).toBeDefined();
        await player.click(knight!.ref, 'Attack');
        const fight = await time.until({ observation: 'npc.hit', maxTicks: 15 });
        expect(fight.observations.some(observation => observation.type === 'npc.hit')).toBe(true);
        expect(scene.truth().npcs.find(npc => npc.key === 'rs:black_knight')).toBeDefined();
    });
});

/**
 * A knight of the Round Table turned on the player by content: Sir Lancelot has only Talk-to in the cache, so
 * he becomes a Black Knight that can fight, attacks unprovoked, and can be fought back.
 */
describe('Sir Lancelot turned on the player', () => {
    const SIR_LANCELOT = 239;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let lancelot: Npc;
    let before: Awaited<ReturnType<typeof npcNamed>>;
    let struck: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 94 });
        scene.placePlayer({ at: PLAYER, skills: { attack: 60, strength: 60, defence: 1, hitpoints: 60 } });
        lancelot = await scene.spawnNpc(SIR_LANCELOT, { x: PLAYER.x + 1, y: PLAYER.y });
        ({ player, time } = await scene.begin());
        before = await npcNamed(player, 'Sir Lancelot');
        expect(turnOn(lancelot, activeWorld.findPlayer('harness')!, { as: 'rs:black_knight' })).toBe(true);
        struck = (await time.until({ observation: 'self.hit', maxTicks: 15 })).observations.some(
            observation => observation.type === 'self.hit',
        );
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('could not be attacked before', async () => {
        expect(before?.options).not.toContain('Attack');
    });

    it('attacks without being attacked', () => {
        expect(struck).toBe(true);
        expect(scene.truth().npcs.find(npc => npc.index === lancelot.worldIndex)?.target).toBe('harness');
    });

    it('can be fought back as a black knight', async () => {
        const knight = await npcNamed(player, 'Black Knight');
        expect(knight?.options).toContain('Attack');
        await player.click(knight!.ref, 'Attack');
        const fight = await time.until({ observation: 'npc.hit', maxTicks: 15 });
        expect(fight.observations.some(observation => observation.type === 'npc.hit' && observation.index === lancelot.worldIndex)).toBe(
            true,
        );
    });
});

/**
 * A turned knight standing down, as a quest has a beaten one yield: the fight ends without a death, he is Sir
 * Lancelot again with none of the black knight's stats, at his own full hitpoints, and the world keeps ticking.
 */
describe('Sir Lancelot standing down', () => {
    const SIR_LANCELOT = 239;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let lancelot: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 95 });
        scene.placePlayer({ at: PLAYER, skills: { attack: 60, strength: 60, defence: 60, hitpoints: 60 } });
        lancelot = await scene.spawnNpc(SIR_LANCELOT, { x: PLAYER.x + 1, y: PLAYER.y });
        ({ player, time } = await scene.begin());
        const harness = activeWorld.findPlayer('harness')!;
        turnOn(lancelot, harness, { as: 'rs:black_knight' });
        await time.until({ observation: 'self.hit', maxTicks: 15 });
        standDown(lancelot, harness, { as: 'rs:sir_lancelot' });
        await time.advance(6);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is himself again, fighting no one, with none of the black knight in him', async () => {
        expect((await npcNamed(player, 'Sir Lancelot'))?.options).not.toContain('Attack');
        const state = scene.truth().npcs.find(npc => npc.index === lancelot.worldIndex)!;
        expect(state.target).toBeNull();
        expect(state.dying).toBe(false);
        expect(state.skills.attack).toBe(1);
        expect(state.hitpoints).toBe(state.maxHitpoints);
        expect(scene.truth().player.combat.target).toBeNull();
    });
});

/**
 * An NPC that wanders, set down far beyond its bounds: it used to roll tiles for ever looking for one within its
 * radius, hanging the tick. Now it stays put and the world moves on.
 */
describe('a wandering goblin far from home', () => {
    let scene: Scene;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 96 });
        scene.placePlayer({ at: PLAYER });
        ({ time } = await scene.begin());
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('does not hang the world', async () => {
        const goblin = await activeWorld.spawnNpc('rs:goblin', new Position(PLAYER.x + 3, PLAYER.y), 'WEST', 1, null, { respawn: false });
        goblin.teleport(new Position(PLAYER.x + 3, PLAYER.y + 10));
        goblin.initiateRandomMovement();
        const before = scene.truth().tick;
        await time.advance(10);
        expect(scene.truth().tick).toBe(before + 10);
    });
});

/**
 * A quest fight follows the player: a knight turned on a player who steps back out of its spawn's leash keeps
 * after them, as a quest duel must, rather than letting go and walking home.
 */
describe('a turned knight whose player steps back', () => {
    const SIR_LANCELOT = 239;
    let scene: Scene;
    let lancelot: Npc;
    let struckAfterStepping: boolean;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 97 });
        scene.placePlayer({
            at: PLAYER,
            skills: { attack: 60, strength: 60, defence: 1, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        lancelot = await scene.spawnNpc(SIR_LANCELOT, { x: PLAYER.x + 1, y: PLAYER.y });
        const { player, time } = await scene.begin();
        turnOn(lancelot, activeWorld.findPlayer('harness')!, { as: 'rs:black_knight' });
        await time.until({ observation: 'self.hit', maxTicks: 15 });
        // Six tiles back along the row, well past a spawn radius of nothing and two more
        await player.walkTo(PLAYER.x - 6, PLAYER.y);
        await time.advance(8);
        struckAfterStepping = (await time.until({ observation: 'self.hit', maxTicks: 20 })).observations.some(
            observation => observation.type === 'self.hit',
        );
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('follows and keeps fighting', () => {
        expect(scene.truth().npcs.find(npc => npc.index === lancelot.worldIndex)?.target).toBe('harness');
        expect(struckAfterStepping).toBe(true);
    });
});
