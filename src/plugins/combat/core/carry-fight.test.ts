import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './_testing';
import { carryFight } from './carry-fight';
import { startCombat } from './combat-loop';
import { combatStateOf, rememberAttack, stillInTheFight, underAttackBy } from './combat-state';

const mockWorld = { npcList: [] as unknown[], playerList: [] as unknown[] };
jest.mock('@engine/world', () => ({
    get activeWorld() {
        return mockWorld;
    },
}));
jest.mock('@engine/config/config-handler', () => ({ findItem: jest.fn(), findNpc: jest.fn() }));
jest.mock('./combat-loop', () => ({ startCombat: jest.fn() }));
jest.mock('./strategies/npc', () => ({ npcStrategy: () => 'npc strategy' }));
jest.mock('./pvp', () => ({ pvpStrategy: () => 'pvp strategy' }));

/** The clocks of two actors are their own: one who has just logged in starts at nought. */
describe('a fight carried over to the one who logs in anew', () => {
    const fighter = (type: 'player' | 'npc') => createCombatActor(type);
    const asPlayer = (made: ReturnType<typeof fighter>) => made.actor as unknown as Player;
    const freezable = (made: ReturnType<typeof fighter>, until: number) =>
        Object.assign(made.actor, { frozenUntilTick: until, frozenLine: 'held', freeze: jest.fn() });

    beforeEach(() => {
        mockWorld.npcList = [];
        mockWorld.playerList = [];
        jest.mocked(startCombat).mockClear();
    });

    it('counts the ten seconds, the next swing and a hold from where they were', async () => {
        const [from, to, goblin] = [fighter('player'), fighter('player'), fighter('npc')];
        await from.advance(40);
        rememberAttack(from.actor, goblin.actor, 3);
        await from.advance(10);
        combatStateOf(from.actor).nextAttackTick = from.actor.tickQueue.currentTick + 4;
        freezable(from, from.actor.tickQueue.currentTick + 7);
        freezable(to, Number.NEGATIVE_INFINITY);
        carryFight(asPlayer(from))(asPlayer(to));
        expect(combatStateOf(to.actor).nextAttackTick - to.actor.tickQueue.currentTick).toBe(4);
        expect(to.actor.freeze).toHaveBeenCalledWith(7, 'held');
        expect(combatStateOf(to.actor).damageLog.get(goblin.actor)).toBe(3);
        expect(stillInTheFight(to.actor)).toBe(true);
        await to.advance(5);
        expect(stillInTheFight(to.actor)).toBe(false);
    });

    it('sets on them whoever was after them, but not who has found somebody else or gone', () => {
        const [from, to, chasing, elsewhere, hunter] = [
            fighter('player'),
            fighter('player'),
            fighter('npc'),
            fighter('npc'),
            fighter('player'),
        ];
        freezable(from, Number.NEGATIVE_INFINITY);
        mockWorld.npcList = [null, chasing.actor, elsewhere.actor];
        mockWorld.playerList = [hunter.actor, null];
        combatStateOf(chasing.actor).target = from.actor;
        combatStateOf(hunter.actor).target = from.actor;
        combatStateOf(elsewhere.actor).target = hunter.actor;
        const carry = carryFight(asPlayer(from));
        combatStateOf(chasing.actor).target = null;
        combatStateOf(hunter.actor).target = null;
        carry(asPlayer(to));
        expect(jest.mocked(startCombat).mock.calls).toEqual([
            [chasing.actor, to.actor, 'npc strategy'],
            [hunter.actor, to.actor, 'pvp strategy'],
        ]);
        expect(underAttackBy(to.actor)).toEqual([]);
    });
});
