import type { Player } from '@engine/world/actor/player/player';
import { WorldInstance } from '@engine/world/instances';
import type { WorldItem } from '@engine/world/items/world-item';
import { Position } from '@engine/world/position';

describe('an item on the ground as it goes', () => {
    const newPlayer = (name: string) => {
        const player = { name, outgoingPackets: { removeWorldItem: jest.fn() }, isSamePerson: (other: unknown) => other === player };
        return player;
    };
    const seenBy = (...players: object[]): WorldInstance => {
        const instance = new WorldInstance('test');
        jest.spyOn(instance as unknown as { playersSyncedWith: () => Player[] }, 'playersSyncedWith').mockReturnValue(
            players as unknown as Player[],
        );
        return instance;
    };
    const item = (owner?: object): WorldItem =>
        ({ itemId: 995, amount: 1, position: new Position(3200, 3200, 0), owner }) as unknown as WorldItem;

    it("is gone for its owner alone while it is theirs alone: another's of the same kind may lie on the tile", () => {
        const [owner, another] = [newPlayer('owner'), newPlayer('another')];
        seenBy(owner, another).worldItemRemoved(item(owner));
        expect(owner.outgoingPackets.removeWorldItem).toHaveBeenCalledTimes(1);
        expect(another.outgoingPackets.removeWorldItem).not.toHaveBeenCalled();
    });

    it('is gone for everybody once everybody sees it', () => {
        const [one, another] = [newPlayer('one'), newPlayer('another')];
        seenBy(one, another).worldItemRemoved(item());
        expect(one.outgoingPackets.removeWorldItem).toHaveBeenCalledTimes(1);
        expect(another.outgoingPackets.removeWorldItem).toHaveBeenCalledTimes(1);
    });
});
