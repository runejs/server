import type { Player as ServerPlayer } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Draynor Manor walked as a player walks it, for Ernest the Chicken: from the front hall, through the panelled door,
 * up the main staircase, up the spiral to the top floor, through the whistle door and back, through Professor
 * Oddenstein's door into his room, back down both staircases, then through the north door and round to the
 * vampire's basement and up again. No teleports but the stairs'. The landings, the doors' swing and the stairs'
 * silence are an OSRS recording's (rune-js-research, MOVEMENT.md "Draynor Manor stairs and doors"), the basement
 * stairs' 2004Scape's.
 */
describe('Draynor Manor, walked', () => {
    const HALL = { x: 3108, y: 3356 };
    const PANELLED_DOOR = 11470;
    const PANELLED_DOOR_OPEN = 11471;
    const WHISTLE_DOOR = 22;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let me: ServerPlayer;

    const at = (): string => `${me.position.x},${me.position.y},${me.position.level}`;

    /** Clicks an option on the loc with this id on this tile, and advances until `done` (at most `maxTicks`). */
    const use = async (id: number, x: number, y: number, option: string, done: () => boolean, maxTicks = 20): Promise<void> => {
        const loc = (await player.look(12)).entities.find(
            entity => entity.type === 'object' && entity.id === id && entity.at.x === x && entity.at.y === y,
        );
        if (!loc) {
            throw new Error(`no loc ${id} at ${x},${y} in view from ${at()}`);
        }
        trail.length = 0;
        trail.push({ tick: time.tick, at: at() });
        await player.click(loc.ref, option);
        for (let tick = 0; tick < maxTicks && !done(); tick++) {
            await time.advance(1);
            trail.push({ tick: time.tick, at: at() });
        }
        await time.advance(1);
    };

    /** Where the player stood each tick of the last `use`. */
    const trail: { tick: number; at: string }[] = [];

    /** The ticks from the player's last step to their arrival at `landing`, from the last `use`. */
    const ticksFromLastStepTo = (landing: string): number => {
        const arrived = trail.findIndex(entry => entry.at === landing);
        let lastStep = arrived - 1;
        while (lastStep > 0 && trail[lastStep].at === trail[lastStep - 1].at) {
            lastStep--;
        }
        return trail[arrived].tick - trail[lastStep].tick;
    };
    const arrivedAt = (where: string) => () => at() === where;

    /** Walks to a tile, as a player walks up to a loc the camera does not yet show. */
    const walk = async (x: number, y: number, maxTicks = 15): Promise<void> => {
        await player.walkTo(x, y);
        for (let tick = 0; tick < maxTicks && (me.position.x !== x || me.position.y !== y); tick++) {
            await time.advance(1);
        }
        await time.advance(1);
    };

    const openLeaf = (x: number, y: number, level: number) =>
        scene.world.findObjectAtLocation(me, PANELLED_DOOR_OPEN, new Position(x, y, level)).object;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        scene.placePlayer({ at: HALL });
        ({ player, time } = await scene.begin());
        me = scene.world.findPlayer(scene.username)!;
        await time.advance(2);
    }, 120_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens the hall’s panelled door: the leaf one tile south, turned clockwise', async () => {
        await use(PANELLED_DOOR, 3109, 3358, 'Open', () => openLeaf(3109, 3357, 0) !== null);
        const leaf = openLeaf(3109, 3357, 0);
        expect(leaf).not.toBeNull();
        expect(leaf!.orientation).toBe(0);
    }, 60_000);

    it('climbs the main staircase from its foot to the landing above, without a word', async () => {
        await use(11498, 3108, 3362, 'Climb-up', arrivedAt('3109,3366,1'));
        expect(at()).toBe('3109,3366,1');
        // Two ticks after the last step, as the recording climbs it
        expect(ticksFromLastStepTo('3109,3366,1')).toBe(2);
        expect((await player.look(0)).chat.some(line => line.text.startsWith('You climb'))).toBe(false);
    }, 60_000);

    it('climbs the spiral staircase to the top floor, a tick sooner', async () => {
        // Near enough for the camera, and far enough that the climb is walked to, as the recording's was
        await walk(3107, 3365);
        await use(11511, 3104, 3362, 'Climb-up', arrivedAt('3105,3364,2'));
        expect(at()).toBe('3105,3364,2');
        // One tick after the last step: the spiral up waits no arrive delay of its own
        expect(ticksFromLastStepTo('3105,3364,2')).toBe(1);
    }, 60_000);

    it('walks through the whistle door and back', async () => {
        await use(WHISTLE_DOOR, 3106, 3361, 'Open', arrivedAt('3106,3361,2'));
        expect(at()).toBe('3106,3361,2');
        // Swung, the door is an invisible wall and an open leaf for three ticks; then it stands shut again
        await time.advance(4);
        await use(WHISTLE_DOOR, 3106, 3361, 'Open', arrivedAt('3106,3362,2'));
        expect(at()).toBe('3106,3362,2');
    }, 60_000);

    it("opens Professor Oddenstein's door and walks into his room", async () => {
        await use(PANELLED_DOOR, 3108, 3364, 'Open', () => openLeaf(3107, 3364, 2) !== null);
        const leaf = openLeaf(3107, 3364, 2);
        expect(leaf).not.toBeNull();
        expect(leaf!.orientation).toBe(1);
        await player.walkTo(3110, 3364);
        for (let tick = 0; tick < 12 && at() !== '3110,3364,2'; tick++) {
            await time.advance(1);
        }
        expect(at()).toBe('3110,3364,2');
    }, 60_000);

    it('goes back down the spiral and the main staircase to the hall', async () => {
        await walk(3106, 3364);
        await use(9584, 3105, 3363, 'Climb-down', arrivedAt('3106,3363,1'));
        expect(at()).toBe('3106,3363,1');
        await walk(3108, 3367);
        await use(11499, 3108, 3364, 'Climb-down', arrivedAt('3108,3361,0'));
        expect(at()).toBe('3108,3361,0');
    }, 120_000);

    it("opens the north door off the hall, walks round to the vampire's basement stairs, down and back up", async () => {
        await use(PANELLED_DOOR, 3106, 3368, 'Open', () => openLeaf(3106, 3369, 0) !== null);
        expect(openLeaf(3106, 3369, 0)).not.toBeNull();
        // Along the north corridor and down to the stairs' room, which opens off it, not off the hall
        await walk(3118, 3358, 30);
        expect(at()).toBe('3118,3358,0');
        await use(2616, 3115, 3357, 'Walk-Down', arrivedAt('3077,9771,0'));
        expect(at()).toBe('3077,9771,0');
        // Two ticks after the last step, as 2004Scape's cryptstairsdown waits the arrive delay
        expect(ticksFromLastStepTo('3077,9771,0')).toBe(2);
        const up = (await player.look(8)).entities.find(entity => entity.type === 'object' && entity.id === 2617)!;
        await use(2617, 3077, 9768, up.options[0], arrivedAt('3115,3356,0'));
        expect(at()).toBe('3115,3356,0');
        expect(ticksFromLastStepTo('3115,3356,0')).toBe(2);
        expect((await player.look(0)).chat.some(line => line.text.startsWith('You climb'))).toBe(false);
    }, 120_000);
});
