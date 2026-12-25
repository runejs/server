import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/**
 * An NPC spoken to turns to the player and stands still, as every line of an NPC's has it in Lost City 377 (~chatnpc) and as 353 of
 * OSRS's recordings show: turned a tick after its own first line, in the very tick of a line the player clicked on to, held for as
 * long as they are beside it, let go the tick after they are not, and turned to whoever got its last line.
 */
describe('an NPC spoken to', () => {
    /** Says the first word himself, and wanders about the palace. */
    const HASSAN = 'rs:hassan';
    /** Is greeted first. */
    const WORKMAN = 'rs:digsite_workman';
    /** One the map knows without a name: whom a player sees there is told by a varbit of theirs. */
    const RELDO = 'rs:unnamed_647';
    const COW = 'rs:cow';
    /** Open grass east of Lumbridge's castle. */
    const HERE = new Position(3238, 3226, 0);
    const WANDERS = 4;

    let scene: Scene;
    let time: Lockstep;
    let first: PlayerChannel;
    let second: PlayerChannel;
    const one = (): Player => scene.world.findPlayer(scene.username)!;
    const two = (): Player => scene.world.findPlayer(scene.secondUsername)!;

    const facing = (npc: Npc): Player | null => (npc.metadata.faceActor as Player | undefined) ?? null;
    const apart = (npc: Npc, { position: { x, y } }: Player): number =>
        Math.max(Math.abs(npc.position.x - x), Math.abs(npc.position.y - y));
    const tileOf = ({ position: { x, y } }: Npc): string => `${x},${y}`;
    const beside = async (who: Player, npc: Npc, dx: number): Promise<void> => {
        who.teleport(new Position(npc.position.x + dx, npc.position.y, npc.position.level));
        await time.advance(1);
    };
    const spawn = (key: string, wanders = WANDERS): Promise<Npc> => scene.world.spawnNpc(key, HERE.copy(), 'SOUTH', wanders);
    const talks = (channel: PlayerChannel, npc: Npc): Promise<void> => clickInView(channel, time, `npc:${npc.worldIndex}`, 'Talk-to');
    /** Ticks on until it is so, and in which tick that was. */
    const tickOf = async (what: string, so: () => boolean, atMost = 20): Promise<number> => {
        for (let tick = 0; tick < atMost; tick++) {
            if (so()) {
                return time.tick;
            }
            await time.advance(1);
        }
        throw new Error(`waited ${atMost} ticks for ${what}`);
    };
    const hasBox = (who: Player) => (): boolean => who.interfaceState.chatboxWidget !== null;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2525 });
        scene.placePlayer({ at: { x: HERE.x + 1, y: HERE.y } });
        scene.placeSecondPlayer({ at: { x: HERE.x - 1, y: HERE.y } });
        const begun = await scene.begin();
        ({ time, player: first } = begun);
        second = begun.second!;
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('turns a tick after its first line, stands still while they stay, and lets go the tick after they are not beside it', async () => {
        const hassan = await spawn(HASSAN);
        await beside(one(), hassan, 1);
        await talks(first, hassan);
        const box = await tickOf('his line', hasBox(one()));
        const turned = await tickOf('his turning', () => facing(hassan) === one());
        expect(turned - box).toBe(1);
        const seen = (await first.look(4)).entities.find(entity => entity.type === 'npc' && entity.index === hassan.worldIndex)!;
        expect(seen.facing?.type).toBe('player');

        const stood = tileOf(hassan);
        for (let tick = 0; tick < 60; tick++) {
            await time.advance(1);
            expect([tileOf(hassan), facing(hassan) === one()]).toEqual([stood, true]);
        }

        // Closed, the box changes nothing; the player who goes does
        one().interfaceState.closeAllSlots();
        await time.advance(5);
        expect(facing(hassan)).toBe(one());
        await first.walkTo(hassan.position.x + 5, hassan.position.y);
        const left = await tickOf('the player gone', () => apart(hassan, one()) > 1);
        expect(facing(hassan)).toBe(one());
        expect((await tickOf('his letting go', () => facing(hassan) === null)) - left).toBe(1);
        await tickOf('his wandering on', () => tileOf(hassan) !== stood, 200);
        hassan.despawn();
    }, 240_000);

    it('minds nobody for a line of the player’s own, and turns in the tick of its line when they click on to it', async () => {
        const workman = await spawn(WORKMAN, 0);
        await beside(one(), workman, 1);
        await talks(first, workman);
        await tickOf("the player's own line", hasBox(one()));
        await time.advance(3);
        expect(facing(workman)).toBeNull();
        const talk = new Conversation(first, time);
        await talk.click('Click here to continue');
        for (let tick = 0; tick < 5 && !(await talk.text()).join(' ').includes('what can I do for you?'); tick++) {
            expect(facing(workman)).toBeNull();
            await time.advance(1);
        }
        expect((await talk.text()).join(' ')).toContain('what can I do for you?');
        expect(facing(workman)).toBe(one());
        workman.despawn();
        one().interfaceState.closeAllSlots();
    }, 240_000);

    it('turns too when it looks different from player to player, and speaks with the head this player sees', async () => {
        const reldo = await spawn(RELDO, 0);
        await beside(one(), reldo, 1);
        await talks(first, reldo);
        const box = await tickOf('his line', hasBox(one()));
        expect((await new Conversation(first, time).text()).join(' ')).toMatch(/Reldo.*Hello stranger/);
        expect((await tickOf('his turning', () => facing(reldo) === one())) - box).toBe(1);
        reldo.despawn();
        one().interfaceState.closeAllSlots();
    }, 240_000);

    it('gives way to a script that turns it, walks it or sends it to somebody, and minds the player again from its next line', async () => {
        const hassan = await spawn(HASSAN, 0);
        const minded = async (): Promise<void> => {
            await beside(one(), hassan, 1);
            await talks(first, hassan);
            await tickOf('his turning', () => facing(hassan) === one());
        };
        const { x, y, level } = hassan.position;

        // To a tile, and to nobody
        for (const elsewhere of [new Position(x, y - 1, level), null]) {
            await minded();
            hassan.face(elsewhere);
            for (let tick = 0; tick < 5; tick++) {
                expect(facing(hassan)).toBeNull();
                await time.advance(1);
            }
            one().interfaceState.closeAllSlots();
        }

        // Walked off while his box is open, to whichever side is clear
        two().teleport(new Position(x + 8, y, level));
        await minded();
        const off = (steps: number, [dx, dy]: number[]): Position => new Position(x + dx * steps, y + dy * steps, level);
        const clear = [
            [-1, 0],
            [0, -1],
            [0, 1],
            [-1, -1],
            [-1, 1],
            [1, -1],
            [1, 1],
        ].find(way => [0, 1, 2].every(step => hassan.pathfinding.canStep(off(step, way), off(step + 1, way))));
        expect(clear).toBeDefined();
        expect(hassan.walkTo(off(3, clear!))).toBe(true);
        expect(facing(hassan)).toBeNull();
        await time.advance(3);
        expect([tileOf(hassan) !== `${x},${y}`, facing(hassan)]).toEqual([true, null]);
        await time.advance(4);
        one().interfaceState.closeAllSlots();

        // Sent to the second player: it is them he looks at, and no longer the first
        await minded();
        await beside(two(), hassan, -3);
        hassan.follow(two());
        await time.advance(2);
        expect(facing(hassan)).toBe(two());
        hassan.despawn();
        one().interfaceState.closeAllSlots();
    }, 240_000);

    it('counts from the nearest tile of a large one, and lets go when it gets into a fight', async () => {
        const cow = await spawn(COW, 0);
        expect(cow.size).toBe(2);
        const minds = async (dx: number): Promise<void> => {
            await beside(one(), cow, dx);
            cow.minds(one());
            await time.advance(1);
            expect(facing(cow)).toBe(one());
            await time.advance(3);
        };
        // Two tiles from where it stands, one from its other side
        await minds(cow.size);
        expect(facing(cow)).toBe(one());
        await minds(cow.size + 1);
        expect(facing(cow)).toBeNull();

        await minds(cow.size);
        await beside(two(), cow, -2);
        expect(turnOn(cow, two())).toBe(true);
        await time.advance(2);
        expect(facing(cow)).toBe(two());
        cow.despawn();
    }, 240_000);

    it('turns to whoever got its last line, and stays with them when the first goes', async () => {
        const hassan = await spawn(HASSAN);
        await beside(one(), hassan, 1);
        await talks(first, hassan);
        await tickOf('his turning', () => facing(hassan) === one());
        await beside(two(), hassan, -1);
        await talks(second, hassan);
        const box = await tickOf('his line to the second', hasBox(two()));
        expect((await tickOf('his turning to the second', () => facing(hassan) === two())) - box).toBe(1);
        const stood = tileOf(hassan);
        await first.walkTo(hassan.position.x + 5, hassan.position.y);
        await time.advance(10);
        expect([facing(hassan) === two(), tileOf(hassan)]).toEqual([true, stood]);

        // Gone from the world, nobody is minded
        two().logout();
        await time.advance(2);
        expect(facing(hassan)).toBeNull();
        hassan.despawn();
        one().interfaceState.closeAllSlots();
    }, 240_000);
});
