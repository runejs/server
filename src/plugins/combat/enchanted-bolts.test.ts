let rolled = 0;
jest.mock('@engine/util/rng', () => ({ random: () => rolled }));
jest.mock('@engine/config/config-handler', () => ({ findNpc: (key: string) => ({ name: key }) }));
jest.mock('./core/npc-details', () => ({ npcDetailsOf: (npc: { undead?: boolean }) => ({ combat: { undead: npc.undead === true } }) }));
const mockBlows: unknown[][] = [];
jest.mock('./core/hits', () => ({ queueHit: (...args: unknown[]) => mockBlows.push(args) }));
jest.mock('./core/combat-state', () => ({
    combatStateOf: (actor: { state: object }) => actor.state,
    hitpointsOf: (actor: { hitpoints: number }) => actor.hitpoints,
    maxHitpointsOf: () => 99,
    setHitpoints: (actor: { hitpoints: number }, to: number) => {
        actor.hitpoints = to;
    },
}));
jest.mock('./core/effects', () => ({
    drainCurrentStat: (actor: { skills: Record<string, { level: number }> }, skill: string, by: number) => {
        actor.skills[skill].level -= by;
    },
    setStat: (actor: { skills: Record<string, { level: number }> }, skill: string, to: number) => {
        actor.skills[skill].level = to;
    },
}));
jest.mock('./core/dragonfire', () => ({
    ANTI_DRAGON_SHIELD: 1540,
    antifireActive: (player: { antifire?: boolean }) => player.antifire === true,
}));
jest.mock('./core/reach', () => ({ distanceToFootprint: () => 5 }));
jest.mock('./core/projectiles', () => ({ BOLT: {}, playerShotTicks: () => 2 }));
jest.mock('./prayer/prayers', () => ({ protectsFrom: (player: { prays?: string }, style: string) => player.prays === style }));
const mockRules = new Map<string, ShotEffectRule>();
jest.mock('./core/shot-effects', () => ({ setShotEffect: (key: string, rule: ShotEffectRule) => mockRules.set(key, rule) }));

import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import type { ShotEffect, ShotEffectRule } from './core/shot-effects';
import './enchanted-bolts.plugin';

type Someone = Player & { hitpoints: number; freeze: jest.Mock; state: { nextAttackTick: number } };
const skills = (over: Record<string, number> = {}) => ({
    ...Object.fromEntries(
        Object.entries({ ranged: 99, agility: 1, magic: 50, prayer: 40, ...over }).map(([key, level]) => [key, { level, exp: 0 }]),
    ),
    getLevelForExp: () => 45,
});
const person = (
    over: { wears?: (string | number)[]; prays?: string; antifire?: boolean; hitpoints?: number; levels?: Record<string, number> } = {},
) =>
    ({
        type: 'player',
        hitpoints: over.hitpoints ?? 99,
        skills: skills(over.levels),
        isItemEquipped: (item: string | number) => over.wears?.includes(item) ?? false,
        prays: over.prays,
        antifire: over.antifire,
        freeze: jest.fn(),
        state: { nextAttackTick: 0 },
        tickQueue: { currentTick: 100 },
    }) as unknown as Someone;
const monster = (key = 'Goblin', undead = false, hitpoints = 100) => ({ type: 'npc', key, undead, hitpoints }) as unknown as Actor;

/** The effect as the bolt leaves, the roll of the dice being the least there is, or this. */
const effect = (bolt: string, target: Actor, archer = person(), dice = 0): ShotEffect | undefined => {
    rolled = dice;
    return mockRules.get(`rs:${bolt}`)!(archer, target);
};
const PLAIN = { attackRoll: 1, maxHit: 20, attackType: 'ranged' as const };
const hits = (made: ShotEffect | undefined): number[] | undefined => {
    const roll = made?.roll?.(PLAIN);
    return roll && [roll.minHit ?? 0, roll.maxHit];
};

describe('the enchanted bolts', () => {
    it.each([
        ['opal_bolts_e', 0.05, 0.05],
        ['jade_bolt', 0, 0.06],
        ['pearl_bolts_e', 0.06, 0.06],
        ['topaz_bolts_e', 0, 0.04],
        ['sapphire_bolts_e', 0, 0.05],
        ['emerald_bolts_e', 0.55, 0.54],
        ['ruby_bolts_e', 0.06, 0.11],
        ['diamond_bolts_e', 0.1, 0.05],
        ['dragon_bolts_e', 0.06, 0.06],
        ['onyx_bolts_e', 0.11, 0.1],
    ])('%s works so often on a monster and on a player', (bolt, onMonster, onPlayer) => {
        for (const [target, chance] of [
            [monster(), onMonster],
            [person(), onPlayer],
        ] as const) {
            expect(effect(bolt, target, person(), chance)).toBeUndefined();
            if (chance > 0) {
                expect(effect(bolt, target, person(), chance - 0.001)?.graphic).toBeGreaterThan(748);
            }
        }
    });

    it('opal: a tenth of Ranged harder, whatever the defence, and heard two tiles about the target', () => {
        expect(effect('opal_bolts_e', monster())?.heardAround).toBe(2);
        expect(effect('ruby_bolts_e', monster())?.heardAround).toBeUndefined();
        expect([hits(effect('opal_bolts_e', monster())), effect('opal_bolts_e', monster())?.strikesHome]).toEqual([[9, 29], true]);
    });

    it('pearl: harder on the fiery, not at all on one with a water staff', () => {
        expect(hits(effect('pearl_bolts_e', monster()))).toEqual([4, 24]);
        for (const fiery of [
            monster('Green dragon'),
            monster('Fire giant'),
            monster('King Black Dragon'),
            person({ wears: ['rs:fire_cape'] }),
        ]) {
            expect(hits(effect('pearl_bolts_e', fiery))).toEqual([6, 26]);
        }
        expect(effect('pearl_bolts_e', person({ wears: ['rs:staff_of_water'] }))).toBeUndefined();
    });

    it('dragonstone: a fifth of Ranged harder, but not on the fiery nor on who is safe from dragonfire, and it may miss', () => {
        expect([hits(effect('dragon_bolts_e', monster())), effect('dragon_bolts_e', monster())?.strikesHome]).toEqual([
            [19, 39],
            undefined,
        ]);
        for (const safe of [monster('Steel dragon'), person({ wears: [1540] }), person({ antifire: true }), person({ prays: 'magic' })]) {
            expect(effect('dragon_bolts_e', safe)).toBeUndefined();
        }
    });

    it('diamond and onyx: up to 15 and 20 in the hundred harder; onyx heals a quarter, and does nothing to the undead', () => {
        expect([hits(effect('diamond_bolts_e', monster())), hits(effect('onyx_bolts_e', monster()))]).toEqual([
            [0, 23],
            [0, 24],
        ]);
        expect(effect('onyx_bolts_e', monster('Zombie', true))).toBeUndefined();
        const archer = person({ hitpoints: 50 });
        effect('onyx_bolts_e', monster(), archer)?.landed?.(21);
        expect(archer.hitpoints).toBe(55);
    });

    it('ruby: a fifth of what they have left for a tenth of what one has, if one can spare it', () => {
        mockBlows.length = 0;
        const archer = person({ hitpoints: 78 });
        expect(hits(effect('ruby_bolts_e', monster('Goblin', false, 104), archer))).toEqual([20, 20]);
        expect(mockBlows).toEqual([[archer, { source: null, damage: 7, kind: 'hit', delay: 2 }]]);
        expect(effect('ruby_bolts_e', monster(), person({ hitpoints: 9 }))).toBeUndefined();
    });

    it('emerald: poisons', () => {
        expect(effect('emerald_bolts_e', monster())?.poison).toBe(25);
    });

    it('topaz and sapphire: a level of Magic; a twentieth of Ranged in prayer points, half of them for the archer up to what they may have', () => {
        const target = person();
        effect('topaz_bolts_e', target)?.landed?.(0);
        expect(target.skills.magic.level).toBe(49);
        const archer = person({ levels: { ranged: 99, prayer: 44 } });
        effect('sapphire_bolts_e', target, archer)?.landed?.(5);
        expect([target.skills.prayer.level, archer.skills.prayer.level]).toEqual([36, 45]);
    });

    it('jade: down for eight ticks, but for the agile and those who protect themselves from magic', () => {
        const target = person();
        effect('jade_bolt', target)?.landed?.(3);
        expect([target.freeze.mock.calls, target.state.nextAttackTick]).toEqual([[[8]], 108]);
        expect(effect('jade_bolt', person({ levels: { agility: 99 } }))).toBeUndefined();
        expect(effect('jade_bolt', person({ prays: 'magic' }))).toBeUndefined();
    });
});
