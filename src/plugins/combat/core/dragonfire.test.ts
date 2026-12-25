import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { createCombatActor } from './_testing';
import { combatStateOf } from './combat-state';
import { ANTIFIRE_TICKS, ANTI_DRAGON_SHIELD, boltIsDue, breathe, breathesFrom, dragonfireMaxHit } from './dragonfire';
import { queueHit } from './hits';

let praying = false;
jest.mock('../prayer/prayers', () => ({ isPraying: () => praying }));
jest.mock('./npc-details', () => ({ npcDetailsOf: () => ({ combat: { dragonfire: { chance: 0.25, rules: 'elvarg' } } }) }));

jest.mock('./hits', () => ({ queueHit: jest.fn() }));

const elvarg = {} as Npc;

const player = (shield: boolean, antifire: boolean): Player =>
    ({
        getEquippedItem: () => (shield ? { itemId: ANTI_DRAGON_SHIELD } : null),
        metadata: { antifireUntil: antifire ? ANTIFIRE_TICKS : undefined },
        tickQueue: { currentTick: 0 },
        sendMessage: jest.fn(),
    }) as unknown as Player;

describe("Elvarg's breath, as 2004scape weighs it", () => {
    beforeEach(() => {
        praying = false;
    });

    it('burns for up to seventy on a player with no protection', () => {
        expect(dragonfireMaxHit(elvarg, player(false, false))).toBe(70);
    });

    it('takes fifteen off for the prayer and fifteen for the potion without the shield', () => {
        praying = true;
        expect(dragonfireMaxHit(elvarg, player(false, true))).toBe(40);
    });

    it('takes sixty off for the shield, and three each for the prayer and the potion behind it', () => {
        expect(dragonfireMaxHit(elvarg, player(true, false))).toBe(10);
        praying = true;
        expect(dragonfireMaxHit(elvarg, player(true, true))).toBe(4);
    });
});

describe("what a dragon's breath says of each protection", () => {
    const told = (who: Player): string[] => {
        dragonfireMaxHit(elvarg, who);
        return jest.mocked(who.sendMessage).mock.calls.map(call => String(call[0]));
    };

    it('names the shield first, then the prayer, then the potion', () => {
        praying = true;
        expect(told(player(true, true))).toEqual([
            'Your shield absorbs most of the dragon fire!',
            'Your prayers resist some of the dragon fire!',
            "Your potion protects you from the heat of the dragon's breath!",
        ]);
    });
});

describe('a breath beside the player', () => {
    it('burns them the tick after, where a bite lands at once', () => {
        const npc = Object.assign(createCombatActor('npc').actor, { playGraphics: jest.fn() });
        const { actor } = createCombatActor('player');
        const target = Object.assign(actor, { interfaceState: { closeAllSlots: jest.fn() }, getEquippedItem: () => null });
        breathe(npc as unknown as Npc, target as unknown as Player);
        expect(jest.mocked(queueHit).mock.lastCall![1]).toMatchObject({ source: npc, delay: 1 });
    });
});

describe("Elvarg's bolt at a player two tiles off", () => {
    // Her gate's first tile inside, and where the ruined wall stops her a tile short of it
    const HERS = new Position(2849, 9636, 0);
    const THEIRS = new Position(2847, 9636, 0);
    const [her, them] = [createCombatActor('npc', 'rs:elvarg').actor, createCombatActor('player').actor];
    /** Whether it is due in her turn's own tick, and in the one after. */
    const due = (): boolean[] => {
        const now = her.tickQueue.currentTick;
        return [now, now - 1].map(turn => {
            combatStateOf(her).nextAttackTick = turn;
            return boltIsDue(her as unknown as Npc, them);
        });
    };

    beforeEach(() => {
        Object.assign(her, { position: HERS.copy(), size: 4 });
        them.position = THEIRS.copy();
        breathesFrom(her as unknown as Npc, false);
    });

    it('waits a tick for the step that may bring her beside them', () => {
        expect(due()).toEqual([false, true]);
    });

    it('does not wait where she stood for the last one: no step brings her nearer', () => {
        breathesFrom(her as unknown as Npc, true);
        expect(due()).toEqual([true, true]);
    });

    it('waits again once she has come on, or has fought beside them', () => {
        breathesFrom(her as unknown as Npc, true);
        her.position = new Position(HERS.x, HERS.y - 1, 0);
        expect(due()).toEqual([false, true]);
        her.position = HERS.copy();
        breathesFrom(her as unknown as Npc, false);
        expect(due()).toEqual([false, true]);
    });
});
