import { soundId } from '@engine/config/config-handler';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A door the player is walked through, as OSRS records 298 of them: they step through on the tick it opens, at a walk though
 * they have run switched on, and it stands open for two ticks. A player beside the door's tile is put on it first, to the
 * door's sound, and goes through two ticks later (cap465 t7184).
 */
describe('a door walked through', () => {
    const DOOR = { id: 2647, x: 2933, y: 3289 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => `${self().position.x},${self().position.y}`;
    /** Whether the client draws the door shut. */
    const shut = async () => (await player.look(6)).entities.some(({ type, id }) => type === 'object' && id === DOOR.id);

    /** Opens the door from a tile; every tick counted from the first the client draws it open on. */
    const through = async (x: number, y: number) => {
        self().teleport(new Position(x, y, 0));
        await time.advance(3);
        const steps: { tick: number; to: string; jumped: boolean }[] = [];
        const sounds: number[] = [];
        const open: number[] = [];
        let now = 0;
        const play = jest.spyOn(self(), 'playSound').mockImplementation(sound => {
            if (soundId(sound) === soundId('rs:sound/door_open')) {
                sounds.push(now);
            }
        });
        const jump = jest.spyOn(self(), 'teleport');
        let before = at();
        const door = (await player.look(6)).entities.find(({ type, id }) => type === 'object' && id === DOOR.id)!;
        await player.click(door.ref, 'Open');
        for (; now < 14; now++) {
            await time.advance(1);
            if (!(await shut())) {
                open.push(now);
            }
            if (at() !== before) {
                before = at();
                steps.push({ tick: now, to: before, jumped: jump.mock.calls.length > 0 });
            }
        }
        play.mockRestore();
        jump.mockRestore();
        const from = (tick: number) => tick - open[0];
        return { open: open.map(from), steps: steps.map(step => ({ ...step, tick: from(step.tick) })), sounds: sounds.map(from) };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 12 });
        scene.placePlayer({ at: { x: DOOR.x, y: DOOR.y - 1 }, skills: { crafting: 40 } });
        ({ player, time } = await scene.begin());
        self().settings.runEnabled = true;
        self().equipment.set(equipmentIndex('torso'), { itemId: gameId('rs:brown_apron'), amount: 1 });
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('is stepped through as it opens, with its sound, and shuts two ticks later', async () => {
        expect(await through(DOOR.x, DOOR.y - 1)).toEqual({
            open: [0, 1],
            steps: [{ tick: 0, to: `${DOOR.x},${DOOR.y}`, jumped: false }],
            sounds: [0],
        });
    });

    it('is heard as a player beside it is put on its tile, two ticks before it opens for them', async () => {
        expect(await through(DOOR.x + 1, DOOR.y)).toEqual({
            open: [0, 1],
            steps: [
                { tick: -2, to: `${DOOR.x},${DOOR.y}`, jumped: false },
                { tick: 0, to: `${DOOR.x},${DOOR.y - 1}`, jumped: false },
            ],
            sounds: [-2],
        });
    });

    it('does not fetch back one who has been moved elsewhere in the two ticks on its tile', async () => {
        self().teleport(new Position(DOOR.x + 1, DOOR.y, 0));
        await time.advance(3);
        const door = (await player.look(6)).entities.find(({ type, id }) => type === 'object' && id === DOOR.id)!;
        await player.click(door.ref, 'Open');
        for (let tick = 0; tick < 5 && at() !== `${DOOR.x},${DOOR.y}`; tick++) {
            await time.advance(1);
        }
        expect(at()).toBe(`${DOOR.x},${DOOR.y}`);

        self().teleport(new Position(DOOR.x + 12, DOOR.y - 8, 0));
        await time.advance(5);
        expect(at()).toBe(`${DOOR.x + 12},${DOOR.y - 8}`);
    });
});
