import { Position } from '@engine/world/position';
import type { Look, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Walking about Camelot the way a player does: clicking a gate, a door, a staircase or a ladder walks to where the
 * game had the player stand, uses it from there, and lands where 2004Scape's scripts put the player. Gates and
 * doors swing the way the game swings them, and walking through them afterwards goes where the click went.
 */
describe('walking about Camelot', () => {
    type Tile = { x: number; y: number };
    type Where = Tile & { level: number };

    const objectsAt = (look: Look, tiles: Tile[]): string[] =>
        look.entities
            .filter(e => e.type === 'object' && tiles.some(t => t.x === e.at.x && t.y === e.at.y))
            .map(e => `${e.id}@${e.at.x},${e.at.y}`)
            .sort();

    const where = async (player: PlayerChannel): Promise<Where> => {
        const { self } = await player.look(0);
        return { ...self.position, level: self.level };
    };

    /**
     * Clicks an object in view; false when it is not there to click.
     */
    const click = async (player: PlayerChannel, id: number, at: Tile, option: string): Promise<boolean> => {
        const entity = (await player.look(12)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === at.x && e.at.y === at.y);
        if (!entity) {
            return false;
        }
        await player.click(entity.ref, option);
        return true;
    };

    type Used = { stoodOn: Where | null; after: string[] };

    /**
     * Clicks an object and advances a tick at a time until the objects on the watched tiles change, which is when
     * it was used; answers where the player stood then and what the tiles hold now. Nothing stood on when the
     * object was not there to click or nothing changed.
     */
    const use = async (player: PlayerChannel, time: Lockstep, id: number, at: Tile, option: string, watched: Tile[]): Promise<Used> => {
        const before = objectsAt(await player.look(12), watched);
        if (!(await click(player, id, at, option))) {
            return { stoodOn: null, after: before };
        }
        for (let tick = 0; tick < 20; tick++) {
            await time.advance(1);
            const after = objectsAt(await player.look(12), watched);
            if (after.join(' ') !== before.join(' ')) {
                return { stoodOn: await where(player), after };
            }
        }
        return { stoodOn: null, after: before };
    };

    /**
     * Clicks a staircase or ladder and advances until the player is on another floor: where they stood the tick
     * before, and where they landed.
     */
    const climb = async (
        player: PlayerChannel,
        time: Lockstep,
        id: number,
        at: Tile,
        option: string,
    ): Promise<{ stoodOn: Where | null; landed: Where | null }> => {
        const start = await where(player);
        if (!(await click(player, id, at, option))) {
            return { stoodOn: null, landed: null };
        }
        let stoodOn = start;
        for (let tick = 0; tick < 20; tick++) {
            await time.advance(1);
            const now = await where(player);
            if (now.level !== start.level) {
                return { stoodOn, landed: now };
            }
            stoodOn = now;
        }
        return { stoodOn: null, landed: null };
    };

    describe('the main gate into the grounds', () => {
        // A wrought-iron double gate in the fence south of the castle; each leaf closes the north edge of its tile
        const LEFT = { id: 1557, x: 2757, y: 3482 };
        const RIGHT = { id: 1558, x: 2758, y: 3482 };
        const LEFT_OPEN = 1560;
        const RIGHT_OPEN = 1561;
        const GATE_TILES: Tile[] = [
            { x: 2757, y: 3482 },
            { x: 2758, y: 3482 },
            { x: 2757, y: 3483 },
            { x: 2758, y: 3483 },
            { x: 2757, y: 3484 },
            { x: 2758, y: 3484 },
        ];
        const CLOSED = [`${LEFT.id}@2757,3482`, `${RIGHT.id}@2758,3482`];
        // 2004Scape's open_double_doors_left: each leaf steps north and turns about its own hinge
        const OPEN = [`${LEFT_OPEN}@2757,3483`, `${RIGHT_OPEN}@2758,3483`];
        const INSIDE = { x: 2758, y: 3490 };

        let scene: Scene;
        let player: PlayerChannel;
        let time: Lockstep;

        let openedFromSouth: Used;
        let walkedThrough: Where;
        let closedFromNorth: Used;
        let openedFromNorth: Used;
        let closedByItself: string[];

        beforeAll(async () => {
            scene = await Scene.create({ seed: 21 });
            scene.placePlayer({ at: { x: 2755, y: 3478 } });
            ({ player, time } = await scene.begin());

            openedFromSouth = await use(player, time, LEFT.id, LEFT, 'Open', GATE_TILES);
            await player.walkTo(INSIDE.x, INSIDE.y);
            await time.advance(12);
            walkedThrough = await where(player);

            // The camera shows only a few tiles south of the player
            await player.walkTo(2758, 3486);
            await time.advance(6);
            closedFromNorth = await use(player, time, RIGHT_OPEN, { x: 2758, y: 3483 }, 'Close', GATE_TILES);
            openedFromNorth = await use(player, time, RIGHT.id, RIGHT, 'Open', GATE_TILES);

            // Left alone, the gate closes again, as every door the game opens does; watched from well inside the
            // grounds, eight tiles off, where the client still draws it
            await player.walkTo(INSIDE.x, INSIDE.y);
            await time.advance(500);
            closedByItself = objectsAt(await player.look(12), GATE_TILES);
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('is opened from the south standing in the gateway, not a tile short', () => {
            expect(openedFromSouth.stoodOn).toEqual({ x: 2757, y: 3482, level: 0 });
        });

        it('swings both leaves open about their own hinges', () => {
            expect(openedFromSouth.after).toEqual(OPEN);
        });

        it('lets the player walk through to where they clicked', () => {
            expect(walkedThrough).toEqual({ ...INSIDE, level: 0 });
        });

        it('closes both leaves from inside, from beside the open leaf', () => {
            expect(closedFromNorth.after).toEqual(CLOSED);
            expect(closedFromNorth.stoodOn).toEqual({ x: 2758, y: 3484, level: 0 });
        });

        it('opens from the north standing just across the gate, by either leaf', () => {
            expect(openedFromNorth.stoodOn).toEqual({ x: 2758, y: 3483, level: 0 });
            expect(openedFromNorth.after).toEqual(OPEN);
        });

        it('closes again by itself after five minutes, seen from across the grounds', () => {
            expect(closedByItself).toEqual(CLOSED);
        });
    });
    describe('inside the castle', () => {
        let scene: Scene;
        let player: PlayerChannel;
        let time: Lockstep;

        beforeAll(async () => {
            scene = await Scene.create({ seed: 22 });
            scene.placePlayer({ at: { x: 2750, y: 3493 } });
            ({ player, time } = await scene.begin());
        });

        afterAll(async () => {
            await scene.destroy();
        });

        const teleport = async (x: number, y: number, level = 0): Promise<void> => {
            scene.world.findPlayer(scene.username)!.teleport(new Position(x, y, level));
            await time.advance(3);
        };

        /**
         * The orthogonal steps around a tile that the server refuses, for comparing its walls before and after.
         */
        const refusedStepsAround = (centre: Tile, level: number, radius: number): string[] => {
            const pathfinding = scene.world.findPlayer(scene.username)!.pathfinding;
            const refused: string[] = [];
            for (let x = centre.x - radius; x <= centre.x + radius; x++) {
                for (let y = centre.y - radius; y <= centre.y + radius; y++) {
                    for (const [dx, dy] of [
                        [1, 0],
                        [0, 1],
                        [-1, 0],
                        [0, -1],
                    ]) {
                        if (!pathfinding.canMoveTo(new Position(x, y, level), new Position(x + dx, y + dy, level))) {
                            refused.push(`${x},${y}>${x + dx},${y + dy}`);
                        }
                    }
                }
            }
            return refused;
        };

        describe('the south-west tower room door', () => {
            // Closing the north edge of its tile; the room is to the south
            const DOOR = { id: 1533, x: 2750, y: 3495 };
            const DOOR_OPEN = 1534;
            const WATCHED = [DOOR, { x: 2750, y: 3496 }];
            // The two edges the door closes, shut and open; every other wall stays where it was
            const DOOR_EDGES = ['2750,3495>2750,3496', '2750,3496>2750,3495', '2750,3496>2751,3496', '2751,3496>2750,3496'];

            let opened: Used;
            let wallsMoved: string[];
            let walkedThrough: Where;

            beforeAll(async () => {
                await teleport(2750, 3493);
                const before = refusedStepsAround(DOOR, 0, 3).filter(step => !DOOR_EDGES.includes(step));
                opened = await use(player, time, DOOR.id, DOOR, 'Open', WATCHED);
                const after = refusedStepsAround(DOOR, 0, 3).filter(step => !DOOR_EDGES.includes(step));
                wallsMoved = [
                    ...before.filter(step => !after.includes(step)).map(step => `gone ${step}`),
                    ...after.filter(step => !before.includes(step)).map(step => `new ${step}`),
                ];
                await player.walkTo(2750, 3497);
                await time.advance(4);
                walkedThrough = await where(player);
            });

            it('is opened from inside standing in the doorway, not a tile short', () => {
                expect(opened.stoodOn).toEqual({ x: 2750, y: 3495, level: 0 });
            });

            it('swings open onto the tile beyond, as the game turns a door', () => {
                expect(opened.after).toEqual([`${DOOR_OPEN}@2750,3496`]);
            });

            it('leaves every other wall around it standing on the server', () => {
                expect(wallsMoved).toEqual([]);
            });

            it('lets the player walk through it', () => {
                expect(walkedThrough).toEqual({ x: 2750, y: 3497, level: 0 });
            });
        });

        describe('the great hall doors', () => {
            // A double door closing the north edge of its two tiles; the courtyard is to the south
            const LEFT = { id: 1516, x: 2757, y: 3503 };
            const RIGHT = { id: 1519, x: 2758, y: 3503 };
            const WATCHED = [LEFT, RIGHT, { x: 2757, y: 3504 }, { x: 2758, y: 3504 }];

            let opened: Used;
            let walkedIn: Where;

            beforeAll(async () => {
                await teleport(2758, 3499);
                opened = await use(player, time, RIGHT.id, RIGHT, 'Open', WATCHED);
                await player.walkTo(2758, 3506);
                await time.advance(6);
                walkedIn = await where(player);
            });

            it('is opened from the courtyard standing in the doorway', () => {
                expect(opened.stoodOn).toEqual({ x: 2758, y: 3503, level: 0 });
            });

            it('swings both leaves open about their own hinges', () => {
                expect(opened.after).toEqual(['1517@2757,3504', '1520@2758,3504']);
            });

            it('lets the player walk into the hall', () => {
                expect(walkedIn).toEqual({ x: 2758, y: 3506, level: 0 });
            });
        });

        describe('the first floor', () => {
            // The west tower room's door, closing the west edge of its tile; the room is to the west
            const DOOR = { id: 1533, x: 2752, y: 3494 };
            // The throne room's double door, closing the north edge of its two tiles; the room is to the north
            const LEFT = { id: 1516, x: 2761, y: 3505 };
            const RIGHT = { id: 1519, x: 2762, y: 3505 };

            let openedDoor: Used;
            let throughDoor: Where;
            let openedDoubleDoor: Used;
            let throughDoubleDoor: Where;

            beforeAll(async () => {
                await teleport(2749, 3493, 1);
                openedDoor = await use(player, time, DOOR.id, DOOR, 'Open', [DOOR, { x: 2751, y: 3494 }]);
                await player.walkTo(2753, 3494);
                await time.advance(4);
                throughDoor = await where(player);

                await teleport(2762, 3508, 1);
                openedDoubleDoor = await use(player, time, RIGHT.id, RIGHT, 'Open', [
                    LEFT,
                    RIGHT,
                    { x: 2761, y: 3506 },
                    { x: 2762, y: 3506 },
                ]);
                await player.walkTo(2762, 3504);
                await time.advance(6);
                throughDoubleDoor = await where(player);
            });

            it('opens the tower room door from inside, standing across its edge', () => {
                expect(openedDoor.stoodOn).toEqual({ x: 2751, y: 3494, level: 1 });
            });

            it('swings the tower room door into the room, as the game turns a door', () => {
                expect(openedDoor.after).toEqual(['1534@2751,3494']);
            });

            it('lets the player through the tower room door', () => {
                expect(throughDoor).toEqual({ x: 2753, y: 3494, level: 1 });
            });

            it('opens the throne room doors from inside, standing across the leaf clicked', () => {
                expect(openedDoubleDoor.stoodOn).toEqual({ x: 2762, y: 3506, level: 1 });
            });

            it('swings both throne room leaves open about their own hinges', () => {
                expect(openedDoubleDoor.after).toEqual(['1517@2761,3506', '1520@2762,3506']);
            });

            it('lets the player out through the throne room doors', () => {
                expect(throughDoubleDoor).toEqual({ x: 2762, y: 3504, level: 1 });
            });
        });

        describe('the west staircase', () => {
            // Two by three, climbed from its foot on the south side
            const STAIRS = { id: 1725, x: 2750, y: 3510 };
            let climbed: { stoodOn: Where | null; landed: Where | null };
            let lastStepOnGround: Tile | undefined;

            beforeAll(async () => {
                // Beside the staircase, east of it
                await teleport(2753, 3511);
                // The climb goes the tick the player reaches the foot, so the client never draws them standing
                // there: where they stepped is read from the server
                const steps: Tile[] = [];
                const watching = scene.world
                    .findPlayer(scene.username)!
                    .walkingQueue.movementEvent.subscribe(step => step.level === 0 && steps.push({ x: step.x, y: step.y }));
                climbed = await climb(player, time, STAIRS.id, STAIRS, 'Climb-up');
                watching.unsubscribe();
                lastStepOnGround = steps[steps.length - 1];
            });

            it('is climbed from its foot, not from its side', () => {
                expect(lastStepOnGround?.y).toBe(3509);
                expect([2750, 2751]).toContain(lastStepOnGround?.x);
            });

            it('lands on the first floor beyond its top', () => {
                expect(climbed.landed).toEqual({ x: 2750, y: 3513, level: 1 });
            });
        });

        describe('the south-west tower ladder', () => {
            const LADDER = { id: 1747, x: 2747, y: 3493 };
            let climbed: { stoodOn: Where | null; landed: Where | null };

            beforeAll(async () => {
                // North-east of the ladder, across the room, where the way to it passes its corner
                await teleport(2749, 3495);
                climbed = await climb(player, time, LADDER.id, LADDER, 'Climb-up');
            });

            it('is climbed from beside it, not from its corner', () => {
                expect(climbed.stoodOn).toEqual({ x: 2748, y: 3493, level: 0 });
            });

            it('lands straight above, on the first floor', () => {
                expect(climbed.landed).toEqual({ x: 2748, y: 3493, level: 1 });
            });
        });
    });
});
