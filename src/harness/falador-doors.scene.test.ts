import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Falador's house doors (11707, open as 11708) open and close like any other door (Lost City 377's loc_11707,
 * category door_closed): they had their place in the door table, but no hook, and a click answered "Nothing
 * interesting happens." This is the one at 2989,3368, in the wall on its tile's edge.
 */
describe('a house door in Falador', () => {
    const DOOR = { id: 11707, x: 2989, y: 3368 };
    const DOOR_OPEN = 11708;
    const DOOR_OPEN_SOUND = 62;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    let opened: Observation[];
    let closed: Observation[];
    let chat: string[];

    const doorsAround = async (id: number) =>
        (await player.look(4)).entities
            .filter(entity => entity.type === 'object' && entity.id === id)
            .map(entity => ({ ref: entity.ref, at: entity.at }));

    const click = async (id: number, option: string): Promise<Observation[]> => {
        const [door] = await doorsAround(id);
        await player.click(door.ref, option);
        return (await time.advance(6)).observations;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 11707 });
        scene.placePlayer({ at: { x: DOOR.x, y: DOOR.y } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        opened = await click(DOOR.id, 'Open');
        closed = await click(DOOR_OPEN, 'Close');
        chat = (await player.look(0)).chat.map(line => line.text);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const became = (observations: Observation[], id: number): boolean =>
        observations.some(o => o.type === 'message.CreateObject' && (o as { id?: number }).id === id);

    it('opens, with the door sound', () => {
        expect(became(opened, DOOR_OPEN)).toBe(true);
        expect(opened.some(o => o.type === 'message.PlaySound' && Number(o.soundId) === DOOR_OPEN_SOUND)).toBe(true);
    });

    it('closes again onto its own tile', async () => {
        expect(became(closed, DOOR.id)).toBe(true);
        expect((await doorsAround(DOOR.id)).map(door => door.at)).toContainEqual(expect.objectContaining({ x: DOOR.x, y: DOOR.y }));
        expect(chat).not.toContain('Nothing interesting happens.');
    });
});
