import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A player who walks away from a fight is not turned round by auto-retaliate: struck while tiles of their walk are
 * still ahead they walk on, and struck once standing they hit back. OSRS recording (cap3329, auto-retaliate on): hit on
 * the run at t6018 and t6022, they ran on; hit standing at t6028, they struck back at t6029. Hit on the very tick of
 * the last step, as six times in that recording, they did not answer that hit. Lost City 377's auto_retaliate.rs2
 * agrees (`busy2 = false`), for NPCs and players alike. One held where they stand loses the walk, and whatever they were
 * walking to but a fight, and hits back.
 */

const HEALTHY = { attack: 60, strength: 60, defence: 60, hitpoints: 99 };
const SETTINGS = { autoRetaliateEnabled: true, runEnabled: false };

/** Walks the player with one click, and leaves them with only so many tiles still to go. */
const walkUntil = async (me: Player, player: PlayerChannel, time: Lockstep, to: { x: number; y: number }, left: number): Promise<void> => {
    await player.walkTo(to.x, to.y);
    for (let tick = 0; tick < 20 && (!me.walkingQueue.moving() || Math.abs(to.x - me.position.x) > left); tick++) {
        await time.advance(1);
    }
    expect([me.position.x, me.position.y]).toEqual([to.x - left, to.y]);
};

const standAt = async (me: Player, time: Lockstep, at: { x: number; y: number }): Promise<void> => {
    me.interaction.cancel();
    me.teleport(new Position(at.x, at.y, 0));
    await time.advance(3);
};

describe('a player struck by an NPC', () => {
    // The field north-east of Lumbridge
    const FROM = { x: 3246, y: 3284 };
    const TO = { x: 3254, y: 3284 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let me: Player;
    let goblin: Npc;

    const fightsBack = () => scene.truth().player.combat.target !== null;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71 });
        scene.placePlayer({ at: FROM, skills: HEALTHY, settings: SETTINGS });
        ({ player, time } = await scene.begin());
        me = scene.world.findPlayer(scene.username)!;
    }, 240_000);

    beforeEach(async () => {
        goblin = await scene.world.spawnNpc('rs:goblin', new Position(3250, 3286, 0), 'SOUTH', 0, null, { respawn: false });
        await standAt(me, time, FROM);
    });

    afterEach(() => {
        me.interaction.cancel();
        scene.world.deregisterNpc(goblin);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('walks on when hit with tiles still ahead, to where they clicked', async () => {
        await walkUntil(me, player, time, TO, 5);
        dealDamage(me, { damage: 1, source: goblin });
        await time.advance(1);
        expect(me.skills.getLevel('hitpoints')).toBeLessThan(99);
        expect(fightsBack()).toBe(false);
        await time.advance(5);
        expect([me.position.x, me.position.y]).toEqual([TO.x, TO.y]);
        expect(fightsBack()).toBe(false);
    });

    it('does not answer a hit on the tick of the last step, and answers one on the tick after', async () => {
        await walkUntil(me, player, time, TO, 1);
        dealDamage(me, { damage: 1, source: goblin });
        await time.advance(1);
        expect([me.position.x, me.position.y]).toEqual([TO.x, TO.y]);
        expect(fightsBack()).toBe(false);

        dealDamage(me, { damage: 1, source: goblin });
        await time.advance(1);
        expect(fightsBack()).toBe(true);
    });

    it('hits back when held where they stand, whatever walk they had begun, at whoever is within reach', async () => {
        const beside = await scene.world.spawnNpc('rs:goblin', new Position(TO.x - 5, TO.y + 1, 0), 'SOUTH', 0, null, { respawn: false });
        await walkUntil(me, player, time, TO, 5);
        me.freeze(5);
        dealDamage(me, { damage: 1, source: beside });
        await time.advance(1);
        expect([me.position.x, me.position.y]).toEqual([TO.x - 5, TO.y]);
        expect(fightsBack()).toBe(true);
        scene.world.deregisterNpc(beside);
    });

    it('does not take up a walk again once free of what held them', async () => {
        await walkUntil(me, player, time, TO, 5);
        me.freeze(3);
        await time.advance(10);
        expect(me.isFrozen()).toBe(false);
        expect([me.position.x, me.position.y]).toEqual([TO.x - 5, TO.y]);
    });

    it('is told why, every tick, when they attack someone out of reach while held, and goes for them once free', async () => {
        await standAt(me, time, { x: 3248, y: 3286 });
        const said = async () => (await player.look(1)).chat.map(line => line.text);
        const ref = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.index === goblin.worldIndex)!.ref;
        me.freeze(6);
        await player.click(ref, 'Attack');
        await time.advance(3);
        const lines = (await said()).slice(-2);
        expect(lines).toEqual(['A magical force stops you from moving.', 'A magical force stops you from moving.']);
        expect([me.position.x, me.position.y]).toEqual([3248, 3286]);
        expect(fightsBack()).toBe(true);
        await time.advance(8);
        expect(me.isFrozen()).toBe(false);
        expect(me.position.x).toBeGreaterThan(3248);
    });

    it('is told of an item out of reach as on film: as they are held on the way to it, and at a click while held', async () => {
        const HELD = 'A magical force stops you from moving.';
        const CANNOT = "I can't reach that!";
        // Near enough for the client to point at
        const BONES_AT = { x: FROM.x + 3, y: FROM.y };
        const bones = me.instance.spawnWorldItem(gameId('rs:bones'), new Position(BONES_AT.x, BONES_AT.y, 0));
        const lines = async () => (await player.look(1)).chat.map(line => line.text).filter(text => text === HELD || text === CANNOT);
        const take = async () => {
            const item = (await player.look(12)).groundItems.find(({ at }) => at.x === BONES_AT.x && at.y === BONES_AT.y)!;
            await player.click(item.ref, 'Take');
        };
        await time.advance(2);
        const before = (await lines()).length;

        await take();
        await time.advance(2);
        me.freeze(6);
        const heldAt = [me.position.x, me.position.y];
        expect(heldAt).toEqual([FROM.x + 1, FROM.y]);
        await time.advance(2);
        expect((await lines()).slice(before)).toEqual([CANNOT]);

        await take();
        await time.advance(2);
        expect((await lines()).slice(before)).toEqual([CANNOT, HELD, CANNOT]);
        await time.advance(8);
        expect(me.isFrozen()).toBe(false);
        expect([me.position.x, me.position.y]).toEqual(heldAt);
        me.instance.despawnWorldItem(bones);
    });

    it('goes on with a chase it cut short once free, but not with a walk away from one', async () => {
        const goblinRef = async () =>
            (await player.look(8)).entities.find(entity => entity.type === 'npc' && entity.index === goblin.worldIndex)!.ref;
        // Kept where it is, for the chase to have a way to go
        goblin.freeze(100);
        setHitpoints(goblin, 1000);
        const start = async () => {
            await standAt(me, time, FROM);
            await player.click(await goblinRef(), 'Attack');
            await time.advance(2);
            expect(fightsBack()).toBe(true);
            expect(me.position.x).toBeGreaterThan(FROM.x);
        };

        await start();
        me.freeze(4);
        const heldAt = me.position.x;
        await time.advance(3);
        expect(me.position.x).toBe(heldAt);
        await time.advance(6);
        expect(me.position.x).toBeGreaterThan(heldAt);

        await start();
        await player.walkTo(FROM.x - 4, FROM.y);
        await time.advance(2);
        me.freeze(4);
        const stoodAt = [me.position.x, me.position.y];
        expect(stoodAt[0]).toBeGreaterThan(FROM.x - 4);
        await time.advance(10);
        expect(me.isFrozen()).toBe(false);
        expect([me.position.x, me.position.y]).toEqual(stoodAt);
        expect(fightsBack()).toBe(false);
    });

    it('gets away from an ogre that strikes them on the way, with one click', async () => {
        const ogre = await scene.world.spawnNpc('rs:ogre', new Position(3249, 3285, 0), 'SOUTH', 0, null, { respawn: false });
        const before = me.skills.getLevel('hitpoints');
        const struck = jest.spyOn(me.actionPipeline, 'call');
        await player.walkTo(TO.x, TO.y);
        const hitsOnTheWay = () => struck.mock.calls.filter(([type]) => type === 'combat_hit').length;
        let onTheWay = 0;
        for (let tick = 0; tick < 20 && me.position.x !== TO.x; tick++) {
            await time.advance(1);
            onTheWay = me.walkingQueue.moving() ? hitsOnTheWay() : onTheWay;
        }
        expect([me.position.x, me.position.y]).toEqual([TO.x, TO.y]);
        expect(onTheWay).toBeGreaterThan(0);

        // Standing still, they turn on it once it catches up
        for (let tick = 0; tick < 20 && !fightsBack(); tick++) {
            await time.advance(1);
        }
        expect(fightsBack()).toBe(true);
        expect(me.skills.getLevel('hitpoints')).toBeLessThanOrEqual(before);
        struck.mockRestore();
        scene.world.deregisterNpc(ogre);
    });
});

describe('a player struck by another in the Wilderness', () => {
    // Level two, north of Edgeville
    const FROM = { x: 3084, y: 3530 };
    const TO = { x: 3092, y: 3530 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let me: Player;
    let other: Player;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 72 });
        scene.placePlayer({ at: FROM, skills: HEALTHY, settings: SETTINGS });
        scene.placeSecondPlayer({ at: { x: 3088, y: 3532 }, skills: HEALTHY });
        ({ player, time } = await scene.begin());
        me = scene.world.findPlayer(scene.username)!;
        other = scene.world.findPlayer(scene.secondUsername)!;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('walks on when hit on the way and on the last step, and hits back once standing', async () => {
        await walkUntil(me, player, time, TO, 5);
        dealDamage(me, { damage: 1, source: other });
        await time.advance(4);
        expect(me.skills.getLevel('hitpoints')).toBeLessThan(99);
        expect([me.position.x, me.position.y]).toEqual([TO.x - 1, TO.y]);
        expect(scene.truth().player.combat.target).toBeNull();

        dealDamage(me, { damage: 1, source: other });
        await time.advance(1);
        expect([me.position.x, me.position.y]).toEqual([TO.x, TO.y]);
        expect(scene.truth().player.combat.target).toBeNull();

        dealDamage(me, { damage: 1, source: other });
        await time.advance(1);
        expect(scene.truth().player.combat.target).not.toBeNull();
    });
});
