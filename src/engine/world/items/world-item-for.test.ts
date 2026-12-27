// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { WorldItem } from './world-item';
import { worldItemFor } from './world-item-for';

describe('the item a player means on a tile', () => {
    const TILE = new Position(3200, 3200, 0);
    const holding = (...worldItems: Partial<WorldItem>[]) => ({
        getInstancedChunk: () => ({ mods: new Map([[TILE.key, { worldItems }]]) }),
    });
    const someone = (shared: Partial<WorldItem>[], own: Partial<WorldItem>[] = []): Player => {
        const player = { instance: holding(...shared), personalInstance: holding(...own) } as unknown as Player;
        player.isSamePerson = other => (other as unknown) === player;
        return player;
    };
    const other = { isSamePerson: () => false } as unknown as Player;

    it("is never another's that is still theirs alone", () => {
        expect(worldItemFor(someone([{ itemId: 5, owner: other }]), TILE, 5)).toBeNull();
    });

    it("is everybody's under another's, their own, or what only they see", () => {
        const open = { itemId: 5 };
        expect(worldItemFor(someone([{ itemId: 5, owner: other }, open]), TILE, 5)).toBe(open);
        const shared: Partial<WorldItem>[] = [];
        const player = someone(shared);
        shared.push({ itemId: 5, owner: player });
        (player as { instance: unknown }).instance = holding(...shared);
        expect(worldItemFor(player, TILE, 5)).toBe(shared[0]);
        const personal = { itemId: 5 };
        expect(worldItemFor(someone([], [personal]), TILE, 5)).toBe(personal);
    });

    it('is still theirs after they have logged in again, into another slot of the world', () => {
        const lies: Partial<WorldItem>[] = [];
        let slot = 0;
        const logsIn = (username: string): Player =>
            Object.defineProperties(Object.create(Player.prototype), {
                username: { value: username },
                worldIndex: { value: ++slot },
                clientUuid: { value: 1 },
                instance: { value: holding(), configurable: true },
                personalInstance: { value: holding() },
            });
        const finds = (username: string) => {
            const player = logsIn(username);
            Object.defineProperty(player, 'instance', { value: holding(...lies) });
            return worldItemFor(player, TILE, 5);
        };
        lies.push({ itemId: 5, owner: logsIn('one') });
        expect([finds('one'), finds('two')]).toEqual([lies[0], null]);
    });

    it('is not one that is gone, or another item', () => {
        expect(worldItemFor(someone([{ itemId: 5, removed: true }, { itemId: 6 }]), TILE, 5)).toBeNull();
    });
});
