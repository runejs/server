import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { poisonOf } from '@plugins/combat/core/poison';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * "The only way you can kill this monster is if you attack it with a KP poisoned spear" (tip.it, 12 October 2006, of the Shaikahan): a rune
 * spear without the paste never hurts it, one with it does, poisons it and kills it.
 */
describe('the Shaikahan', () => {
    // An open stretch of grass, away from everybody
    const HERO = { x: 3222, y: 3218 };
    const BLOWS = 12;
    const WHOLE = 100;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let beast: Npc;

    const me = () => scene.world.findPlayer(scene.username)!;
    /** Goes at it with a spear for so many of its blows' time, unhurt; what the spear took off it, hit by hit. */
    const strikes = async (spear: string, blows = BLOWS, done: () => boolean = () => false): Promise<Observation[]> => {
        me().equipment.set(3, { itemId: gameId(spear), amount: 1 });
        me().equipmentChanged();
        await time.advance(1);
        await clickInView(player, time, `npc:${beast.worldIndex}`, 'Attack');
        const seen: Observation[] = [];
        for (let tick = 0; tick < blows * 6 && !done(); tick++) {
            setHitpoints(me(), 99);
            seen.push(...(await time.advance(1)).observations);
        }
        return seen.filter(({ type, index }) => type === 'npc.hit' && index === beast.worldIndex);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1172 });
        // Not to strike back by themselves: it sets upon them, and only the blows that were clicked for are to count
        scene.placePlayer({
            at: HERO,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        beast = await scene.spawnNpc('rs:the_shaikahan', { x: HERO.x + 2, y: HERO.y }, 'WEST', { respawn: false });
        ({ player, time } = await scene.begin());
    }, 180_000);

    afterAll(() => scene.destroy());

    it.each(['rs:rune_spear', 'rs:rune_spear_p_plus_plus'])(
        'is not hurt by %s',
        async spear => {
            const hits = await strikes(spear);
            expect(hits.length).toBeGreaterThan(BLOWS / 2);
            expect(hits.map(({ damage }) => damage)).toEqual(hits.map(() => 0));
            expect([hitpointsOf(beast), poisonOf(beast)]).toEqual([WHOLE, 0]);
        },
        300_000,
    );

    it('is hurt, poisoned and killed by one with Karambwan paste', async () => {
        let poisoned = 0;
        // One blow in four poisons, and some seven kill it: it is kept whole until one has
        const hits = await strikes('rs:rune_spear_kp', 60, () => {
            poisoned = Math.max(poisoned, poisonOf(beast));
            if (beast.exists) {
                setHitpoints(beast, poisoned > 0 ? 1 : WHOLE);
            }
            return !beast.exists;
        });
        expect(hits.some(({ damage }) => Number(damage) > 0)).toBe(true);
        expect(poisoned).toBeGreaterThan(20);
        expect(beast.exists).toBe(false);
    }, 300_000);
});
