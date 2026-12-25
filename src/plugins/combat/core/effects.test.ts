import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './_testing';
import { applySpellEffects, baseLevelOf, drainStat, isDrained, isImmuneToFreeze, spellEffectAllowed } from './effects';
import { type CombatSpell, spellByKey } from './spells';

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
        applySpellEffects(createCombatActor('player').actor, player, CURSE);
        expect(player.skills.get('defence').level).toBe(37);
        expect(actor.sendMessage).toHaveBeenCalledWith('You feel weakened.');
        expect((player.outgoingPackets.updateSkill as jest.Mock).mock.calls.length).toBe(1);
    });

    it('refuse a second curse on a lowered stat, in the words the game used', () => {
        const caster = createCombatActor('player');
        const { actor: target } = createCombatActor('npc');
        target.skills.setLevel('attack', 20);
        expect(spellEffectAllowed(caster.actor as unknown as Player, target, CONFUSE)).toBe(true);
        applySpellEffects(caster.actor, target, CONFUSE);
        expect(spellEffectAllowed(caster.actor as unknown as Player, target, CONFUSE)).toBe(false);
        expect(caster.actor.sendMessage).toHaveBeenCalledWith("Your foe's attack has already been lowered.");

        target.skills.setLevel('defence', 0);
        expect(spellEffectAllowed(caster.actor as unknown as Player, target, CURSE)).toBe(false);
        expect(caster.actor.sendMessage).toHaveBeenCalledWith("Your foe's defence has already been weakened.");
    });
});

describe('what the god spells lower on a hit', () => {
    const struck = (key: string, by: 'player' | 'npc', skill: 'prayer' | 'defence' | 'magic', level: number) => {
        const { actor } = createCombatActor('player');
        const player = actor as unknown as Player;
        player.skills.setExp(skill, player.skills.getExpForLevel(80));
        player.skills.setLevel(skill, level);
        applySpellEffects(createCombatActor(by).actor, player, spellByKey(key)!);
        return { level: player.skills.get(skill).level, told: jest.mocked(actor.sendMessage).mock.calls.map(([line]) => line) };
    };

    it.each([
        [
            'Flames of Zamorak lower Magic once, and say so',
            'flames_of_zamorak',
            'player',
            'magic',
            80,
            75,
            ['You feel your magical powers weaken.'],
        ],
        ['a monster’s Flames as a player’s', 'flames_of_zamorak', 'npc', 'magic', 80, 75, ['You feel your magical powers weaken.']],
        ['not again until it has come back', 'flames_of_zamorak', 'player', 'magic', 79, 79, []],
        ['nor when it is boosted', 'flames_of_zamorak', 'player', 'magic', 84, 84, []],
        ['Claws of Guthix lower Defence once, and say so', 'claws_of_guthix', 'player', 'defence', 80, 75, ['You feel weakened.']],
        ['a monster’s Claws do not', 'claws_of_guthix', 'npc', 'defence', 80, 80, []],
        ['nor a player’s when it is boosted', 'claws_of_guthix', 'player', 'defence', 95, 95, []],
        ['Saradomin Strike takes a prayer point of a full prayer', 'saradomin_strike', 'player', 'prayer', 80, 79, []],
        ['and of one half spent', 'saradomin_strike', 'player', 'prayer', 40, 39, []],
        ['a monster’s takes none', 'saradomin_strike', 'npc', 'prayer', 80, 80, []],
    ] as const)('%s', (_name, spell, by, skill, before, after, told) => {
        expect(struck(`rs:${spell}`, by, skill, before)).toEqual({ level: after, told });
    });
});

describe('bindings', () => {
    it('hold an NPC a tick longer than the spell says, and refuse while held or just released', async () => {
        const caster = createCombatActor('player');
        const target = createCombatActor('npc');
        const npc = freezable(target.actor);
        expect(spellEffectAllowed(caster.actor as unknown as Player, npc, BIND)).toBe(true);
        applySpellEffects(createCombatActor('player').actor, npc, BIND);
        expect(npc.freeze).toHaveBeenCalledWith(9);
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
        applySpellEffects(createCombatActor('player').actor, player, BIND);
        expect(player.freeze).toHaveBeenCalledWith(8);
    });
});
