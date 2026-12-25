import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The first fight: a bronze dagger against a Lumbridge goblin, watched through the client. The goblin has
 * five hitpoints; at attack and strength 10 on the accurate stance the player hits at most 2, so the fight is
 * a handful of swings.
 */
describe('fighting a goblin with a bronze dagger', () => {
    const SEED = 11;
    const BRONZE_DAGGER = 1205;
    const BONES = 526;
    // The sword stab, as 2004scape and live captures of OSRS give daggers
    const STAB = 386;
    const GOBLIN_ATTACKS = [310, 309];
    const GOBLIN_DEATH = 313;
    const PLAYER = { x: 3222, y: 3218 };
    const GOBLIN_TILE = { x: 3223, y: 3218 };
    /**
     * Where seed 11 lands the killing blow; the rolls are the seed's, so any other tick is a change in the engine. The
     * world's wandering NPCs draw on the same rolls, so a change to how they wander moves it too: 2004Scape's wander
     * (a one-in-eight chance a tick, round the spawn) moved it from tick 12 to 32, and taking the old hand-placed
     * NPCs out of the world, for Lost City 377's (which a scene leaves out), to 40. It falls the tick after (monster-falls.scene)
     */
    const KILLING_BLOW_TICK = 40;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let goblin: Npc;
    let goblinView: EntityView | undefined;
    let midFight: Awaited<ReturnType<PlayerChannel['look']>>;
    const observed: Observation[] = [];

    const record = (observations: Observation[]): void => {
        observed.push(...observations);
    };
    const of = (type: string, where: Record<string, unknown> = {}): Observation[] =>
        observed.filter(
            observation => observation.type === type && Object.entries(where).every(([key, value]) => observation[key] === value),
        );

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: PLAYER, skills: { attack: 10, strength: 10 }, equipment: { main_hand: BRONZE_DAGGER } });
        goblin = await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;

        const look = await player.look(3);
        goblinView = look.entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin');
        await player.click(goblinView!.ref, 'Attack');

        record((await time.until({ observation: 'npc.hit', where: { index: goblin.worldIndex }, maxTicks: 10 })).observations);
        record((await time.until({ observation: 'self.hit', maxTicks: 12 })).observations);
        midFight = await player.look(3);
        record((await time.until({ observation: 'npc.animation', where: { animation: GOBLIN_DEATH }, maxTicks: 80 })).observations);
        record((await time.advance(5)).observations);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('offers Attack on the goblin', () => {
        expect(goblinView?.options).toContain('Attack');
    });

    it('swings with the dagger the tick before the first hit lands, since NPCs take their turn first', () => {
        const firstHit = of('npc.hit')[0];
        expect(firstHit).toBeDefined();
        expect(of('self.animation', { id: STAB, tick: Number(firstHit.tick) - 1 })).toHaveLength(1);
    });

    it('shows the goblin a health bar out of five', () => {
        const firstHit = of('npc.hit')[0];
        expect(firstHit.maxHitpoints).toBe(5);
        expect(firstHit.hitpoints).toBe(5 - Number(firstHit.damage));
    });

    it('swings every four ticks', () => {
        const ticks = of('self.animation', { id: STAB }).map(observation => observation.tick);
        expect(ticks.length).toBeGreaterThanOrEqual(2);
        for (let i = 1; i < ticks.length; i++) {
            expect(ticks[i] - ticks[i - 1]).toBe(4);
        }
    });

    it('is hit back by the goblin on the tick it swings', () => {
        const goblinSwing = of('npc.animation').find(observation => GOBLIN_ATTACKS.includes(Number(observation.animation)));
        const hitBack = of('self.hit')[0];
        expect(goblinSwing).toBeDefined();
        expect(hitBack).toBeDefined();
        expect(hitBack.tick).toBe(goblinSwing!.tick);
        expect(hitBack.maxHitpoints).toBe(10);
    });

    it('faces the goblin, and the goblin faces back, while the fight is on', () => {
        const goblinMidFight = midFight.entities.find(entity => entity.type === 'npc' && entity.index === goblin.worldIndex);
        expect(midFight.self.facing).toEqual({ type: 'npc', index: goblin.worldIndex });
        expect(goblinMidFight?.facing?.type).toBe('player');
    });

    it('faces nothing once the goblin is gone', async () => {
        const look = await player.look(3);
        expect(look.self.facing).toBeNull();
    });

    it('sees the goblin die, on the same tick every run of this seed', () => {
        const deaths = of('npc.animation', { animation: GOBLIN_DEATH });
        expect(deaths).toHaveLength(1);
        expect(of('npc.hit', { hitpoints: 0 }).map(({ tick }) => tick)).toEqual([KILLING_BLOW_TICK]);
        expect(deaths[0].tick).toBe(KILLING_BLOW_TICK + 1);
    });

    it('finds bones where the goblin stood', async () => {
        const look = await player.look(3);
        const bones = look.groundItems.find(item => item.id === BONES);
        expect(bones?.at).toEqual(GOBLIN_TILE);
    });

    it('has earned attack and hitpoints experience', () => {
        const { skills } = scene.truth().player;
        expect(skills.attack.exp).toBeGreaterThan(1154);
        expect(skills.hitpoints.exp).toBeGreaterThan(1154);
    });

    it('is out of the fight once the goblin is gone', () => {
        const truth = scene.truth();
        expect(truth.player.combat.target).toBeNull();
        expect(truth.npcs.find(npc => npc.index === goblin.worldIndex)).toBeUndefined();
    });
});

/**
 * Melee reach is orthogonal: a player who walks to a goblin must end beside it, never on a diagonal corner and
 * never on its tile, or the fight never starts.
 */
describe('walking to a goblin that stands off the diagonal', () => {
    const SEED = 12;
    const BRONZE_DAGGER = 1205;
    const PLAYER = { x: 3222, y: 3218 };
    const GOBLIN_TILE = { x: 3225, y: 3221 };

    let scene: Scene;
    let goblin: Npc;
    let firstHit: Observation | undefined;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: PLAYER, skills: { attack: 10, strength: 10 }, equipment: { main_hand: BRONZE_DAGGER } });
        goblin = await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        const { player, time } = await scene.begin();

        const look = await player.look(5);
        const view = look.entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin');
        await player.click(view!.ref, 'Attack');
        const until = await time.until({ observation: 'npc.hit', where: { index: goblin.worldIndex }, maxTicks: 15 });
        firstHit = until.observations.find(observation => observation.type === 'npc.hit');
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('reaches the goblin and lands the first hit', () => {
        expect(firstHit).toBeDefined();
    });

    it('stands orthogonally beside it, not on a corner or on its tile', () => {
        const { position } = scene.truth().player;
        const dx = Math.abs(position.x - GOBLIN_TILE.x);
        const dy = Math.abs(position.y - GOBLIN_TILE.y);
        expect(dx + dy).toBe(1);
    });
});

/**
 * A fence is not a safe spot. The road east of Lumbridge runs between fences, with wall flags on the tile edges
 * and goblins on both sides; a goblin standing on the far side of the fence is beside the player but out of
 * reach, and the player must walk round.
 */
describe('a goblin on the other side of a fence', () => {
    const SEED = 13;
    const BRONZE_DAGGER = 1205;
    const ROAD = { x: 3260, y: 3237 };
    const ACROSS_THE_FENCE = { x: 3261, y: 3237 };

    let scene: Scene;
    let goblin: Npc;
    let early: Observation[] = [];
    let later: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: ROAD, skills: { attack: 10, strength: 10 }, equipment: { main_hand: BRONZE_DAGGER } });
        goblin = await scene.spawnNpc('rs:goblin', ACROSS_THE_FENCE);
        const { player, time } = await scene.begin();

        const look = await player.look(2);
        const view = look.entities.find(
            entity => entity.type === 'npc' && entity.at.x === ACROSS_THE_FENCE.x && entity.at.y === ACROSS_THE_FENCE.y,
        );
        await player.click(view!.ref, 'Attack');
        early = (await time.advance(3)).observations;
        later = (await time.until({ observation: 'npc.hit', where: { index: goblin.worldIndex }, maxTicks: 40 })).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('does not hit it through the fence', () => {
        expect(early.filter(observation => observation.type === 'npc.hit')).toHaveLength(0);
    });

    it('hits it only from a tile the fence does not separate from it', () => {
        const hit = later.find(observation => observation.type === 'npc.hit');
        const { position } = scene.truth().player;
        if (hit) {
            expect(position).not.toEqual({ ...ROAD, level: 0 });
            expect(Math.abs(position.x - ACROSS_THE_FENCE.x) + Math.abs(position.y - ACROSS_THE_FENCE.y)).toBe(1);
        } else {
            expect(position).toEqual({ ...ROAD, level: 0 });
        }
    });
});

/**
 * The other side of the fence: an NPC pursues by stepping straight at its target, sidestepping when the step is
 * blocked, and never finds a way round. A running player who gets a fence between them and a goblin leaves it
 * pacing on its own side, which is a safe spot. The fence is spawned for the scene so the geometry is known:
 * five wall segments down the west edge of the goblin's column.
 */
describe('running behind a fence from a goblin', () => {
    const SEED = 14;
    const BRONZE_DAGGER = 1205;
    const FENCE = 2068;
    const FENCE_COLUMN = 3224;
    const BEHIND_THE_FENCE = { x: 3222, y: 3218 };
    const GOBLIN_TILE = { x: FENCE_COLUMN, y: 3218 };

    let scene: Scene;
    let goblin: Npc;
    let afterTheRetreat: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({
            at: BEHIND_THE_FENCE,
            skills: { attack: 10, strength: 10 },
            equipment: { main_hand: BRONZE_DAGGER },
            settings: { runEnabled: true },
        });
        goblin = await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        for (let y = GOBLIN_TILE.y - 2; y <= GOBLIN_TILE.y + 2; y++) {
            // A wall on the west edge of each tile in the column: between the goblin's side and the player's
            scene.spawnObject({ id: FENCE, at: { x: FENCE_COLUMN, y }, type: 0, orientation: 0 });
        }
        const { player, time } = await scene.begin();

        const look = await player.look(3);
        const view = look.entities.find(entity => entity.type === 'npc' && entity.at.x === GOBLIN_TILE.x && entity.at.y === GOBLIN_TILE.y);
        await player.click(view!.ref, 'Attack');
        await time.until({ observation: 'self.hit', maxTicks: 20 });

        await player.walkTo(BEHIND_THE_FENCE.x, BEHIND_THE_FENCE.y);
        afterTheRetreat = (await time.advance(20)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('went round the fence to land the first hit, and ran back behind it', () => {
        expect(scene.truth().player.position).toEqual({ ...BEHIND_THE_FENCE, level: 0 });
    });

    it('leaves the goblin on its own side of the fence', () => {
        const chaser = scene.truth().npcs.find(npc => npc.index === goblin.worldIndex);
        expect(chaser?.position.x).toBeGreaterThanOrEqual(FENCE_COLUMN);
    });

    it('is not hit again once behind the fence', () => {
        const lastTick = scene.truth().tick;
        expect(afterTheRetreat.filter(observation => observation.type === 'self.hit' && observation.tick > lastTick - 8)).toHaveLength(0);
    });
});

/**
 * Dying: a player with one hitpoint stands where a scorpion will find them. The death animation plays three ticks after
 * the killing hit lands, "Oh dear, you are dead!" is said, and the player is back in Lumbridge with full
 * hitpoints and nothing lost.
 */
describe('dying to a scorpion', () => {
    const SEED = 15;
    const DEATH = 836;
    // The castle's east passage: far enough from the respawn tile that the scorpion cannot see the player come back
    const START = { x: 3232, y: 3218 };
    const SCORPION_TILE = { x: 3230, y: 3218 };
    const RESPAWN = { x: 3222, y: 3218, level: 0 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let died: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: START, skills: { hitpoints: 1 } });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        // Only now: it strikes in the first tick it sees the player, and could have killed them before the login was over
        await scene.world.spawnNpc('rs:scorpion', new Position(SCORPION_TILE.x, SCORPION_TILE.y, 0), 'SOUTH');
        died = (await time.until({ observation: 'self.animation', where: { id: DEATH }, maxTicks: 60 })).observations;
        await time.advance(8);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('plays the death animation three ticks after the killing hit lands', () => {
        const death = died.find(observation => observation.type === 'self.animation' && observation.id === DEATH);
        const killingHit = died.filter(observation => observation.type === 'self.hit' && Number(observation.hitpoints) === 0).pop();
        expect(death).toBeDefined();
        expect(death!.tick - killingHit!.tick).toBe(3);
    });

    it('is told', async () => {
        const { chat } = await player.look(1);
        expect(chat.some(line => line.text === 'Oh dear, you are dead!')).toBe(true);
    });

    it('comes back in Lumbridge with full hitpoints and no fight', () => {
        const truth = scene.truth();
        expect(truth.player.position).toEqual(RESPAWN);
        expect(truth.player.combat.hitpoints).toBe(truth.player.combat.maxHitpoints);
        expect(truth.player.combat.dying).toBe(false);
        expect(truth.player.combat.target).toBeNull();
    });

    it('is standing, not still lying dead, and can walk away', async () => {
        expect((await player.look(0)).self.animation).toBeNull();

        await player.walkTo(RESPAWN.x - 3, RESPAWN.y);
        await time.advance(5);

        const { position } = (await player.look(0)).self;
        expect({ x: position.x, y: position.y }).toEqual({ x: RESPAWN.x - 3, y: RESPAWN.y });
    });
});

/**
 * Aggression: a scorpion goes for a weak player who comes within its hunt range, without being attacked first.
 * The scorpion is two tiles wide, so this is also the footprint reach: it stops beside the player, never on a
 * corner.
 */
describe('a scorpion that sees a weak player', () => {
    const SEED = 16;
    // 248, once written as its attack, holds its last frame: the death (npc-sequence-skeletons.ts)
    const SCORPION_ATTACK = 246;
    const START = { x: 3223, y: 3221 };
    const SCORPION_TILE = { x: 3225, y: 3221 };

    let scene: Scene;
    let player: PlayerChannel;
    let scorpion: Npc;
    let firstHit: Observation | undefined;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: START });
        scorpion = await scene.spawnNpc('rs:scorpion', SCORPION_TILE);
        const begun = await scene.begin();
        player = begun.player;
        const until = await begun.time.until({ observation: 'self.hit', maxTicks: 20 });
        firstHit = until.observations.find(observation => observation.type === 'self.hit');
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has attack, block and death animations the client knows', async () => {
        for (const id of [SCORPION_ATTACK, 247, 248]) {
            expect((await player.animation(id)).exists).toBe(true);
        }
    });

    it('comes over and attacks unprovoked', () => {
        expect(firstHit).toBeDefined();
        const chaser = scene.truth().npcs.find(npc => npc.index === scorpion.worldIndex);
        expect(chaser?.target).toBe('harness');
    });

    it('stands orthogonally beside the player with its two-tile footprint', () => {
        const chaser = scene.truth().npcs.find(npc => npc.index === scorpion.worldIndex);
        const { position } = scene.truth().player;
        const dx = Math.max(chaser!.position.x - position.x, 0, position.x - (chaser!.position.x + 1));
        const dy = Math.max(chaser!.position.y - position.y, 0, position.y - (chaser!.position.y + 1));
        expect(dx + dy).toBe(1);
    });

    it('is faced by the player who fights back', async () => {
        const look = await player.look(3);
        expect(look.self.facing).toEqual({ type: 'npc', index: scorpion.worldIndex });
    });
});
