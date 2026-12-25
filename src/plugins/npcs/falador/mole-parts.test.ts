import { gameId } from '@engine/config/item-keys';
import { seedRandom, unseedRandom } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { EMPTY_NEST, RING_NEST, WYSONS_SEED_NEST } from '@plugins/skills/woodcutting/birds-nest.constants';
import { carriesMoleParts, tradeMoleParts } from './mole-parts';

jest.mock('@engine/config/item-keys', () => ({ gameId: (key: string) => key }));

/** A player with these in the pack, who is given things into it. */
const playerWith = (...items: string[]) => {
    const pack = [...items];
    const player = {
        inventory: { has: (key: string) => pack.includes(key) },
        removeFirstItem: (key: string) => {
            const slot = pack.indexOf(key);
            if (slot !== -1) {
                pack.splice(slot, 1);
            }
            return slot;
        },
        giveItem: ({ itemId }: { itemId: string }) => pack.push(itemId) > 0,
    };
    return { player: player as unknown as Player, pack };
};

describe('the pieces of the Giant Mole', () => {
    const [CLAW, SKIN] = ['rs:mole_claw', 'rs:mole_skin'].map(gameId) as unknown as string[];
    const NESTS = [WYSONS_SEED_NEST, RING_NEST, EMPTY_NEST];

    beforeEach(() => seedRandom(73));
    afterEach(() => unseedRandom());

    it('are a claw or a skin', () => {
        expect(carriesMoleParts(playerWith(CLAW).player)).toBe(true);
        expect(carriesMoleParts(playerWith(SKIN).player)).toBe(true);
        expect(carriesMoleParts(playerWith('rs:bones_big').player)).toBe(false);
    });

    it('go for a nest each, all of them, and nothing else goes', () => {
        const { player, pack } = playerWith(SKIN, 'rs:spade', CLAW, SKIN, SKIN);
        tradeMoleParts(player);
        expect(pack).toHaveLength(5);
        expect(pack[0]).toBe('rs:spade');
        expect(pack.slice(1).every(item => NESTS.includes(item))).toBe(true);
    });

    it('go for seeds seven times of ten, a ring twice, and an empty nest now and then', () => {
        const MANY = 10_000;
        const { player, pack } = playerWith(...Array<string>(MANY).fill(SKIN));
        tradeMoleParts(player);
        const shares = NESTS.map(nest => pack.filter(item => item === nest).length / MANY);
        expect(shares[0]).toBeCloseTo(0.72, 1);
        expect(shares[1]).toBeCloseTo(0.2, 1);
        expect(shares[2]).toBeCloseTo(0.08, 1);
    });
});
