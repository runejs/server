import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import {
    type NpcDetails,
    type NpcPresetConfiguration,
    type NpcServerConfig,
    resolveNpcExtends,
    translateNpcServerConfig,
} from '@engine/config/npc-config';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { createCombatActor } from './_testing';
import type { MeleeRoll } from './rolls';
import { npcStrategy } from './strategies/npc';

/** What the dice say: the chances' rolls in turn, and whether what is swung lands, for its most. */
const mockDice: { rolls: number[]; lands: boolean } = { rolls: [], lands: true };
const mockDetails = new Map<string, NpcDetails>();
const mockFlown = jest.fn();
const mockHits = jest.fn();
jest.mock('@engine/util/rng', () => ({
    ...jest.requireActual('@engine/util/rng'),
    random: () => mockDice.rolls.shift() ?? 0.99,
}));
jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findNpc: (key: string) => mockDetails.get(key) ?? null,
}));
// Ahrim's spells are heard by everybody near
jest.mock('@engine/world', () => ({ ...jest.requireActual('@engine/world'), activeWorld: { playLocationSound: jest.fn() } }));
// Open ground
jest.mock('@engine/world/map/line-of-sight', () => ({
    ...jest.requireActual('@engine/world/map/line-of-sight'),
    hasLineOfSight: () => true,
}));
jest.mock('./projectiles', () => ({ ...jest.requireActual('./projectiles'), fireProjectile: (...shot: unknown[]) => mockFlown(shot[2]) }));
jest.mock('./hits', () => ({ ...jest.requireActual('./hits'), queueHit: (_: unknown, hit: unknown) => mockHits(hit) }));
jest.mock('./rolls', () => {
    const swing = async (source: unknown, _: unknown, { maxHit }: MeleeRoll, combatType: string, delay = 0) => ({
        source,
        damage: mockDice.lands ? maxHit : 0,
        accurate: mockDice.lands,
        combatType,
        delay,
    });
    return {
        ...jest.requireActual('./rolls'),
        resolveSwing: swing,
        resolveMelee: (source: unknown, target: unknown, roll: MeleeRoll) => swing(source, target, roll, 'melee'),
    };
});

const NPCS = join(__dirname, '../../../../data/config/npcs');
const files = [NPCS, join(NPCS, 'imported')].flatMap(folder =>
    readdirSync(folder)
        .filter(name => name.endsWith('.json'))
        .map(name => JSON.parse(readFileSync(join(folder, name), 'utf8')) as Record<string, NpcServerConfig>),
);
const presets: NpcPresetConfiguration = Object.assign(
    {},
    ...files.map(file => (file as { presets?: NpcPresetConfiguration }).presets ?? {}),
);
const all: Record<string, NpcServerConfig> = Object.assign({}, ...files);

const HOME = new Position(3200, 3200, 0);
const SPLASH = 85;

/** The monster and a player some tiles east of it, their stats at 40 but for those given. */
const fight = (key: string, { away = 1, stats = {} }: { away?: number; stats?: Partial<Record<SkillName, number>> } = {}) => {
    mockDetails.set(key, translateNpcServerConfig(key, resolveNpcExtends(all[key], presets)));
    const instance = { instanceId: 'global' };
    const npc = createCombatActor('npc', key).actor;
    const shown = { npc: jest.fn(), player: jest.fn() };
    Object.assign(npc, {
        position: HOME.copy(),
        instance,
        initialPosition: HOME,
        playGraphics: shown.npc,
        isFrozen: () => false,
        pathfinding: { canMoveTo: () => true },
    });
    const player = createCombatActor('player').actor;
    const freeze = jest.fn();
    Object.assign(player, {
        position: new Position(HOME.x + away, HOME.y, 0),
        instance,
        playGraphics: shown.player,
        isFrozen: () => false,
        freeze,
    });
    for (const skill of ['attack', 'strength', 'defence', 'magic'] as const) {
        player.skills.setExp(skill, player.skills.getExpForLevel(40));
        player.skills.setLevel(skill, stats[skill] ?? 40);
    }
    const strategy = npcStrategy(npc as unknown as Npc);
    return {
        npc,
        player: player as unknown as Player,
        shown,
        freeze,
        strategy,
        turn: async (...rolls: number[]) => {
            mockDice.rolls = rolls;
            await strategy.perform(npc, player);
        },
        cast: () => npc.playAnimation.mock.calls.map(([animation]) => animation),
        told: () => player.sendMessage.mock.calls.map(([line]) => line),
        on: () => shown.player.mock.calls.map(([{ id }]) => id),
    };
};

beforeEach(() => {
    mockDice.lands = true;
    jest.clearAllMocks();
});

describe('a curse, at one whose stat is lowered already', () => {
    const lowered = { attack: 30, strength: 30, defence: 30 };

    it('is held back by a dark wizard, who strikes instead', async () => {
        const { turn, cast } = fight('rs:dark_wizard:4658', { stats: lowered });
        await turn(0.99);
        expect(cast()).toEqual([711]);
    });

    it('is cast by Ahrim, and splashes', async () => {
        const { turn, cast, on, player, told } = fight('rs:ahrim_the_blighted', { stats: lowered });
        await turn(0.99);
        expect([cast(), on()]).toEqual([[1164], [SPLASH]]);
        expect([player.skills.get('strength').level, told()]).toEqual([30, []]);
    });

    it("is breathed again by a catablepon, and takes a share of what is left: 37 to 35, as recorded, beside its bite's own hit", async () => {
        const { turn, cast, told, player } = fight('rs:catablepon:4398', { stats: { strength: 37 } });
        await turn(0.49);
        expect(cast()).toEqual([4271, 4272]);
        expect([player.skills.get('strength').level, told()]).toEqual([35, ['You feel weakened.']]);
        expect(mockHits).toHaveBeenCalledTimes(2);
    });
});

it('is one turn in four of Ahrim’s, whichever of the three', async () => {
    const casts: Record<number, number> = {};
    for (let roll = 0; roll < 12; roll++) {
        const { turn, cast } = fight('rs:ahrim_the_blighted');
        await turn((roll + 0.5) / 12);
        casts[cast()[0]] = (casts[cast()[0]] ?? 0) + 1;
    }
    expect(casts).toEqual({ 1167: 9, 1163: 1, 1164: 1, 1165: 1 });
});

it('tells the confused so', async () => {
    const { turn, told, player } = fight('rs:dark_wizard:4658');
    await turn(0.99);
    expect([player.skills.get('attack').level, told()]).toEqual([37, ['You feel confused.']]);
});

it('does not breathe from afar, as no recorded catablepon did', () => {
    const { npc, player, strategy } = fight('rs:catablepon', { away: 5 });
    expect(strategy.reach(npc, player)).toBe(false);
});

describe('a Monk of Zamorak', () => {
    it.each([
        ['rs:monk_of_zamorak', 8],
        ['rs:monk_of_zamorak:189', 4],
        ['rs:monk_of_zamorak:190', 13],
        ['rs:monk_of_zamorak:1046', 8],
    ])('(%s) zaps one turn in four, for up to %d, there and then', async (key, most) => {
        const { turn, cast, shown, on } = fight(key);
        await turn(0.24);
        expect(cast()).toEqual([707]);
        expect(shown.npc).toHaveBeenCalledWith({ id: 82, delay: 0, height: 100 });
        expect(mockHits.mock.calls[0][0]).toMatchObject({ damage: most, delay: 0, splat: true });
        await turn(0.26);
        expect(cast()[1]).toBe(422);
        expect([on(), mockFlown.mock.calls]).toEqual([[], []]);
    });

    it('shows nothing on whom his zap misses', async () => {
        mockDice.lands = false;
        const { turn, on, player } = fight('rs:monk_of_zamorak');
        await turn(0.1);
        expect(mockHits.mock.calls[0][0]).toMatchObject({ damage: 0, splat: false });
        expect([on(), jest.mocked(player.playAnimation).mock.calls]).toEqual([[], []]);
    });
});

describe('the druids', () => {
    it('cast from afar, and come up: three times in four for a chaos druid', async () => {
        const { npc, player, strategy, turn, cast, freeze, told } = fight('rs:chaos_druid', { away: 6 });
        expect(strategy.reach(npc, player)).toBe(true);
        await turn(0.8);
        expect(strategy.reach(npc, player)).toBe(true);
        await turn(0.7);
        expect(strategy.reach(npc, player)).toBe(false);
        expect(cast()).toEqual([710, 710]);
        // Held each time, and lowered once
        expect(freeze.mock.calls).toEqual([[3], [3]]);
        expect([player.skills.get('attack').level, told()]).toEqual([37, ['You feel confused.']]);
    });

    it('punch and cast from beside: one time in three for a chaos druid, one in five for a druid', async () => {
        for (const [key, chance] of [
            ['rs:chaos_druid', 1 / 3],
            ['rs:druid', 1 / 5],
        ] as const) {
            const { turn, cast } = fight(key);
            // The first turn he only casts, and then he is beside
            await turn(0);
            await turn(chance - 0.01);
            await turn(chance + 0.01);
            expect(cast()).toEqual([710, 710, 422]);
        }
    });

    it('may walk up without casting: one druid in two, on his turn', () => {
        const { npc, player, strategy } = fight('rs:druid', { away: 6 });
        mockDice.rolls = [0.51];
        expect([strategy.check!(npc, player), strategy.reach(npc, player)]).toEqual(['attack', true]);
        mockDice.rolls = [0.49];
        expect([strategy.check!(npc, player), strategy.reach(npc, player)]).toEqual(['wait', false]);
    });
});

it('cast Weaken as well as their element, the four wizards at the altars', async () => {
    for (const element of ['air', 'water', 'earth', 'fire']) {
        const { turn, cast } = fight(`rs:${element}_wizard`);
        await turn(0.49);
        await turn(0.51);
        expect(cast()).toEqual([1162, 1164]);
    }
});

/** The import took the reach of a shooter or a caster for one who strikes by hand, and punches flew eight tiles. */
it('strikes by hand from beside, or two tiles off with a halberd', () => {
    // One another config stands in for never comes into the world (the Mage Arena's battle mages)
    const stoodInFor = Object.values(all).map(config => (config as { as?: string }).as);
    const far = Object.keys(all)
        .filter(key => key.startsWith('rs:') && !stoodInFor.includes(key))
        .flatMap(
            key =>
                translateNpcServerConfig(key, resolveNpcExtends(all[key], presets)).combat?.attacks?.map(attack => ({ key, ...attack })) ??
                [],
        )
        .filter(({ type, attackRange }) => type === 'melee' && attackRange > 2)
        .map(({ key }) => key);
    expect(far).toEqual([]);
});

/** cap558: beside a player his fire is on himself, and burns, or is blocked as a blow, in the tick he breathes it; from afar it flies. */
describe('a TzHaar-Mej', () => {
    const FIRE = { breathed: 439, thrown: 440 };

    it('breathes his fire at a player beside him, who blocks it and shows a nought where it misses', async () => {
        for (const [lands, damage] of [
            [true, 13],
            [false, 0],
        ] as const) {
            jest.clearAllMocks();
            const { turn, cast, on, shown, player } = fight('rs:tzhaar_mej');
            mockDice.lands = lands;
            await turn(0.49);
            expect([cast(), on(), mockFlown.mock.calls]).toEqual([[2613], [], []]);
            expect(shown.npc.mock.calls).toEqual([[{ id: FIRE.breathed, delay: 0, height: 160 }]]);
            const [[hit]] = mockHits.mock.calls;
            expect(hit).toMatchObject({ damage, delay: 0, combatType: 'magic' });
            expect(hit.splat).toBeUndefined();
            expect((player as unknown as { playAnimation: jest.Mock }).playAnimation).toHaveBeenCalledTimes(1);
        }
    });

    it('strikes with his staff as often, and throws the fire from farther off alone', async () => {
        const beside = fight('rs:tzhaar_mej');
        await beside.turn(0.51);
        expect([beside.cast(), mockFlown.mock.calls]).toEqual([[2612], []]);
        const afar = fight('rs:tzhaar_mej', { away: 4 });
        await afar.turn();
        expect([afar.cast(), mockFlown.mock.calls, afar.shown.npc.mock.calls]).toEqual([[2613], [[FIRE.thrown]], []]);
    });
});
