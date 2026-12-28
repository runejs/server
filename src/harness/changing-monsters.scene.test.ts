import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, maxHitpointsOf, setHitpoints, underAttackBy } from '@plugins/combat/core/combat-state';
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
/** A shade's: how it rises, strikes and sinks, and the graphic on whoever it hurts. */
const RISES = 1288;
const STRIKES = 1283;
const SINKS = 1287;
const HURTS = 293;

describe('monsters that change', () => {
    let scene: Scene;
    let time: Lockstep;
    const me = () => scene.world.findPlayer(scene.username)!;
    const strike = (npc: Npc, damage: number) => queueHit(npc, { source: me(), damage, kind: 'hit', combatType: 'melee', delay: 0 });
    const animations = (seen: Observation[], npc: Npc) =>
        seen.filter(o => o.type === 'npc.animation' && o.index === npc.worldIndex).map(o => [o.tick, Number(o.animation)]);
    /** What was seen of it, in ticks from its rising (1288); the end of a movement as -1. */
    const sinceItRose = (seen: Observation[], npc: Npc): number[][] => {
        const told = animations(seen, npc);
        const rose = told.find(([, id]) => id === RISES)?.[0] ?? Number.NaN;
        return told.map(([tick, id]) => [tick - rose, id === 65535 ? -1 : id]);
    };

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

    it('has a shadow rise as it reaches a player, strike two ticks on unseen, and sink the tick after it is left alone', async () => {
        await start();
        ({ time } = await scene.begin());
        me().skills.setLevel('hitpoints', 5000);
        const shadow = await shadowAt(1);
        turnOn(shadow, me());
        const seen = (await time.advance(8)).observations;
        expect(shadow.key).toBe('rs:loar_shade');
        // Recorded (1846 t7259 to t7265): the blow of the second tick is heard, but the end of the rising is what is seen of it
        const told = sinceItRose(seen, shadow);
        expect(told.slice(0, 2)).toEqual([
            [0, RISES],
            [2, -1],
        ]);
        expect(told).toContainEqual([6, STRIKES]);
        const rose = animations(seen, shadow)[0][0];
        const heard = (type: string, sound: number) =>
            seen.filter(o => o.type === type && Number(o.soundId) === sound).map(o => Number(o.tick) - rose);
        expect(heard('message.PlaySoundAtPosition', 744)).toEqual([0]);
        expect(heard('message.PlaySound', 745)).toEqual([2, 6]);
        expect(maxHitpointsOf(shadow)).toBe(38);

        me().teleport(new Position(AT.x, AT.y + 40, 0));
        while (combatStateOf(shadow).target !== null) {
            expect(shadow.key).toBe('rs:loar_shade');
            await time.advance(1);
        }
        // Let go of in one tick, a shadow in the next: turned behind the first's update, and so seen in the second
        expect(shadow.key).toBe('rs:loar_shadow');
    }, 240_000);

    it('has a shadow set out after somebody three tiles off by itself, and not four', async () => {
        await start();
        ({ time } = await scene.begin());
        const far = await shadowAt(4);
        await time.advance(5);
        expect(far.key).toBe('rs:loar_shadow');
        expect(combatStateOf(far).target).toBeNull();
        far.kill(false);
        const near = await shadowAt(3);
        await time.advance(5);
        expect(near.key).toBe('rs:loar_shade');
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
        expect(animations(seen, shadow).map(([, id]) => id)).toEqual([RISES]);
        expect(combatStateOf(shadow).target).toBe(me());
        // It stands still until it is up, two ticks on, and then comes
        const from = shadow.position.copy();
        await time.advance(1);
        expect(shadow.position.equals(from)).toBe(true);
        await time.advance(1);
        expect(shadow.position.equals(from)).toBe(false);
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

    it('has one struck from beyond its range rise, and sink as soon as it is up, the Loar keeping its wound', async () => {
        await start();
        ({ time } = await scene.begin());
        const shadow = await shadowAt(6);
        strike(shadow, 5);
        const seen: Observation[] = [];
        while (shadow.key === 'rs:loar_shadow') {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(combatStateOf(shadow).target).toBeNull();
        seen.push(...(await time.advance(1)).observations);
        expect(shadow.key).toBe('rs:loar_shade');
        seen.push(...(await time.advance(1)).observations);
        expect(shadow.key).toBe('rs:loar_shadow');
        expect(hitpointsOf(shadow)).toBe(33);
        expect(sinceItRose(seen, shadow)).toEqual([
            [0, RISES],
            [2, -1],
        ]);
    }, 240_000);

    it.each([
        ['as it rises', 1],
        ['the tick before it is up', 2],
        ['in the tick it is up', 3],
    ])(
        'has one struck dead %s fall when it is up, without sinking',
        async (_, after) => {
            await start();
            ({ time } = await scene.begin());
            const shadow = await shadowAt(3);
            strike(shadow, 5);
            const seen: Observation[] = [];
            while (hitpointsOf(shadow) === 38) {
                seen.push(...(await time.advance(1)).observations);
            }
            queueHit(shadow, { source: me(), damage: 33, kind: 'hit', combatType: 'melee', delay: after - 1 });
            let gone = 0;
            for (let tick = 1; tick < 12 && !gone; tick++) {
                seen.push(...(await time.advance(1)).observations);
                gone = shadow.exists ? 0 : tick;
            }
            // Recorded five times: up at two, gone at four
            expect(sinceItRose(seen, shadow)).toEqual([
                [0, RISES],
                [2, -1],
            ]);
            expect(gone).toBe(5);
            expect(seen.filter(o => o.type === 'message.PlaySound' && Number(o.soundId) === 746)).toHaveLength(1);
        },
        240_000,
    );

    it('has a shade show itself on whoever it hurts, and now and then take a point of Strength', async () => {
        await start();
        ({ time } = await scene.begin());
        me().skills.setLevel('hitpoints', 50000);
        me().skills.setLevel('defence', 1);
        const shadow = await shadowAt(1);
        turnOn(shadow, me());
        const seen: Observation[] = [];
        const told = () => seen.filter(o => o.type === 'message.ReceiveChatboxMessage' && o.message === 'You feel weakened.').length;
        const strength = me().skills.strength.level;
        const noughts = () => seen.filter(o => o.type === 'self.hit' && Number(o.damage) === 0).length;
        // Until it has done both: it may well hurt with every blow until it weakens
        let weakenedBy: number | undefined;
        for (let turn = 0; turn < 200 && (told() === 0 || noughts() === 0); turn++) {
            seen.push(...(await time.advance(4)).observations);
            weakenedBy ??= told() > 0 ? strength - me().skills.strength.level : undefined;
        }
        const hurt = seen.filter(o => o.type === 'self.hit' && Number(o.damage) > 0);
        const shown = seen.filter(o => o.type === 'self.graphic' && o.id === HURTS);
        expect(noughts()).toBeGreaterThan(0);
        expect(shown.map(o => o.tick)).toEqual(hurt.map(o => o.tick));
        expect(shown.every(o => Number(o.height) === 0)).toBe(true);
        expect(weakenedBy).toBe(1);
    }, 240_000);

    it('has two shades strike at one player in turn for as long as they miss, and nobody fight back', async () => {
        await start();
        ({ time } = await scene.begin());
        me().settings.autoRetaliateEnabled = true;
        me().skills.setLevel('defence', 50000);
        const both = [await shadowAt(1), await shadowAt(-1)];
        both.forEach(shadow => turnOn(shadow, me()));
        const seen = (await time.advance(16)).observations;
        for (const shadow of both) {
            expect(animations(seen, shadow).filter(([, id]) => id === STRIKES).length).toBeGreaterThanOrEqual(2);
        }
        expect(seen.filter(o => o.type === 'self.hit').every(o => Number(o.damage) === 0)).toBe(true);
        expect(underAttackBy(me())).toEqual([]);
        expect(combatStateOf(me()).target).toBeNull();
    }, 240_000);

    it('has a shadow struck dead by one blow die as its shade', async () => {
        await start();
        ({ time } = await scene.begin());
        const shadow = await shadowAt(6);
        strike(shadow, 38);
        const seen = (await time.advance(6)).observations;
        expect(animations(seen, shadow).map(([, id]) => id)).toEqual([SINKS]);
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
