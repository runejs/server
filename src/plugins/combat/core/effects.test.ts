import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './_testing';
import { applySpellEffects, baseLevelOf, drainStat, isDrained, isImmuneToFreeze, spellEffectAllowed } from './effects';
import type { CombatSpell } from './spells';

jest.mock('./npc-details', () => ({ npcDetailsOf: () => ({ skills: { attack: 20, hitpoints: 30 } }) }));

/**
 * The freeze lives on the engine's actor; the combat mock gets the same three members over a plain field.
 */
const freezable = (actor: Actor) => {
    const state = { until: Number.NEGATIVE_INFINITY };
    Object.defineProperty(actor, 'frozenUntilTick', { get: () => state.until });
    return Object.assign(actor, {
        freeze: jest.fn((ticks: number) => {
            state.until = actor.tickQueue.currentTick + ticks;
        }),
        isFrozen: () => actor.tickQueue.currentTick < state.until,
        walkingQueue: { clear: jest.fn() },
    });
};

const CONFUSE = { key: 'rs:confuse', drain: { skill: 'attack', constant: 1, percent: 5 } } as unknown as CombatSpell;
const CURSE = { key: 'rs:curse', drain: { skill: 'defence', constant: 1, percent: 5 } } as unknown as CombatSpell;
const BIND = { key: 'rs:bind', freeze: 8 } as unknown as CombatSpell;

describe('stat drains', () => {
    it('take a constant plus a share of the base level, once, and never below zero', () => {
        const { actor } = createCombatActor('npc');
        expect(baseLevelOf(actor, 'attack')).toBe(20);
        actor.skills.setLevel('attack', 20);
        drainStat(actor, 'attack', 1, 5);
        expect(actor.skills.get('attack').level).toBe(18);
        expect(isDrained(actor, 'attack')).toBe(true);

        actor.skills.setLevel('attack', 1);
        drainStat(actor, 'attack', 1, 10);
        expect(actor.skills.get('attack').level).toBe(0);
    });

    it('read a player against the level their experience gives', () => {
        const { actor } = createCombatActor('player');
        const player = actor as unknown as Player;
        player.skills.setExp('defence', player.skills.getExpForLevel(40));
        player.skills.setLevel('defence', 40);
        expect(baseLevelOf(player, 'defence')).toBe(40);
        applySpellEffects(player, CURSE);
        expect(player.skills.get('defence').level).toBe(37);
        expect(actor.sendMessage).toHaveBeenCalledWith('You feel weakened.');
        expect((player.outgoingPackets.updateSkill as jest.Mock).mock.calls.length).toBe(1);
    });

    it('refuse a second curse on a lowered stat, in the words the game used', () => {
        const caster = createCombatActor('player');
        const { actor: target } = createCombatActor('npc');
        target.skills.setLevel('attack', 20);
        expect(spellEffectAllowed(caster.actor as unknown as Player, target, CONFUSE)).toBe(true);
        applySpellEffects(target, CONFUSE);
        expect(spellEffectAllowed(caster.actor as unknown as Player, target, CONFUSE)).toBe(false);
        expect(caster.actor.sendMessage).toHaveBeenCalledWith("Your foe's attack has already been lowered.");

        target.skills.setLevel('defence', 0);
        expect(spellEffectAllowed(caster.actor as unknown as Player, target, CURSE)).toBe(false);
        expect(caster.actor.sendMessage).toHaveBeenCalledWith("Your foe's defence has already been weakened.");
    });
});

describe('bindings', () => {
    it('hold an NPC a tick longer than the spell says, and refuse while held or just released', async () => {
        const caster = createCombatActor('player');
        const target = createCombatActor('npc');
        const npc = freezable(target.actor);
        expect(spellEffectAllowed(caster.actor as unknown as Player, npc, BIND)).toBe(true);
        applySpellEffects(npc, BIND);
        expect(npc.freeze).toHaveBeenCalledWith(9);
        expect(npc.walkingQueue.clear).toHaveBeenCalled();
        expect(npc.isFrozen()).toBe(true);
        expect(spellEffectAllowed(caster.actor as unknown as Player, npc, BIND)).toBe(false);
        expect(caster.actor.sendMessage).toHaveBeenLastCalledWith('Your target is already held by a magical force.');

        await target.advance(9);
        expect(npc.isFrozen()).toBe(false);
        expect(isImmuneToFreeze(npc)).toBe(true);
        expect(spellEffectAllowed(caster.actor as unknown as Player, npc, BIND)).toBe(false);
        expect(caster.actor.sendMessage).toHaveBeenLastCalledWith('Your target is currently immune to that spell.');

        await target.advance(5);
        expect(isImmuneToFreeze(npc)).toBe(false);
        expect(spellEffectAllowed(caster.actor as unknown as Player, npc, BIND)).toBe(true);
    });

    it('hold a player for exactly the ticks the spell says', () => {
        const target = createCombatActor('player');
        const player = freezable(target.actor);
        applySpellEffects(player, BIND);
        expect(player.freeze).toHaveBeenCalledWith(8);
    });
});
