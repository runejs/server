import type { NpcAttackActionHook } from '@engine/action/pipe/npc-attack.action';
import type { PlayerDefeatActionHook } from '@engine/action/pipe/player-defeat.action';
import type { PlayerDeathRulesActionHook } from '@engine/action/pipe/player-death-rules.action';
import { actionHookMap } from '@engine/plugins/loader';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Item } from '@engine/world/items/item';
import { Position } from '@engine/world/position';
import { setPhase } from '@plugins/combat/core/boss';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The hooks arenas and bosses are built from, agreed with rune-js-missing-features: the rules of a player's death
 * (where they come back, and what is lost going to content rather than the ground), a player spared at nothing,
 * damage no swing dealt, an NPC's turn replaced by a special with its own pace, and a boss moved into its next
 * phase mid-fight.
 */
const PLAYER = { x: 3222, y: 3218 };
const ARENA_EXIT = new Position(3217, 3218, 0);
const RUNE_SCIMITAR = 1333;
const COINS = 995;
const BRONZE_DAGGER = 1205;
const LOBSTER = 379;

const harness = () => activeWorld.findPlayer('harness')!;

/**
 * Adds a hook for the length of a scene; the scene's world is its own, so nothing is taken out after.
 */
const addHook = (type: string, hook: object): void => {
    actionHookMap[type] = [...(actionHookMap[type] ?? []), { type, ...hook }];
};

describe('an arena death', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let lost: Item[] | undefined;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 131 });
        scene.placePlayer({
            at: PLAYER,
            equipment: { main_hand: RUNE_SCIMITAR },
            inventory: [{ itemId: COINS, amount: 100 }, BRONZE_DAGGER, LOBSTER, LOBSTER, LOBSTER],
        });
        let time: Lockstep;
        ({ player, time } = await scene.begin());
        addHook('player_death_rules', {
            handler: ({ rules }) => {
                rules.respawnAt = ARENA_EXIT;
                rules.onLost = held => {
                    lost = held;
                };
            },
        } satisfies Partial<PlayerDeathRulesActionHook>);
        dealDamage(harness(), { damage: 99 });
        await time.advance(10);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('comes back where the arena says', () => {
        const { position } = scene.truth().player;
        expect({ x: position.x, y: position.y }).toEqual({ x: ARENA_EXIT.x, y: ARENA_EXIT.y });
    });

    it('keeps the three priciest units and hands the rest to the arena, not the ground', () => {
        expect(lost?.length).toBeGreaterThan(0);
        const kept = scene.truth().player.inventory;
        expect(kept.reduce((units, item) => units + Math.min(item.amount, 3), 0)).toBeLessThanOrEqual(3);
        expect(lost?.some(item => item.itemId === COINS)).toBe(true);
        expect(scene.truth().player.equipment.main_hand).toBeUndefined();
    });

    it('leaves nothing on the ground where the player fell, not even bones', async () => {
        const where = (await player.look(8)).groundItems.filter(item => item.at.x === PLAYER.x && item.at.y === PLAYER.y);
        expect(where).toEqual([]);
    });
});

describe('a death that costs nothing', () => {
    let scene: Scene;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 132 });
        scene.placePlayer({ at: PLAYER, equipment: { main_hand: RUNE_SCIMITAR }, inventory: [BRONZE_DAGGER, LOBSTER] });
        const { time } = await scene.begin();
        addHook('player_death_rules', {
            handler: ({ rules }) => {
                rules.dropItems = false;
            },
        } satisfies Partial<PlayerDeathRulesActionHook>);
        dealDamage(harness(), { damage: 99 });
        await time.advance(10);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('keeps everything, worn and carried', () => {
        expect(scene.truth().player.equipment.main_hand).toBe(RUNE_SCIMITAR);
        expect(scene.truth().player.inventory.map(item => item.itemId)).toEqual([BRONZE_DAGGER, LOBSTER]);
    });
});

describe('a player spared at nothing, by a hazard', () => {
    let scene: Scene;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 133 });
        scene.placePlayer({ at: PLAYER, skills: { hitpoints: 30 } });
        const { time } = await scene.begin();
        addHook('player_defeat', {
            handler: ({ player, spare }) => {
                spare();
                setHitpoints(player, 1);
            },
        } satisfies Partial<PlayerDefeatActionHook>);
        dealDamage(harness(), { damage: 99 });
        await time.advance(6);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('does not die, and stays at what the hook left', () => {
        const { combat } = scene.truth().player;
        expect(combat.dying).toBe(false);
        expect(combat.hitpoints).toBe(1);
    });

    it('is not counted as under attack by anyone', () => {
        const { combat } = scene.truth().player;
        expect(combat.inCombat).toBe(false);
        expect(combat.target).toBeNull();
    });
});

describe("a black knight whose turns are a boss's special", () => {
    const SPECIAL_ANIMATION = 406;
    const SPECIAL_SPEED = 9;
    let scene: Scene;
    let seen: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 134 });
        scene.placePlayer({ at: PLAYER, skills: { attack: 60, defence: 60, hitpoints: 60 } });
        await scene.spawnNpc('rs:black_knight', { x: PLAYER.x + 1, y: PLAYER.y }, 'WEST', { respawn: false });
        let player: PlayerChannel;
        let time: Lockstep;
        ({ player, time } = await scene.begin());
        addHook('npc_attack', {
            npcs: 'rs:black_knight',
            handler: ({ npc, target, replace }) => {
                replace(
                    () => {
                        npc.playAnimation(SPECIAL_ANIMATION);
                        dealDamage(target, { damage: 2, source: npc });
                    },
                    { speed: SPECIAL_SPEED },
                );
            },
        } satisfies Partial<NpcAttackActionHook>);
        const knight = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Black Knight')!;
        await player.click(knight.ref, 'Attack');
        seen = (await time.advance(30)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('performs the special at its own pace', () => {
        const ticks = seen
            .filter(observation => observation.type === 'npc.animation' && observation.animation === SPECIAL_ANIMATION)
            .map(observation => Number(observation.tick));
        expect(ticks.length).toBeGreaterThanOrEqual(2);
        for (let i = 1; i < ticks.length; i++) {
            expect(ticks[i] - ticks[i - 1]).toBe(SPECIAL_SPEED);
        }
    });

    it("lands the special's damage, and never the knight's own swing", () => {
        expect(seen.some(observation => observation.type === 'self.hit' && observation.damage === 2)).toBe(true);
        expect(seen.some(observation => observation.type === 'npc.animation' && observation.animation === 390)).toBe(false);
    });
});

describe('a boss moved into its next phase mid-fight', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let boss: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 135 });
        scene.placePlayer({ at: PLAYER, skills: { attack: 60, defence: 60, hitpoints: 60 }, settings: { autoRetaliateEnabled: false } });
        boss = await scene.spawnNpc('rs:black_knight', { x: PLAYER.x + 1, y: PLAYER.y }, 'WEST', { respawn: false });
        ({ player, time } = await scene.begin());
        const knight = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Black Knight')!;
        await player.click(knight.ref, 'Attack');
        await time.until({ observation: 'npc.hit', maxTicks: 12 });
        // Half its hitpoints gone, then the second phase
        setHitpoints(boss, 21);
        setPhase(boss, 'rs:white_knight', { keepHitpoints: 'ratio' });
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("becomes the phase's NPC at the same share of its hitpoints", () => {
        const state = scene.truth().npcs.find(npc => npc.index === boss.worldIndex)!;
        expect(state.key).toBe('rs:white_knight');
        expect(state.maxHitpoints).toBe(52);
        expect(state.hitpoints).toBe(26);
    });

    it("fights on with the phase's own swing", async () => {
        const fight = await time.until({ observation: 'npc.animation', where: { animation: 406 }, maxTicks: 20 });
        expect(fight.observations.some(observation => observation.type === 'npc.animation' && observation.animation === 406)).toBe(true);
        expect((await player.look(3)).entities.some(entity => entity.type === 'npc' && entity.name === 'White Knight')).toBe(true);
    });
});
