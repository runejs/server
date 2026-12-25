import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { SILENT_NPC, expectSilent } from './util/silent-npc';

/**
 * "Nothing interesting happens." is said where the thing is, not where it was clicked: the player walks up first, and hears it a tick
 * after the last step, at a person as at a thing; at once when they stand there already; and "I can't reach that!" instead when there is no way
 * (OSRS recordings 331 t14611, 469 t5827, 1846 t9272; research/WORLD-RULES.md, WR-6). An item on an item is no walk, and answers at once.
 * On open ground in Falador's park.
 */
describe('a click that nothing answers', () => {
    const START = { x: 2965, y: 3374 };
    /** A rock whose Search nobody has written. */
    const ROCK = { id: 4883, x: 2964, y: 3379 };
    const PERSON = { x: 2967, y: 3379 };
    // The client can point at a player no more than three tiles off
    const DROPPED = { x: 2968, y: 3377 };
    const OTHER = { x: 2968, y: 3375 };
    const WALLED_ROCK = { id: 4883, x: 2965, y: 3384 };
    const WALLED_PERSON = { x: 2970, y: 3384 };
    const TREE = 1276;
    const NOTHING = 'Nothing interesting happens.';
    const CANT_REACH = "I can't reach that!";

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let self: Player;
    let said: { line: string; tick: number }[];
    let lastStep: number;
    /** The tick after which the click was heard: the player's next turn is the first that can answer it. */
    let heard: number;

    const put = (objectId: number, x: number, y: number): void => {
        scene.world.globalInstance.spawnGameObject({ objectId, x, y, level: 0, type: 10, orientation: 0 } as LandscapeObject);
    };
    const wallIn = ({ x, y }: { x: number; y: number }): void => {
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                if (dx || dy) {
                    put(TREE, x + dx, y + dy);
                }
            }
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 611 });
        expectSilent();
        scene.placePlayer({ at: START, inventory: [gameId('rs:pot'), gameId('rs:bucket')] });
        scene.placeSecondPlayer({ at: OTHER });
        scene.removeNpcsInView(START);
        put(ROCK.id, ROCK.x, ROCK.y);
        put(WALLED_ROCK.id, WALLED_ROCK.x, WALLED_ROCK.y);
        wallIn(WALLED_ROCK);
        wallIn(WALLED_PERSON);
        await scene.spawnNpc(SILENT_NPC, PERSON);
        await scene.spawnNpc(SILENT_NPC, WALLED_PERSON);
        const begun = await scene.begin();
        ({ player, time } = begun);
        self = scene.world.findPlayer(scene.username)!;
        scene.world.globalInstance.spawnWorldItem({ itemId: gameId('rs:pot'), amount: 1 }, new Position(DROPPED.x, DROPPED.y, 0), {
            owner: self,
        });
        self.walkingQueue.movementEvent.subscribe(() => (lastStep = self.tickQueue.currentTick));
        const interact = self.interact.bind(self);
        self.interact = request => {
            heard = self.tickQueue.currentTick;
            interact(request);
        };
        const send = self.sendMessage.bind(self) as (...args: unknown[]) => Promise<boolean>;
        self.sendMessage = ((line: string, ...rest: unknown[]) => {
            said.push({ line, tick: self.tickQueue.currentTick });
            return send(line, ...rest);
        }) as typeof self.sendMessage;
        await player.openTab(3);
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const refAt = async (type: string, at: { x: number; y: number }): Promise<string> => {
        const { entities, groundItems } = await player.look(20);
        const seen = [...entities, ...groundItems].find(entity => entity.type === type && entity.at.x === at.x && entity.at.y === at.y);
        if (!seen) {
            throw new Error(`No ${type} at ${at.x},${at.y}`);
        }
        return seen.ref;
    };
    const use = async (ref: string): Promise<void> => {
        await player.click('item:0', 'Use');
        await player.click(ref);
    };
    const stand = async ({ x, y }: { x: number; y: number }): Promise<void> => {
        self.teleport(new Position(x, y, 0));
        await time.advance(4);
        said = [];
        lastStep = Number.NEGATIVE_INFINITY;
    };

    /** Each kind: what is clicked, and a tile beside it. */
    const kinds: [string, { x: number; y: number }, () => Promise<void>][] = [
        ["an object's option", ROCK, async () => void (await player.click(await refAt('object', ROCK), 'Search'))],
        ['an item on an object', ROCK, async () => use(await refAt('object', ROCK))],
        ["a person's option", PERSON, async () => void (await player.click(await refAt('npc', PERSON), 'Talk-to'))],
        ['an item on a person', PERSON, async () => use(await refAt('npc', PERSON))],
        ['an item on another player', OTHER, async () => use(await refAt('player', OTHER))],
        ['an item on one that lies on the ground', DROPPED, async () => use(await refAt('ground', DROPPED))],
    ];

    it.each(kinds)('%s: a tick after the last step, beside it', async (_, at, act) => {
        await stand(START);
        await act();
        await time.advance(12);
        expect(said.map(({ line }) => line)).toEqual([NOTHING]);
        expect(said[0].tick - lastStep).toBe(1);
        expect(Math.max(Math.abs(self.position.x - at.x), Math.abs(self.position.y - at.y))).toBeLessThanOrEqual(1);
    });

    it.each(kinds)('%s: at once in place, without a step', async (_, at, act) => {
        // What lies on the floor is used from its own tile, all else from beside it (taken-from-a-table: reachesGroundItem)
        await stand(at === DROPPED ? at : { x: at.x, y: at.y - 1 });
        await act();
        await time.advance(4);
        expect(said.map(({ line }) => line)).toEqual([NOTHING]);
        expect(said[0].tick - heard).toBe(1);
        expect(lastStep).toBe(Number.NEGATIVE_INFINITY);
    });

    it.each([
        ['a thing', 'object', WALLED_ROCK, 'Search'],
        ['a person', 'npc', WALLED_PERSON, 'Talk-to'],
    ])('%s with no way to it is only not reached', async (_, type, at, option) => {
        await stand({ x: at.x, y: 3380 });
        await player.click(await refAt(type, at), option);
        await time.advance(15);
        expect(said.map(({ line }) => line)).toEqual([CANT_REACH]);
    });

    it('is not said to one who turns away before they are there', async () => {
        await stand(START);
        await player.click(await refAt('object', ROCK), 'Search');
        await time.advance(1);
        await player.walkTo(START.x + 1, START.y);
        await time.advance(12);
        expect(said).toEqual([]);
    });

    it('is not said of one who has gone meanwhile', async () => {
        await stand(START);
        const person = scene.world.npcList.find(npc => npc?.position.x === PERSON.x && npc.position.y === PERSON.y)!;
        await player.click(await refAt('npc', PERSON), 'Talk-to');
        await time.advance(1);
        scene.world.deregisterNpc(person);
        await time.advance(10);
        expect(said).toEqual([]);
    });

    it('is said at once of an item on an item', async () => {
        await stand(START);
        await player.click('item:0', 'Use');
        await player.click('item:1');
        await time.advance(2);
        expect(said.map(({ line }) => line)).toEqual([NOTHING]);
    });
});
