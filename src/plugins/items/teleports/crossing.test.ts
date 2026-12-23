import type { Player } from '@engine/world/actor/player/player';
import { ItemContainer } from '@engine/world/items/item-container';
import { Position } from '@engine/world/position';
import { landByTeleport } from './crossing';

jest.mock('@engine/config/config-handler', () => ({ widgets: { inventory: 1 }, findItem: () => ({ stackable: false }) }));
jest.mock('@engine/config/item-keys', () => ({ gameId: () => 431 }));

const RUM = 431;
const ROPE = 954;
const LANDING = new Position(3213, 3424, 0);

const travellerWith = (items: number[], mayLand = true) => {
    const inventory = new ItemContainer(28);
    items.forEach((itemId, slot) => inventory.set(slot, { itemId, amount: 1 }, false));
    const said: string[] = [];
    const player = {
        inventory,
        teleport: () => mayLand,
        sendMessage: (line: string) => said.push(line),
        outgoingPackets: { sendUpdateAllWidgetItems: jest.fn() },
    };
    return { player: player as unknown as Player, inventory, said };
};

describe('landing by teleport', () => {
    it('breaks every bottle of Karamjan rum with one line, and nothing else', () => {
        const { player, inventory, said } = travellerWith([RUM, ROPE, RUM]);
        expect(landByTeleport(player, LANDING)).toBe(true);
        expect(inventory.items.filter(Boolean).map(item => item!.itemId)).toEqual([ROPE]);
        expect(said).toEqual(['Your Karamjan rum gets broken and spilled.']);
    });

    it('says nothing to a player without rum', () => {
        const { player, said } = travellerWith([ROPE]);
        landByTeleport(player, LANDING);
        expect(said).toEqual([]);
    });

    it('leaves the rum whole when the player is kept where they are', () => {
        const { player, inventory, said } = travellerWith([RUM], false);
        expect(landByTeleport(player, LANDING)).toBe(false);
        expect(inventory.items.filter(Boolean)).toHaveLength(1);
        expect(said).toEqual([]);
    });
});
