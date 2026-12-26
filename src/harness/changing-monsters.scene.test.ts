import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Monsters that become others as they fight: Mort'ton's shadows, which rise as shades and sink back, and Canifis's people,
 * who are werewolves unless struck with Wolfbane.
 */
const AT = { x: 3222, y: 3218 };

describe('monsters that change', () => {
    let scene: Scene;
    let time: Lockstep;
    const me = () => scene.world.findPlayer(scene.username)!;
    const strike = (npc: Npc, damage: number) => queueHit(npc, { source: me(), damage, kind: 'hit', combatType: 'melee', delay: 0 });
    const animations = (seen: Observation[], npc: Npc) =>
        seen.filter(o => o.type === 'npc.animation' && o.index === npc.worldIndex).map(o => [o.tick, Number(o.animation)]);

    const start = async (weapon?: string) => {
        scene = await Scene.create({ seed: 797 });
        scene.placePlayer({
            at: AT,
            skills: { hitpoints: 99, defence: 99 },
            equipment: weapon ? { main_hand: { itemId: gameId(weapon), amount: 1 } } : {},
            settings: { autoRetaliateEnabled: false },
        });
        scene.removeNpcsInView(AT);
    };

    // Placed once the player is in: a shadow picks fights, and would have risen during the login
    const shadowAt = async (tilesAway: number) =>
        (await scene.world.spawnNpc('rs:loar_shadow', new Position(AT.x + tilesAway, AT.y, 0), 'WEST', 0, null, {
            respawn: false,
        })) as Npc;

    afterEach(async () => {
        await scene.destroy();
    });

    it('has a shadow rise as it reaches a player, strike three ticks on, and sink back when left alone', async () => {
        await start();
        ({ time } = await scene.begin());
        const shadow = await shadowAt(1);
        turnOn(shadow, me());
        const seen = (await time.advance(8)).observations;
        expect(shadow.key).toBe('rs:loar_shade');
        const [[rose, first], [struck, second]] = animations(seen, shadow);
        expect([first, second]).toEqual([1288, 1283]);
        expect(struck - rose).toBe(3);
        expect(maxHitpointsOf(shadow)).toBe(38);

        me().teleport(new Position(AT.x, AT.y + 40, 0));
        await time.advance(2);
        expect(shadow.key).toBe('rs:loar_shade');
        await time.advance(8);
        expect(shadow.key).toBe('rs:loar_shadow');
    }, 240_000);

    it('has a shadow struck from three tiles off rise the tick after, without a block, keeping the wound, and fight', async () => {
        await start();
        ({ time } = await scene.begin());
        const shadow = await shadowAt(3);
        strike(shadow, 5);
        const seen: Observation[] = [];
        while (hitpointsOf(shadow) === 38) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(shadow.key).toBe('rs:loar_shadow');
        seen.push(...(await time.advance(1)).observations);
        expect(shadow.key).toBe('rs:loar_shade');
        expect(hitpointsOf(shadow)).toBe(33);
        expect(animations(seen, shadow).map(([, id]) => id)).toEqual([1288]);
        expect(combatStateOf(shadow).target).toBe(me());
    }, 240_000);

    it('has who shoots at a shadow leave off as it rises, until they click on the shade', async () => {
        await start('rs:shortbow');
        const begun = await scene.begin();
        time = begun.time;
        me().equipment.set(equipmentIndex('quiver'), { itemId: gameId('rs:iron_arrow'), amount: 100 });
        me().skills.setLevel('hitpoints', 5000);
        const shadow = await shadowAt(4);
        const shots = (seen: Observation[]) => seen.filter(o => o.type === 'message.CreateProjectile').length;
        const ref = `npc:${shadow.worldIndex}`;
        // A shadow lies flat on the ground: from above, and once the client has drawn it
        const attack = async () => {
            for (let tries = 0; !(await begun.player.menuFor(ref).catch(() => null)) && tries < 5; tries++) await time.advance(1);
            await begun.player.click(ref, 'Attack');
        };

        await begun.player.camera('up', 45);
        await attack();
        const before: Observation[] = [];
        for (let tick = 0; tick < 20 && shadow.key === 'rs:loar_shadow'; tick++) before.push(...(await time.advance(1)).observations);
        expect(shadow.key).toBe('rs:loar_shade');
        expect(shots(before)).toBeGreaterThan(0);
        setHitpoints(shadow, 38);
        expect(shots((await time.advance(12)).observations)).toBe(0);

        await attack();
        expect(shots((await time.advance(8)).observations)).toBeGreaterThan(0);
    }, 240_000);

    it('has one struck from beyond its range stay risen a while before it sinks', async () => {
        await start();
        ({ time } = await scene.begin());
        const shadow = await shadowAt(6);
        strike(shadow, 5);
        await time.advance(3);
        expect(combatStateOf(shadow).target).toBeNull();
        expect(shadow.key).toBe('rs:loar_shade');
        await time.advance(5);
        expect(shadow.key).toBe('rs:loar_shadow');
    }, 240_000);

    it('has a shadow struck dead by one blow die as its shade', async () => {
        await start();
        ({ time } = await scene.begin());
        const shadow = await shadowAt(6);
        strike(shadow, 38);
        const seen = (await time.advance(6)).observations;
        expect(animations(seen, shadow).map(([, id]) => id)).toEqual([1287]);
        expect(shadow.exists).toBe(false);
    }, 240_000);

    it('has a citizen of Canifis turn into its werewolf when struck, and back after 500 ticks', async () => {
        await start('rs:rune_scimitar');
        const citizen = (await scene.spawnNpc('rs:man:1024', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        ({ time } = await scene.begin());
        expect(hitpointsOf(citizen)).toBe(60);
        strike(citizen, 7);
        const seen = (await time.advance(10)).observations;
        expect(citizen.key).toBe('rs:wolfman');
        expect([hitpointsOf(citizen), maxHitpointsOf(citizen)]).toEqual([93, 100]);
        expect(animations(seen, citizen).some(([, id]) => id === 1080)).toBe(true);
        me().skills.setLevel('hitpoints', 5000);
        await time.advance(485);
        expect(citizen.key).toBe('rs:wolfman');
        await time.advance(10);
        expect(citizen.key).toBe('rs:man:1024');
    }, 240_000);

    it('leaves one struck with Wolfbane as it is', async () => {
        await start('rs:wolfbane');
        const citizen = (await scene.spawnNpc('rs:man:1024', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        ({ time } = await scene.begin());
        strike(citizen, 7);
        await time.advance(5);
        expect(citizen.key).toBe('rs:man:1024');
        expect(hitpointsOf(citizen)).toBe(53);
    }, 240_000);

    it('has a Moss Guardian splash the player with each blow', async () => {
        await start();
        const guardian = (await scene.spawnNpc('rs:moss_giant:1681', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        ({ time } = await scene.begin());
        me().skills.setLevel('hitpoints', 5000);
        turnOn(guardian, me());
        const seen = (await time.advance(14)).observations;
        const blows = animations(seen, guardian).filter(([, id]) => id === 4658);
        const splashes = seen.filter(o => o.type === 'self.graphic' && o.id === 85);
        expect(blows.length).toBeGreaterThanOrEqual(2);
        expect(splashes).toHaveLength(blows.length);
    }, 240_000);
});
