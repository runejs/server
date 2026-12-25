import { gameId } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { bringEvent, eventWith } from '@plugins/random-events/core/events';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { leaveRoom } from './util/leave-room';

/**
 * The rooms that films of 2006 show several players in (plans/server/review/random-events.md, parts 7 and 8): one room with one cast, for as
 * long as anybody is in it, and to each player what they put down there.
 */
const FIELDS = [new Position(3222, 3218, 0), new Position(3230, 3226, 0)];

describe('a room of a random event with two players in it', () => {
    let scene: Scene;
    let second: PlayerChannel;
    let time: Lockstep;

    const both = (): Player[] => [scene.username, scene.secondUsername].map(name => scene.world.findPlayer(name)!);
    const inTheWorld = ({ instance }: Player): boolean => instance === scene.world.globalInstance;
    const petes = (): Npc[] => scene.world.npcList.filter(npc => npc?.exists && npc.scripted && npc.key === 'rs:prison_pete');

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2225 });
        scene.placePlayer({ at: FIELDS[0], skills: { hitpoints: 50 } });
        scene.placeSecondPlayer({ at: FIELDS[1], skills: { hitpoints: 50 } });
        const begun = await scene.begin();
        ({ time } = begun);
        second = begun.second!;
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is one room, until the last of them has left', async () => {
        const [one, other] = both();
        for (const each of [one, other]) {
            expect(bringEvent(each, 'prison pete')).toBe(true);
        }
        for (let tick = 0; tick < 14 && [one, other].some(inTheWorld); tick++) {
            await time.advance(1);
        }
        await time.advance(3);
        expect(inTheWorld(one)).toBe(false);
        expect(one.instance).toBe(other.instance);
        expect(petes()).toHaveLength(1);
        expect((await second.look(5)).entities.some(({ type, name }) => type === 'player' && name === one.displayName)).toBe(true);

        // Each has put something down
        for (const [each, amount] of [
            [one, 70],
            [other, 90],
        ] as const) {
            each.instance.spawnWorldItem({ itemId: gameId('rs:coins'), amount }, each.position.copy(), { owner: each, expires: 300 });
        }
        // Long enough for either to see the other's
        await time.advance(105);
        await leaveRoom(one, time);
        expect([inTheWorld(one), inTheWorld(other), petes().length]).toEqual([true, false, 1]);
        const lying = (at: Position): number[] =>
            scene.world.globalInstance
                .getTileModifications(at)
                .mods.worldItems.filter(({ itemId }) => itemId === gameId('rs:coins'))
                .map(({ amount }) => amount);
        expect(lying(FIELDS[0])).toEqual([70]);

        await leaveRoom(other, time);
        expect([inTheWorld(other), petes().length]).toEqual([true, 0]);
        expect(lying(FIELDS[1])).toEqual([90]);
        expect([one, other].map(each => eventWith(each))).toEqual([undefined, undefined]);
    }, 600_000);
});
