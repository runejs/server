import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { type Favour, favourOf } from '@plugins/npcs/draynor/wise-old-man/favours';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Hands, handsOf } from './util/hands';

/**
 * The one bed in the Wise Old Man's house, and two whom he has asked to rid him of what is under it: each has to do it, one after the other, and nobody's logout in the middle
 * leaves the thing there, or the favour done.
 */
describe("the thing under the Wise Old Man's bed, for two", () => {
    const BED = 'rs:bed';
    const THING = 'rs:thing_under_the_bed';
    const FIRST_STANDS = new Position(3089, 3254, 1);
    const SECOND_STANDS = new Position(3089, 3255, 1);
    const FIGHTER = { attack: 60, strength: 60, hitpoints: 60 };
    const ASKED: Favour = { kind: 'monster' };
    const DONE: Favour = { kind: 'monster', isBeaten: true };
    /** The two minutes it stays, and a little. */
    const STAYS = 206;

    let scene: Scene;
    let time: Lockstep;
    let first: Hands;
    let second: Hands;

    const underTheBed = (): Npc | undefined =>
        scene.world.findNearbyNpcs(FIRST_STANDS, 6).find(({ key, position }) => [BED, THING].includes(key) && position.level === 1);
    const until = async (isSo: () => boolean, ticks: number): Promise<number> => {
        for (let tick = 0; tick < ticks; tick++) {
            if (isSo()) {
                return tick;
            }
            await time.advance(1);
        }
        throw new Error(`Not so in ${ticks} ticks; there is ${underTheBed()?.key ?? 'nothing'}.`);
    };
    const asks = (...players: Player[]): void => {
        players.forEach(player => (player.savedMetadata.wiseOldMansFavour = { ...ASKED }));
    };
    const favours = (): unknown[] => [favourOf(first.self()), favourOf(second.self())];

    /** Well before its two minutes are over; the bed is there again in the tick in which it has gone. */
    const isBeatenBy = async (whose: Hands): Promise<void> => {
        const fought = underTheBed()!;
        await until(() => !fought.exists, 150);
        expect(favourOf(whose.self())).toEqual(DONE);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 608 });
        scene.placePlayer({ at: { x: FIRST_STANDS.x, y: FIRST_STANDS.y, level: 1 }, skills: FIGHTER });
        scene.placeSecondPlayer({ at: { x: SECOND_STANDS.x, y: SECOND_STANDS.y, level: 1 }, skills: FIGHTER });
        await scene.world.spawnNpc(BED, new Position(3087, 3254, 1), 'SOUTH');
        const begun = await scene.begin();
        time = begun.time;
        first = handsOf(scene, begun.player, time);
        second = handsOf(scene, begun.second!, time, { username: scene.secondUsername, client: 1 });
        await time.advance(3);
    }, 240_000);

    beforeEach(async () => {
        await until(() => underTheBed()?.key === BED, STAYS);
        asks(first.self(), second.self());
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('is beaten by the one who beats it alone, and comes again for the other', async () => {
        await first.starts('Bed', 'Kick');
        await until(() => underTheBed()?.key === THING, 6);
        await first.starts('Thing under the bed', 'Attack');
        await isBeatenBy(first);
        expect(favours()).toEqual([DONE, ASKED]);
        await until(() => underTheBed()?.key === BED, 10);
        await second.starts('Bed', 'Kick');
        await until(() => underTheBed()?.key === THING, 6);
        await second.starts('Thing under the bed', 'Attack');
        await isBeatenBy(second);
        expect(favours()).toEqual([DONE, DONE]);
    }, 300_000);

    it('goes back under it when its fighter logs out, who has it to do still, and the other is not kept from it', async () => {
        first.self().settings.autoRetaliateEnabled = false;
        await first.starts('Bed', 'Kick');
        await until(() => underTheBed()?.key === THING, 6);
        first.self().logout();
        await until(() => underTheBed()?.key === BED, STAYS);
        await scene.login(time);
        expect(favours()).toEqual([ASKED, ASKED]);
        await second.starts('Bed', 'Kick');
        await until(() => underTheBed()?.key === THING, 6);
        await second.starts('Thing under the bed', 'Attack');
        await isBeatenBy(second);
        expect(favours()).toEqual([ASKED, DONE]);
    }, 400_000);
});
