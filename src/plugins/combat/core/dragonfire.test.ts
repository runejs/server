import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { ANTI_DRAGON_SHIELD, ANTIFIRE_TICKS, dragonfireMaxHit } from './dragonfire';

let praying = false;
jest.mock('../prayer/prayers', () => ({ isPraying: () => praying }));
jest.mock('./npc-details', () => ({ npcDetailsOf: () => ({ combat: { dragonfire: { chance: 0.25, rules: 'elvarg' } } }) }));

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
