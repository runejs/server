import { gameId } from '@engine/config/item-keys';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { breakFragile } from '@plugins/items/teleports/crossing';
import { breakInCrossing, breakInFight } from './samples';
import { Item, VIALS } from './stages';

jest.mock('@engine/world/actor/util', () => ({
    ...jest.requireActual('@engine/world/actor/util'),
    isPlayer: (actor: { inventory?: unknown }) => !!actor.inventory,
}));

const ALL = [...VIALS, Item.sample, Item.paper];

/** Somebody with one of each in the pack, and what they are told. */
const courier = (...keys: string[]) => {
    const pack = keys.map(key => gameId(key));
    const told: string[] = [];
    const player = {
        inventory: {},
        removeFirstItem: (key: string) => {
            const slot = pack.indexOf(gameId(key));
            if (slot !== -1) {
                pack.splice(slot, 1);
            }
            return slot;
        },
        sendMessage: (line: string) => told.push(line),
    } as unknown as Player;
    return { player, told, has: (key: string) => pack.includes(gameId(key)) };
};
const FOE = {} as Actor;
const blow = (source: unknown, target: unknown, damage: number, kind = 'hit') =>
    breakInFight({ hit: { damage, kind }, source, target } as Parameters<typeof breakInFight>[0]);

describe('the plague sample and the vials', () => {
    it.each(['given', 'taken'])('the vials break by the first blow %s that hurts, the sample and the paper do not', way => {
        const { player, told, has } = courier(...ALL, Item.honey);
        blow(way === 'given' ? player : FOE, way === 'given' ? FOE : player, 1);
        expect(ALL.filter(has)).toEqual([Item.sample, Item.paper]);
        expect(told).toEqual([]);
    });

    it.each([
        ['a miss', FOE, 0, 'miss'],
        ['poison', FOE, 4, 'poison'],
        ['a hurt with nobody behind it', null, 4, 'hit'],
    ])('they outlast %s', (_, source, damage, kind) => {
        const { player, has } = courier(...ALL);
        blow(source, player, damage, kind);
        expect(ALL.filter(has)).toEqual(ALL);
    });

    it('a teleport takes sample and vials, and leaves the touch paper', () => {
        const { player, told, has } = courier(...ALL);
        breakInCrossing(player);
        expect(ALL.filter(has)).toEqual([Item.paper]);
        expect(told).toEqual(['The plague sample is too delicate...it disintegrates in the crossing.']);
    });

    it('says nothing to whoever carries none, nor of vials alone', () => {
        const { player, told } = courier(Item.paper, Item.honey);
        breakInCrossing(player);
        expect(told).toEqual([]);
    });
});

describe('every teleport', () => {
    it('breaks them, once the quest is loaded', () => {
        require('./biohazard.plugin');
        const { player, has } = courier(...ALL);
        breakFragile(player);
        expect(ALL.filter(has)).toEqual([Item.paper]);
    });
});
