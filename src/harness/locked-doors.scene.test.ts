import type { ObjectInteractionActionHook } from '@engine/action/pipe/object-interaction.action';
import { actionHookMap } from '@engine/plugins/loader';
import { Position } from '@engine/world/position';
import { passThroughDoor } from '@plugins/objects/doors/pass-through';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Camelot's upper floors and Keep Le Faye: a standard door that opens, doors and a gate that are locked with the
 * game's lines, Keep Le Faye's door that keeps people out but lets them leave, and a quest letting one player through
 * Merlin's workshop door with a hook pinned to its tile.
 */
describe('Camelot and Keep Le Faye doors', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const results: Record<string, unknown> = {};

    const chatOf = (observations: Observation[]) =>
        observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String((o as { message?: unknown }).message));
    const standAt = async (x: number, y: number, level: number) => {
        scene.world.findPlayer(scene.username)!.teleport(new Position(x, y, level));
        await time.advance(4);
    };
    const objectsAt = async (x: number, y: number) =>
        (await player.look(8)).entities.filter(e => e.type === 'object' && e.at.x === x && e.at.y === y).map(e => e.id);
    const where = async () => {
        const self = (await player.look(0)).self;
        return { ...self.position, level: self.level };
    };
    const open = async (id: number, x: number, y: number, option = 'Open'): Promise<string[]> => {
        const door = (await player.look(8)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === x && e.at.y === y);
        if (!door) {
            throw new Error(`No object ${id} at ${x},${y}.`);
        }
        await player.click(door.ref, option);
        // Long enough for the walk, the arrive delay and the locked gate's pause between its two lines
        return chatOf((await time.advance(10)).observations);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 14 });
        scene.placePlayer({ at: { x: 2763, y: 3503, level: 1 } });
        ({ player, time } = await scene.begin());

        results.merlinsDoor = await open(24, 2764, 3503);
        results.stillAt = await where();

        const throughMerlinsDoor: ObjectInteractionActionHook = {
            type: 'object_interaction',
            objectIds: 24,
            options: 'open',
            walkTo: true,
            at: { x: 2764, y: 3503, level: 1 },
            handler: ({ player: opener, object, position }) => passThroughDoor(opener, object, position),
        };
        actionHookMap.object_interaction!.push(throughMerlinsDoor);
        results.pinnedChat = await open(24, 2764, 3503);
        results.throughTo = await where();

        await standAt(2749, 3494, 2);
        results.lockedDoor = await open(1591, 2749, 3495);

        await standAt(2754, 3512, 2);
        results.lockedGate = await open(1590, 2755, 3512);

        await standAt(2760, 3504, 2);
        await open(1512, 2760, 3505);
        results.largeDoorOpened = await objectsAt(2760, 3505);
        const opened = (await player.look(8)).entities.find(e => e.type === 'object' && e.id === 1515);
        results.openLeafFound = opened !== undefined;
        if (opened) {
            await open(1515, opened.at.x, opened.at.y, 'Close');
        }
        results.largeDoorClosed = await objectsAt(2760, 3505);

        await standAt(2762, 3402, 0);
        await open(71, 2763, 3402);
        results.keepFromOutside = ((await player.interfaces()).widgets.chatbox ?? []).filter(w => w.text && w.visible).map(w => w.text);
        results.keepOutsideStays = await where();

        await standAt(2764, 3402, 0);
        await open(71, 2763, 3402);
        results.keepFromInside = await where();
    });

    afterAll(async () => {
        actionHookMap.object_interaction = actionHookMap.object_interaction!.filter(hook => !('at' in hook));
        await scene.destroy();
    });

    it("keeps Merlin's workshop shut", () => {
        expect(results.merlinsDoor).toEqual(["The door won't open."]);
        // Tried from the doorway: the door closes the east edge of its tile, and the workshop is across it
        expect(results.stillAt).toEqual({ x: 2764, y: 3503, level: 1 });
    });

    it("lets a quest's player through Merlin's workshop door", () => {
        expect(results.pinnedChat).toEqual([]);
        expect(results.throughTo).toEqual({ x: 2765, y: 3503, level: 1 });
    });

    it('has a door locked tight', () => {
        expect(results.lockedDoor).toEqual(['You try to open the door...', "The door is locked tight, I can't open it."]);
    });

    it('has a gate locked securely', () => {
        expect(results.lockedGate).toEqual(['You try to open the gate...', "The gate is locked securely, it won't open!"]);
    });

    it('opens and closes a large door', () => {
        expect(results.largeDoorOpened).not.toContain(1512);
        expect(results.openLeafFound).toBe(true);
        expect(results.largeDoorClosed).toContain(1512);
    });

    it("keeps people out of Keep Le Faye's front door", () => {
        // The message box wraps the line
        expect((results.keepFromOutside as string[]).join(' ')).toContain(
            'The door is securely locked. You will have to find another way in.',
        );
        // Tried from the door's own tile, the outer one: the keep is across the edge it closes
        expect(results.keepOutsideStays).toEqual({ x: 2763, y: 3402, level: 0 });
    });

    it('lets people out of Keep Le Faye', () => {
        // Out onto the door's own tile, west of the edge it closes
        expect(results.keepFromInside).toEqual({ x: 2763, y: 3402, level: 0 });
    });
});
