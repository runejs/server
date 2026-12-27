import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { openArena } from '@engine/world/arena';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { mayAttackNpc } from '@plugins/combat/core/npc-rules';
import { caveRunOf } from '@plugins/minigames/tzhaar/fight-cave.plugin';
import { followerOf, letFollow, partWith } from '@plugins/npcs/followers/followers';
import { giveHouse } from '@plugins/skills/construction/owned-house';
import { arriveHome } from '@plugins/skills/construction/visits';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { quester } from './util/quester';

/**
 * Where a cat at heel may be in the way, and is not: somebody else's, monsters, a house, the Fight Cave, a cutscene; and one's own death.
 */
describe('a cat at heel, about the world', () => {
    const CAT = 'rs:cat';
    const HOME = { x: 3222, y: 3218 };
    const MOUTH = 9356;
    const BY_THE_MOUTH = { x: 2438, y: 5168 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const cat = (): Npc => followerOf(q.me())!;
    const other = (): Player => scene.world.findPlayer(scene.secondUsername)!;
    const isAtHeel = (): boolean =>
        cat().exists && cat().instance === q.me().instance && cat().position.distanceBetween(q.me().position) < 3;
    /** The cats that are in the world, wherever they are. */
    const cats = (): number => scene.world.npcList.filter(npc => npc?.exists && npc.key === CAT).length;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 768 });
        scene.placePlayer({ at: HOME, skills: { hitpoints: 50 }, settings: { autoRetaliateEnabled: false } });
        scene.placeSecondPlayer({ at: { x: HOME.x + 2, y: HOME.y } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await letFollow(q.me(), CAT);
        await time.advance(3);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it("leaves another's alone, and is left alone", async () => {
        const theirs = (await letFollow(other(), 'rs:cat:769'))!;
        await time.advance(3);
        await clickInView(player, time, `npc:${theirs.worldIndex}`, 'Pick-up');
        expect((await q.told(6)).join(' ')).toContain("isn't yours");
        expect([followerOf(other()), theirs.exists, isAtHeel()]).toEqual([theirs, true, true]);
        for (const npc of [theirs, cat()]) {
            expect(mayAttackNpc(q.me(), npc)).toBe(false);
        }
        // Each goes with its own
        other().teleport(new Position(3164, 3486, 0));
        await time.advance(4);
        expect(followerOf(other())!.position.distanceBetween(other().position)).toBeLessThan(3);
        expect(isAtHeel()).toBe(true);
    }, 200_000);

    it('keeps no monster off its tile', async () => {
        const { x, y, level } = cat().position;
        const rat = await scene.world.spawnNpc('rs:rat', new Position(x + 1, y, level), 'SOUTH', 0, null, { respawn: false });
        expect(rat.pathfinding.canStep(rat.position, cat().position)).toBe(rat.pathfinding.canMoveTo(rat.position, cat().position));
        rat.despawn();
    }, 60_000);

    it('comes along into a house and out of it, one and the same', async () => {
        giveHouse(q.me());
        arriveHome(q.me(), false);
        await time.advance(6);
        expect(q.me().instance).not.toBe(scene.world.globalInstance);
        expect([isAtHeel(), cats()]).toEqual([true, 1]);
        q.me().arena!.close();
        await time.advance(6);
        expect([q.me().instance === scene.world.globalInstance, isAtHeel(), cats()]).toEqual([true, true, 1]);
    }, 200_000);

    it('has no place in a cutscene, and is there when it is over', async () => {
        const hold = q.me().lock.hold('cutscene');
        const stood = cat();
        q.me().teleport(new Position(3208, 3220, 2));
        await time.advance(5);
        expect([cat() === stood, stood.exists, stood.position.level]).toEqual([true, true, 0]);
        hold.release();
        await time.advance(5);
        expect([isAtHeel(), cat().position.level, cats()]).toEqual([true, 2, 1]);
    }, 120_000);

    it('is none of the monsters of the Fight Cave: the next wave comes', async () => {
        await q.goTo(BY_THE_MOUTH);
        const mouth = (await player.look(6)).entities.find(({ type, id }) => type === 'object' && id === MOUTH)!;
        await clickInView(player, time, mouth.ref, 'Enter');
        await q.until(() => (caveRunOf(q.me())?.wave ?? 0) === 1, 40);
        const { arena } = caveRunOf(q.me())!;
        expect(isAtHeel()).toBe(true);
        for (const npc of scene.world.npcList.filter(each => each?.exists && each.instance === arena.instance && each !== cat())) {
            dealDamage(npc, { damage: 1_000, source: q.me() });
        }
        await q.until(() => caveRunOf(q.me())?.wave === 2, 20);
        expect(caveRunOf(q.me())?.wave).toBe(2);
        arena.close();
        await time.advance(5);
        expect([isAtHeel(), cats()]).toEqual([true, 1]);
    }, 300_000);

    it('is not alone in following: a clockwork cat does, let go and picked up again', async () => {
        await q.goTo(HOME);
        const alive = cat();
        q.give({ 'rs:toy_cat': 1 });
        await q.clicksItem('rs:toy_cat', 'Release');
        expect(await q.told(3)).toContain('You already have a follower.');
        expect([q.held('rs:toy_cat'), cat() === alive]).toEqual([1, true]);

        partWith(q.me());
        await q.clicksItem('rs:toy_cat', 'Release');
        await time.advance(3);
        expect([q.held('rs:toy_cat'), cat().key, isAtHeel()]).toEqual([0, 'rs:clockwork_cat', true]);
        await scene.relog(time);
        await time.advance(5);
        expect([cat().key, isAtHeel()]).toEqual(['rs:clockwork_cat', true]);
        await clickInView(player, time, `npc:${cat().worldIndex}`, 'Pick-up');
        await time.advance(4);
        expect([q.held('rs:toy_cat'), followerOf(q.me())]).toEqual([1, undefined]);
        await letFollow(q.me(), CAT);
        await time.advance(3);
    }, 200_000);

    it('stays with one whose death costs nothing, as in a duel', async () => {
        await q.goTo(HOME);
        // A private arena, whose own rule makes a death there free
        openArena(q.me(), { around: q.me().position.copy() });
        await time.advance(3);
        dealDamage(q.me(), { damage: 50, atOnce: true });
        await time.advance(15);
        expect([q.me().arena, q.me().skills.getLevel('hitpoints')]).toEqual([null, 50]);
        expect([!!followerOf(q.me()), isAtHeel(), cats()]).toEqual([true, true, 1]);
    }, 120_000);

    it('is lost with its player’s death', async () => {
        await q.goTo(HOME);
        dealDamage(q.me(), { damage: 50, atOnce: true });
        await time.advance(15);
        expect([followerOf(q.me()), cats()]).toEqual([undefined, 0]);
        expect(q.me().inventory.has(gameId('rs:pet_cat'))).toBe(false);
        await scene.relog(time);
        await time.advance(5);
        expect(followerOf(q.me())).toBeUndefined();
    }, 200_000);
});
