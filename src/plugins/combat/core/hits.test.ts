import { DamageType } from '@engine/world/actor/update-flags';
import { flushPromises, playTick } from '@engine/world/actor/utils/_testing';
import { createCombatActor } from './_testing';
import { combatStateOf, hitpointsOf, inCombat } from './combat-state';
import { type DamageOptions, type PendingHit, dealDamage, land, queueHit, showBlock } from './hits';
import { HITPOINTS_REGENERATION_TICKS, restartHitpointsRegeneration } from './regeneration';

jest.mock('@engine/world', () => ({ activeWorld: { findPlayer: () => null } }));
jest.mock('@engine/config/config-handler', () => ({
    findItem: jest.fn(),
    findNpc: jest.fn((key: string) =>
        key === 'rs:goblin'
            ? { combatAnimations: { defend: 312, death: 313 }, combat: { deathTicks: 3, sounds: { defend: 472 } } }
            : key === 'rs:death_spawn'
              ? { combat: { unnoticed: true } }
              : key === 'rs:loar_shade'
                ? { combat: { missesUnnoticed: true } }
                : undefined,
    ),
}));

describe('a blow of an NPC whose blows put nobody in combat', () => {
    it.each([
        ['rs:goblin', true],
        ['rs:death_spawn', false],
    ])('%s: in combat %s, hurt and credited either way', async (key, fighting) => {
        const player = createCombatActor('player');
        const monster = createCombatActor('npc', key);
        player.actor.skills.setLevel('hitpoints', 5);
        await land(player.actor, { source: monster.actor, damage: 2, kind: 'hit', combatType: 'melee', attackType: 'slash', delay: 0 });

        expect(hitpointsOf(player.actor)).toBe(3);
        expect(combatStateOf(player.actor).damageLog.get(monster.actor)).toBe(2);
        expect(inCombat(player.actor)).toBe(fighting);
        expect(combatStateOf(player.actor).attackers.has(monster.actor)).toBe(fighting);
    });
});

describe('a blow of an NPC whose misses put nobody in combat', () => {
    it.each([
        ['rs:goblin', false, true],
        ['rs:loar_shade', false, false],
        // One that strikes true and takes nothing is a blow all the same
        ['rs:loar_shade', true, true],
    ])('%s, striking true %s: in combat %s, and told so to content', async (key, accurate, fighting) => {
        const player = createCombatActor('player');
        const monster = createCombatActor('npc', key);
        await land(player.actor, { source: monster.actor, damage: 0, kind: 'miss', accurate, combatType: 'melee', delay: 0 });

        expect(inCombat(player.actor)).toBe(fighting);
        expect(combatStateOf(player.actor).attackers.has(monster.actor)).toBe(fighting);
        const [[, { hit }]] = (player.actor.actionPipeline.call as jest.Mock).mock.calls.filter(([event]) => event === 'combat_hit');
        expect(hit.unnoticed ?? false).toBe(!fighting);
    });
});

describe('what a blow does as it lands', () => {
    it('goes by what it inflicts, no more than was left, and not by what was rolled', async () => {
        const target = createCombatActor('npc', 'rs:goblin');
        target.actor.skills.setLevel('hitpoints', 3);
        const landed = jest.fn();
        await land(target.actor, {
            source: createCombatActor('player').actor,
            damage: 16,
            kind: 'hit',
            combatType: 'magic',
            delay: 0,
            landed,
        });
        expect(landed.mock.calls).toEqual([[3]]);
    });
});

/** Whom content is told of as a monster is brought to nothing: a quest's foe counts for them, spares them, or is whole again. */
describe('whose a defeat is', () => {
    const called = (username: string) => Object.assign(createCombatActor('player').actor, { username });
    const beater = async (...blows: (Pick<PendingHit, 'source'> & { kind?: PendingHit['kind'] })[]) => {
        const monster = createCombatActor('npc', 'rs:goblin').actor;
        monster.skills.setLevel('hitpoints', 2 * blows.length);
        Object.assign(combatStateOf(monster), { maxHitpoints: 100 });
        for (const { source, kind = 'hit' } of blows) {
            await land(monster, { source, damage: 2, kind, delay: 0 });
        }
        const [[, { killer }]] = (monster.actionPipeline.call as jest.Mock).mock.calls.filter(([event]) => event === 'npc_defeat');
        return (killer as { username: string } | null)?.username ?? null;
    };
    const [one, other] = [called('one'), called('other')];

    it("is the striker's", async () => {
        expect(await beater({ source: one }, { source: one }, { source: other })).toBe('other');
    });

    it('is of whoever struck last where poison or a ring of recoil ends it', async () => {
        expect(await beater({ source: one }, { source: null, kind: 'poison' })).toBe('one');
        expect(await beater({ source: one }, { source: one }, { source: other }, { source: null })).toBe('other');
    });

    it('is of whom it fights when nobody has struck it at all', async () => {
        const monster = createCombatActor('npc', 'rs:goblin').actor;
        monster.skills.setLevel('hitpoints', 2);
        combatStateOf(monster).target = one;
        await land(monster, { source: null, damage: 2, kind: 'hit', delay: 0 });
        expect((monster.actionPipeline.call as jest.Mock).mock.calls.find(([event]) => event === 'npc_defeat')?.[1].killer).toBe(one);
        expect(await beater({ source: null })).toBeNull();
    });

    it("is nobody's when the striker has left the world with the shot in the air", async () => {
        expect(await beater({ source: Object.assign(called('gone'), { hasLeft: true }) })).toBeNull();
    });
});

describe("damage that is nobody's", () => {
    const toldOf = async (options: DamageOptions) => {
        const player = createCombatActor('player');
        const { actor } = player;
        actor.skills.setLevel('hitpoints', 5);
        dealDamage(actor, options);
        await player.advance(1);
        const [[, { hit, source }]] = (actor.actionPipeline.call as jest.Mock).mock.calls.filter(([event]) => event === 'combat_hit');
        return { blow: !!hit.unowned, source, fighting: inCombat(actor) };
    };

    it.each<[string, DamageOptions, boolean]>([
        ["a thing's blow that takes nothing", { damage: 0, unowned: true }, true],
        ['poison that takes nothing', { damage: 0, kind: 'poison' }, false],
        ['a hazard that does not say it is a blow', { damage: 0 }, false],
    ])('%s: told as a blow only when it is one, and never a fight', async (_, options, blow) => {
        expect(await toldOf(options)).toEqual({ blow, source: null, fighting: false });
    });
});

describe('a shot in the air at one who is taken to another place', () => {
    it.each([
        ["a monster's", true],
        ["nobody's", false],
    ])('%s does not follow them there', async (_, owned) => {
        const player = createCombatActor('player');
        const monster = createCombatActor('npc');
        const [cave, city] = [{}, {}];
        const isIn = (instance: object) => Object.defineProperty(player.actor, 'instance', { value: instance, configurable: true });
        player.actor.skills.setLevel('hitpoints', 5);
        const shot = () => queueHit(player.actor, { source: owned ? monster.actor : null, damage: 2, kind: 'hit', delay: 2 });

        isIn(cave);
        shot();
        await player.advance(1);
        isIn(city);
        await player.advance(4);
        expect(hitpointsOf(player.actor)).toBe(5);

        // One shot there lands there
        shot();
        await player.advance(4);
        expect(hitpointsOf(player.actor)).toBe(3);
    });
});

describe('the cry of a goblin struck by a player', () => {
    const heardOf = async (hit: Partial<PendingHit>): Promise<unknown[][]> => {
        const player = createCombatActor('player');
        const goblin = createCombatActor('npc', 'rs:goblin');
        const playSound = jest.fn();
        Object.assign(player.actor, { playSound });
        goblin.actor.skills.setLevel('hitpoints', 5);
        await land(goblin.actor, { source: player.actor, damage: 1, kind: 'hit', combatType: 'melee', delay: 0, ...hit });
        return playSound.mock.calls;
    };

    it.each<[string, Partial<PendingHit>]>([
        ['a blow that hurts', {}],
        ['a blow of nothing', { damage: 0, kind: 'miss' }],
        ['an arrow, undelayed as it lands', { combatType: 'ranged', delay: 2 }],
        ['a spell that binds and shows no splat', { damage: 0, combatType: 'magic', splat: false, accurate: true }],
    ])('is heard with %s', async (_name, hit) => {
        expect(await heardOf(hit)).toEqual([[472, 1, 0]]);
    });

    it.each<[string, Partial<PendingHit>]>([
        ['a spell that splashes', { damage: 0, kind: 'miss', combatType: 'magic', splat: false, accurate: false }],
        ['a shove', { damage: 0, kind: 'miss', splat: false }],
        ['poison', { kind: 'poison' }],
        ['a ring of recoil', { recoil: true }],
    ])('is not heard with %s', async (_name, hit) => {
        expect(await heardOf(hit)).toEqual([]);
    });
});

describe('a hit on a goblin', () => {
    let goblin: ReturnType<typeof createCombatActor>;
    let player: ReturnType<typeof createCombatActor>;
    const hit = (overrides: Partial<PendingHit> = {}): PendingHit => ({
        source: player.actor,
        damage: 2,
        kind: 'hit',
        combatType: 'melee',
        attackType: 'stab',
        delay: 0,
        ...overrides,
    });

    /**
     * A hit landing as the world lands one: in a tick, once the goblin has had its turn (an attacker's own turn, or
     * the goblin's queue taking a delayed hit).
     */
    const inTurn = (then: () => unknown) =>
        playTick(
            () => goblin.tick(),
            async () => {
                await then();
            },
        );

    beforeEach(() => {
        goblin = createCombatActor('npc');
        player = createCombatActor('player');
        goblin.actor.skills.setLevel('hitpoints', 5);
        combatStateOf(goblin.actor).maxHitpoints = 5;
    });

    describe('when it lands', () => {
        beforeEach(async () => {
            await land(goblin.actor, hit());
        });

        it('should take the hitpoints', () => {
            expect(hitpointsOf(goblin.actor)).toBe(3);
        });

        it('should show a red splat with the health bar', () => {
            expect(goblin.actor.updateFlags.damage).toEqual({
                damageDealt: 2,
                damageType: DamageType.DAMAGE,
                remainingHitpoints: 3,
                maxHitpoints: 5,
            });
        });

        it('should credit the source and put both in combat', () => {
            const state = combatStateOf(goblin.actor);
            expect(state.damageLog.get(player.actor)).toBe(2);
            expect(state.attackers.has(player.actor)).toBe(true);
            expect(state.lastCombatTick).toBe(goblin.tickQueue.currentTick);
            expect(combatStateOf(player.actor).lastCombatTick).toBe(player.tickQueue.currentTick);
        });

        it('should tell content through combat_hit', () => {
            expect(goblin.actor.actionPipeline.call).toHaveBeenCalledWith(
                'combat_hit',
                expect.objectContaining({ source: player.actor, target: goblin.actor, hit: expect.objectContaining({ damage: 2 }) }),
            );
        });
    });

    describe('the block shown at the swing', () => {
        it('should play the goblin’s block with the delay given', () => {
            showBlock(goblin.actor, 20);

            expect(goblin.actor.playAnimation).toHaveBeenCalledWith({ id: 312, delay: 20 });
        });

        it('should not replace an animation the goblin already has this tick', () => {
            goblin.actor.updateFlags.animation = { id: 310 };

            showBlock(goblin.actor);

            expect(goblin.actor.playAnimation).not.toHaveBeenCalled();
        });
    });

    describe('that would take more than is left', () => {
        it('should show and credit only what was left', async () => {
            await land(goblin.actor, hit({ damage: 9 }));

            expect(goblin.actor.updateFlags.damage?.damageDealt).toBe(5);
            expect(combatStateOf(goblin.actor).damageLog.get(player.actor)).toBe(5);
        });
    });

    describe('a miss', () => {
        it('should show a blue zero and take nothing', async () => {
            await land(goblin.actor, hit({ damage: 0, kind: 'miss' }));

            expect(hitpointsOf(goblin.actor)).toBe(5);
            expect(goblin.actor.updateFlags.damage?.damageType).toBe(DamageType.NO_DAMAGE);
        });
    });

    describe('two hits in one tick', () => {
        beforeEach(async () => {
            await inTurn(async () => {
                await land(goblin.actor, hit({ damage: 1 }));
                await land(goblin.actor, hit({ damage: 1 }));
            });
        });

        it('should take both at once', () => {
            expect(hitpointsOf(goblin.actor)).toBe(3);
        });

        it('should show both splats at once', () => {
            expect(goblin.actor.updateFlags.damage?.remainingHitpoints).toBe(4);
            expect(goblin.actor.updateFlags.secondaryDamage?.remainingHitpoints).toBe(3);
        });

        it('should show a third a tick later', async () => {
            await inTurn(() => land(goblin.actor, hit({ damage: 1 })));

            goblin.actor.updateFlags.reset();
            await goblin.advance(1);

            expect(goblin.actor.updateFlags.damage?.remainingHitpoints).toBe(2);
        });
    });

    describe('queued with no delay', () => {
        it('should land on the goblin’s next turn, not before', async () => {
            queueHit(goblin.actor, hit());

            await flushPromises();
            expect(hitpointsOf(goblin.actor)).toBe(5);

            await goblin.advance(1);
            expect(hitpointsOf(goblin.actor)).toBe(3);
        });
    });

    describe('queued with a delay of one', () => {
        it('should land on the next tick, even while the goblin is delayed', async () => {
            goblin.delayManager.applyDelay(5);
            await inTurn(() => queueHit(goblin.actor, hit({ delay: 1 })));

            await flushPromises();
            expect(hitpointsOf(goblin.actor)).toBe(5);

            await goblin.advance(1);
            expect(hitpointsOf(goblin.actor)).toBe(3);
        });
    });

    describe('that takes the last hitpoint', () => {
        beforeEach(async () => {
            await inTurn(() => land(goblin.actor, hit({ damage: 5 })));
        });

        it('should start the death: dying, held, and the death animation the tick after', async () => {
            expect(hitpointsOf(goblin.actor)).toBe(0);
            expect(combatStateOf(goblin.actor).dying).toBe(true);
            expect(goblin.delayManager.isDelayed()).toBe(true);
            expect(goblin.actor.interaction.cancel).toHaveBeenCalled();
            expect(goblin.actor.playAnimation).not.toHaveBeenCalledWith(313);
            // Killed between two turns, from where a wait counts from the coming one
            await goblin.advance(2);
            expect(goblin.actor.playAnimation).toHaveBeenLastCalledWith(313);
        });

        it('should ignore a further hit', async () => {
            await land(goblin.actor, hit({ damage: 1 }));

            expect(combatStateOf(goblin.actor).damageLog.get(player.actor)).toBe(5);
        });

        it('should tell content and remove the goblin once it has fallen and the death ticks have passed', async () => {
            await goblin.advance(3);
            expect(goblin.actor.actionPipeline.call).not.toHaveBeenCalledWith('npc_death', expect.anything());

            await goblin.advance(1);

            expect(goblin.actor.actionPipeline.call).toHaveBeenCalledWith(
                'npc_death',
                expect.objectContaining({ npc: goblin.actor, killer: player.actor }),
            );
            expect(goblin.actor.kill).toHaveBeenCalledWith(true);
        });
    });

    describe('that is not the only one of its tick', () => {
        // The goblin has five hitpoints
        it.each([
            ['falls in that tick when a nought lands behind the killing one', [5, 0], 0],
            ['falls in that tick when a blow that hurts lands behind it', [5, 3], 0],
            ['falls the tick after when the last of them kills', [0, 5], 1],
            ['falls the tick after when it takes both', [3, 2], 1],
            ['falls the tick after with one alone', [5], 1],
        ])('%s', async (_, damages, falls) => {
            for (const damage of damages) {
                queueHit(goblin.actor, hit({ damage, kind: damage > 0 ? 'hit' : 'miss' }));
            }
            const fallen = () => jest.mocked(goblin.actor.playAnimation).mock.calls.flat().includes(313);
            let ticks = -1;
            for (let tick = 0; tick < 4 && ticks < 0; tick++) {
                await goblin.advance(1);
                ticks = fallen() ? tick : -1;
            }
            expect(ticks).toBe(falls);
        });
    });

    it.each([-1, 0, 1])('should kill it though it heals a hitpoint about then (%i ticks off)', async off => {
        restartHitpointsRegeneration(goblin.actor);
        await goblin.advance(HITPOINTS_REGENERATION_TICKS - 1 + off);
        queueHit(goblin.actor, hit({ damage: 5 }));
        await goblin.advance(2);
        expect([hitpointsOf(goblin.actor), combatStateOf(goblin.actor).dying]).toEqual([0, true]);
    });

    describe('whose kill it is', () => {
        const killerTold = (): unknown =>
            (goblin.actor.actionPipeline.call as jest.Mock).mock.calls.find(([pipe]) => pipe === 'npc_death')?.[1].killer;
        let other: ReturnType<typeof createCombatActor>;

        beforeEach(async () => {
            other = createCombatActor('player');
            await land(goblin.actor, hit({ damage: 4 }));
        });

        it('should be of who did the most', async () => {
            await land(goblin.actor, hit({ source: other.actor, damage: 1 }));
            await goblin.advance(4);
            expect(killerTold()).toBe(player.actor);
        });

        it('should be counted anew once it has healed in full, however it did', async () => {
            goblin.actor.skills.setLevel('hitpoints', 5);
            await land(goblin.actor, hit({ source: other.actor, damage: 1 }));
            expect([...combatStateOf(goblin.actor).damageLog]).toEqual([[other.actor, 1]]);
        });

        it("should be no one's when they log out while it falls", async () => {
            await land(goblin.actor, hit({ damage: 1 }));
            player.leave();
            await goblin.advance(4);
            expect(killerTold()).toBeNull();
        });
    });
});
