import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { createCombatActor } from './_testing';
import { ANTIFIRE_TICKS, ANTI_DRAGON_SHIELD, breathe, dragonfireMaxHit } from './dragonfire';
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
