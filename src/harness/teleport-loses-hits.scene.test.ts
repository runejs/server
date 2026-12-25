import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { queueHit } from '@plugins/combat/core/hits';
import { POISON_INTERVAL_TICKS, poison, poisonDamage } from '@plugins/combat/core/poison';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * What becomes of a blow in the air when its target teleports (combat/core/departure.ts; 4,285 recorded teleports): it is
 * lost, and poison due on the way shows the tick after the arrival.
 */
const AT = { x: 3222, y: 3218 };
const VARROCK_BUTTON = (192 << 16) | 12;
const VARROCK_TABLET = 8007;
const HITPOINTS = 90;
const POISON_SEVERITY = 20;

describe('teleporting away from a blow', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let goblin: Npc;
    const me = () => scene.world.findPlayer(scene.username)!;
    const hits = (seen: Observation[]) => seen.filter(o => o.type === 'self.hit');
    const blow = (delay: number) => queueHit(me(), { source: goblin, damage: 7, kind: 'hit', combatType: 'ranged', delay });

    beforeEach(async () => {
        scene = await Scene.create({ seed: 727 });
        scene.placePlayer({
            at: AT,
            skills: { magic: 50, hitpoints: 99 },
            inventory: [
                { itemId: gameId('rs:law_rune'), amount: 1 },
                { itemId: gameId('rs:air_rune'), amount: 3 },
                { itemId: gameId('rs:fire_rune'), amount: 1 },
                { itemId: VARROCK_TABLET, amount: 1 },
            ],
            settings: { autoRetaliateEnabled: false },
        });
        scene.removeNpcsInView(AT);
        goblin = (await scene.spawnNpc('rs:goblin', { x: AT.x + 6, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        ({ player, time } = await scene.begin());
        await time.advance(2);
        me().skills.setLevel('hitpoints', HITPOINTS);
    }, 240_000);

    afterEach(async () => {
        await scene.destroy();
    });

    it.each([
        [
            'spell',
            async () => {
                await player.openTab(6);
                await time.advance(1);
                blow(3);
                await player.click(`widget:${VARROCK_BUTTON}`);
            },
        ],
        [
            'tablet',
            async () => {
                blow(3);
                await player.click('item:3', 'Break');
            },
        ],
    ])('loses it with a %s, in the air before or sent during the cast', async (_, leave) => {
        await leave();
        const seen = (await time.advance(1)).observations;
        blow(1);
        blow(6);
        seen.push(...(await time.advance(12)).observations);
        expect(me().position.y).toBeGreaterThan(3400);
        expect(hits(seen)).toEqual([]);
        expect(me().skills.hitpoints.level).toBe(HITPOINTS);
    });

    it('is struck as before by one sent after the arrival', async () => {
        await player.openTab(6);
        await time.advance(1);
        await player.click(`widget:${VARROCK_BUTTON}`);
        await time.advance(8);
        blow(1);
        expect(hits((await time.advance(4)).observations)).toHaveLength(1);
        expect(me().skills.hitpoints.level).toBe(HITPOINTS - 7);
    });

    it.each([
        [
            'spell',
            async () => {
                await player.openTab(6);
                await time.advance(1);
            },
            () => player.click(`widget:${VARROCK_BUTTON}`),
        ],
        ['tablet', () => time.advance(1), () => player.click('item:3', 'Break')],
    ])('has the poison show the tick after the arrival by %s', async (_, prepare, leave) => {
        await prepare();
        // The first hit comes thirty ticks on, a tick into the cast
        poison(me(), POISON_SEVERITY);
        await time.advance(POISON_INTERVAL_TICKS - 2);
        await leave();
        const inVarrock: boolean[] = [];
        const struck: boolean[] = [];
        for (let tick = 0; tick < 10; tick++) {
            struck.push(hits((await time.advance(1)).observations).length > 0);
            // As the client sees it: a tablet lands them between ticks, which shows in the coming one
            inVarrock.push((await player.look(0)).self.position.y > 3400);
        }
        expect(struck.filter(Boolean)).toHaveLength(1);
        expect(struck.indexOf(true)).toBe(inVarrock.indexOf(true) + 1);
        expect(me().skills.hitpoints.level).toBe(HITPOINTS - poisonDamage(POISON_SEVERITY));
    });
});
