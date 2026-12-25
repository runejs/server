import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { createCombatActor } from './_testing';
import { combatStateOf } from './combat-state';
import { pvpExperienceMultiplier } from './pvp';
import { type FightTerms, canAttackPlayer, deservesSkull, setFightGround } from './pvp-terms';

jest.mock('./skull', () => ({ skull: jest.fn() }));

const LUMBRIDGE = new Position(3222, 3218, 0);
// Level two of the Wilderness, north of Edgeville
const WILDERNESS = new Position(3090, 3530, 0);
// A multi-way zone of the Wilderness: the agility course
const MULTIWAY = new Position(2986, 3914, 0);

const levelled = (player: Player, level: number, hitpoints = 10): void => {
    player.skills.setExp('hitpoints', player.skills.getExpForLevel(hitpoints));
    player.skills.setLevel('hitpoints', hitpoints);
    for (const skill of ['attack', 'strength', 'defence'] as const) {
        player.skills.setExp(skill, player.skills.getExpForLevel(level));
        player.skills.setLevel(skill, level);
    }
};

const pair = (at: Position) => {
    const first = createCombatActor('player');
    const second = createCombatActor('player');
    first.actor.position = at.copy();
    second.actor.position = at.copy();
    return { player: first.actor as unknown as Player, other: second.actor as unknown as Player, first: first.actor, second: second.actor };
};

describe('a place with its own terms for a fight', () => {
    const terms = (answer: FightTerms | undefined): void =>
        setFightGround('test', (_player, _other, means) => (means === 'melee' ? answer : undefined));

    afterEach(() => terms(undefined));

    it('allows one far from the Wilderness, between any levels, and gives no skull', () => {
        const { player, other, first } = pair(LUMBRIDGE);
        levelled(other, 40);
        terms({ allowed: true });
        expect(canAttackPlayer(player, other)).toBe(true);
        expect(deservesSkull(player, other)).toBe(false);
        expect(first.sendMessage).not.toHaveBeenCalled();
    });

    it('refuses one with its line, without it to a blow struck back unasked, and asks of the means', () => {
        const { player, other, first } = pair(WILDERNESS);
        terms({ refusal: 'Not here.' });
        expect(canAttackPlayer(player, other, 'melee', true)).toBe(false);
        expect(first.sendMessage).not.toHaveBeenCalled();
        expect(canAttackPlayer(player, other)).toBe(false);
        expect(first.sendMessage).toHaveBeenCalledWith('Not here.');
        expect(canAttackPlayer(player, other, 'magic')).toBe(true);
    });
});

describe('canAttackPlayer', () => {
    it('refuses outside the Wilderness', () => {
        const { player, other, first } = pair(LUMBRIDGE);
        expect(canAttackPlayer(player, other)).toBe(false);
        expect(first.sendMessage).toHaveBeenCalledWith("You can't attack players who aren't in the Wilderness.");
    });

    it('refuses a combat level further apart than the level allows', () => {
        const { player, other, first } = pair(WILDERNESS);
        levelled(other, 40);
        expect(canAttackPlayer(player, other)).toBe(false);
        expect(first.sendMessage).toHaveBeenCalledWith('Your level difference is too great!');
        expect(first.sendMessage).toHaveBeenCalledWith('You need to move deeper into the Wilderness.');
    });

    it('allows equals in the Wilderness', () => {
        const { player, other, first } = pair(WILDERNESS);
        expect(canAttackPlayer(player, other)).toBe(true);
        expect(first.sendMessage).not.toHaveBeenCalled();
    });

    it('keeps the single-way rule for both sides', () => {
        const { player, other, first } = pair(WILDERNESS);
        const third = createCombatActor('player').actor;
        combatStateOf(player).attackers.set(third, player.tickQueue.currentTick);
        expect(canAttackPlayer(player, other)).toBe(false);
        expect(first.sendMessage).toHaveBeenCalledWith("I'm already under attack.");

        combatStateOf(player).attackers.clear();
        combatStateOf(other).attackers.set(third, other.tickQueue.currentTick);
        expect(canAttackPlayer(player, other)).toBe(false);
        expect(first.sendMessage).toHaveBeenCalledWith('Someone else is already fighting your opponent.');
    });

    it('drops the single-way rule in a multi-way area', () => {
        const { player, other } = pair(MULTIWAY);
        const third = createCombatActor('player').actor;
        combatStateOf(player).attackers.set(third, player.tickQueue.currentTick);
        combatStateOf(other).attackers.set(third, other.tickQueue.currentTick);
        expect(canAttackPlayer(player, other)).toBe(true);
    });
});

describe('deservesSkull', () => {
    it('is the unprovoked attack', () => {
        const { player, other } = pair(WILDERNESS);
        expect(deservesSkull(player, other)).toBe(true);
        combatStateOf(player).attackers.set(other, 0);
        expect(deservesSkull(player, other)).toBe(false);
    });
});

describe('pvpExperienceMultiplier', () => {
    it('grows a fortieth per twenty levels of the opponent, to an eighth', () => {
        const { other } = pair(WILDERNESS);
        expect(pvpExperienceMultiplier(other)).toBe(1);
        levelled(other, 60);
        expect(other.skills.getCombatLevel()).toBe(56);
        expect(pvpExperienceMultiplier(other)).toBeCloseTo(1.05);
        levelled(other, 99);
        expect(other.skills.getCombatLevel()).toBe(91);
        expect(pvpExperienceMultiplier(other)).toBeCloseTo(1.1);
        levelled(other, 99, 99);
        expect(pvpExperienceMultiplier(other)).toBe(1.125);
    });

    it('is nothing extra against an NPC', () => {
        expect(pvpExperienceMultiplier(createCombatActor('npc').actor)).toBe(1);
    });
});
