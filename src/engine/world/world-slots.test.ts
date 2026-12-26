import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { ManualTickDriver } from './tick-driver';
import { World } from './world';

/** The world's lists of players and NPCs are as long as they are for good: a slot left must be there to take again. */
describe("the world's slots", () => {
    let world: World;
    const player = (username: string): Player => ({ username, enterMap: () => undefined, leaveMap: () => undefined }) as unknown as Player;
    const npc = (): Npc =>
        ({ exists: true, init: async () => undefined, enterMap: () => undefined, leaveMap: jest.fn() }) as unknown as Npc;

    beforeEach(() => {
        world = new World(new ManualTickDriver());
    });

    it('take more logins, one after another, than there are slots', () => {
        const stays = player('stays');
        world.registerPlayer(stays);
        for (let login = 0; login < World.MAX_PLAYERS * 2 + 5; login++) {
            const guest = player(`guest${login}`);
            expect(world.registerPlayer(guest)).toBe(true);
            expect(world.playerList[guest.worldIndex]).toBe(guest);
            world.deregisterPlayer(guest);
        }
        expect(world.playerSlotsRemaining()).toBe(World.MAX_PLAYERS - 1);
        expect(world.playerList[stays.worldIndex]).toBe(stays);
    });

    it('take more NPCs, one dying after another, than there are slots', async () => {
        const stays = npc();
        await world.registerNpc(stays);
        let registered = 0;
        for (let death = 0; death < World.MAX_NPCS + 5; death++) {
            const next = npc();
            registered += (await world.registerNpc(next)) ? 1 : 0;
            world.deregisterNpc(next);
        }
        expect(registered).toBe(World.MAX_NPCS + 5);
        expect(world.npcList[stays.worldIndex]).toBe(stays);
        expect(world.npcList.filter(Boolean)).toEqual([stays]);
    });

    it('take an NPC that leaves off the map too', async () => {
        const leaves = npc();
        await world.registerNpc(leaves);
        world.deregisterNpc(leaves);
        expect(leaves.leaveMap).toHaveBeenCalledTimes(1);
    });

    it('turn away one more than they hold, and take them once someone leaves', () => {
        const all = Array.from({ length: World.MAX_PLAYERS }, (_, index) => player(`p${index}`));
        expect(all.every(each => world.registerPlayer(each))).toBe(true);
        const late = player('late');
        expect(world.registerPlayer(late)).toBe(false);
        world.deregisterPlayer(all[700]);
        expect(world.registerPlayer(late)).toBe(true);
        expect(late.worldIndex).toBe(all[700].worldIndex);
        // Leaving a second time, as a login that fails halfway may, does not put out who has the slot now
        world.deregisterPlayer(all[700]);
        expect(world.playerList[late.worldIndex]).toBe(late);
    });

    it('put whoever has one, and nobody else, where searches of the map find them', async () => {
        const [guest, monster] = [player('guest'), npc()].map(actor => Object.assign(actor, { enterMap: jest.fn(), leaveMap: jest.fn() }));
        world.registerPlayer(guest as unknown as Player);
        await world.registerNpc(monster as unknown as Npc);
        expect(guest.enterMap).toHaveBeenCalledWith(world.playerTree);
        expect(monster.enterMap).toHaveBeenCalledWith(world.npcTree);
        expect(guest.leaveMap).not.toHaveBeenCalled();
        world.deregisterPlayer(guest as unknown as Player);
        world.deregisterNpc(monster as unknown as Npc);
        expect(guest.leaveMap).toHaveBeenCalled();
        expect(monster.leaveMap).toHaveBeenCalled();
    });

    it('give an NPC another number and leave it on the map, and none to one that has left', async () => {
        const [changes, stays] = [npc(), npc()];
        await world.registerNpc(changes);
        await world.registerNpc(stays);
        const before = changes.worldIndex;
        expect(world.renumberNpc(changes)).toBe(true);
        expect([before, stays.worldIndex]).not.toContain(changes.worldIndex);
        expect(world.npcList.filter(Boolean)).toEqual([stays, changes]);
        expect(world.npcExists(Object.assign(changes, { equals: (other: unknown) => other === changes }))).toBe(true);
        expect(changes.leaveMap).not.toHaveBeenCalled();

        world.deregisterNpc(changes);
        expect(world.renumberNpc(changes)).toBe(false);
        expect(world.npcList.filter(Boolean)).toEqual([stays]);
    });

    it('leave a slot alone as long as there are others', () => {
        const first = player('first');
        world.registerPlayer(first);
        world.deregisterPlayer(first);
        const second = player('second');
        world.registerPlayer(second);
        expect(second.worldIndex).not.toBe(first.worldIndex);
    });
});
