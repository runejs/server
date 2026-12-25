import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { hitpointsOf, isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { caveRunOf } from '@plugins/minigames/tzhaar/fight-cave.plugin';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Fighter } from './util/cut-short';

/**
 * A run in the TzHaar Fight Cave whose connection is lost in the middle of a wave, by a client that is really gone: the character fights on
 * for as long as a fight keeps it, and whatever becomes of it then, they have what they brought and either their run or their pay.
 */
describe('the TzHaar Fight Cave, its connection lost', () => {
    const MOUTH = 9356;
    const BY_THE_MOUTH = { x: 2438, y: 5168 };
    const OUTSIDE = { x: 2438, y: 5170 };
    const SWORD = gameId('rs:rune_scimitar');
    const SHARK = gameId('rs:shark');
    const TOKKUL = gameId('rs:tokkul');
    /** What a run is worth that ends in the third wave. */
    const PAY_OF_THE_THIRD = 12;

    let scene: Scene;
    let time: Lockstep;
    let fighter: Fighter;

    const run = () => caveRunOf(fighter.player);
    const monsters = (): Npc[] => {
        const { arena } = run()!;
        return scene.world.npcList.filter((npc): npc is Npc => !!npc?.exists && npc.instance === arena.instance);
    };
    const brought = () => [SWORD, SHARK].map(item => fighter.player.inventory.amount(item));
    /** Goes in by the mouth and strikes down every monster, until the wave comes. */
    const fightsTo = async (wave: number): Promise<void> => {
        await fighter.clicks('Enter', seen => seen.type === 'object' && seen.id === MOUTH);
        for (let tick = 0; tick < 60 && (run()?.wave ?? 0) < wave; tick++) {
            if (run()) {
                for (const npc of monsters().filter(npc => !isDying(npc))) {
                    dealDamage(npc, { damage: 1000, source: fighter.player });
                }
            }
            await time.advance(1);
        }
        expect(run()!.wave).toBe(wave);
        // Enough to outlast them for as long as a lost connection is waited for
        fighter.player.skills.setLevel('hitpoints', 5000);
    };

    beforeEach(async () => {
        scene = await Scene.create({ seed: 952 });
        const skills = { attack: 99, strength: 99, defence: 99, hitpoints: 99 };
        scene.placePlayer({ at: { x: 2436, y: 5168 }, skills, settings: { autoRetaliateEnabled: false } });
        scene.placeSecondPlayer({
            at: BY_THE_MOUTH,
            skills,
            inventory: [SWORD, SHARK, SHARK],
            settings: { autoRetaliateEnabled: false },
        });
        const begun = await scene.begin();
        ({ time } = begun);
        fighter = new Fighter(scene, time, begun.second!);
        await time.advance(2);
    }, 240_000);

    afterEach(async () => {
        await scene.destroy();
    });

    it('fights on while the fight keeps them, and begins the same wave of the same run as they come back', async () => {
        await fightsTo(3);
        const { start } = run()!;
        const came = monsters()
            .map(({ key }) => key)
            .sort();
        await fighter.isStruckAt();
        fighter.player.skills.setLevel('hitpoints', 5000);

        await fighter.shutsTheWindow();
        await time.advance(3);
        expect(fighter.online).toBeTruthy();
        expect(run()!.wave).toBe(3);
        expect(await fighter.untilGone()).toBeGreaterThan(0);
        expect(fighter.online).toBeFalsy();

        await fighter.comesBack();
        expect(brought()).toEqual([1, 2]);
        for (let tick = 0; tick < 6 && run()!.wave < 3; tick++) {
            await time.advance(1);
        }
        expect(run()).toMatchObject({ start, wave: 3, wavesDone: 2 });
        expect(
            monsters()
                .map(({ key }) => key)
                .sort(),
        ).toEqual(came);
    }, 300_000);

    it('is defeated like anybody if they fall before they are gone: outside, paid, and with all they brought', async () => {
        await fightsTo(3);
        await fighter.isStruckAt();
        await fighter.shutsTheWindow();
        await time.advance(1);
        dealDamage(fighter.player, { damage: 6000, source: monsters()[0] });
        await time.advance(1);
        await fighter.untilGone();
        expect(fighter.online).toBeFalsy();

        await fighter.comesBack();
        await time.advance(4);
        const { x, y, shared, held, foes } = fighter.stands();
        expect(run()).toBeUndefined();
        expect(Math.max(Math.abs(x - OUTSIDE.x), Math.abs(y - OUTSIDE.y))).toBeLessThanOrEqual(2);
        expect({ shared, held, foes }).toEqual({ shared: true, held: false, foes: [] });
        expect(hitpointsOf(fighter.player)).toBeGreaterThan(0);
        expect([...brought(), fighter.player.inventory.amount(TOKKUL)]).toEqual([1, 2, PAY_OF_THE_THIRD]);
    }, 300_000);
});
