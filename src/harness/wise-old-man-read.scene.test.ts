import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { meetsHim } from '@plugins/npcs/draynor/wise-old-man/acquaintance';
import type { Favour } from '@plugins/npcs/draynor/wise-old-man/favours';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Hands, handsOf } from './util/hands';

/**
 * The Wise Old Man's favours, as a second reader asks after them: the thing under the bed once its two minutes are over with somebody before it, and a blessing for one
 * whose prayers are all said.
 */
describe("the Wise Old Man's favours, read a second time", () => {
    const HIM = 'Wise Old Man';
    const BESIDE_HIM = { x: 3089, y: 3254 };
    const UPSTAIRS = { x: 3089, y: 3253, level: 1 };

    let scene: Scene;
    let time: Lockstep;
    let i: Hands;
    let bed: Npc;

    const goes = async ({ x, y, level = 0 }: { x: number; y: number; level?: number }): Promise<void> => {
        i.self().teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const asked = (favour: Favour): void => {
        i.self().savedMetadata.wiseOldMansFavour = favour;
    };
    const gives = (key: string, amount = 1): void => {
        for (let nth = 0; nth < amount; nth++) {
            i.self().giveItem(gameId(key));
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 607 });
        scene.placePlayer({ at: BESIDE_HIM, skills: { attack: 60, strength: 60, hitpoints: 60, prayer: 40 } });
        await scene.spawnNpc('rs:unnamed_3820', { x: 3088, y: 3255 });
        bed = await scene.world.spawnNpc('rs:bed', new Position(3087, 3254, 1), 'SOUTH');
        const begun = await scene.begin();
        time = begun.time;
        i = handsOf(scene, begun.player, time);
        await time.advance(2);
        meetsHim(i.self());
    }, 180_000);

    beforeEach(async () => {
        i.self().interfaceState.closeAllSlots();
        i.self().inventory.clear();
        delete i.self().savedMetadata.wiseOldMansFavour;
        await goes(BESIDE_HIM);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('strikes nobody any more once it is a bed again', async () => {
        await goes(UPSTAIRS);
        i.self().settings.autoRetaliateEnabled = false;
        asked({ kind: 'monster' });
        await i.starts('Bed', 'Kick');
        await time.advance(3);
        expect(bed.key).toBe('rs:thing_under_the_bed');
        for (let tick = 0; tick < 210 && bed.key !== 'rs:bed'; tick++) {
            await time.advance(1);
        }
        expect(bed.key).toBe('rs:bed');
        await time.advance(4);
        const swings: number[] = [];
        const plays = jest.spyOn(bed, 'playAnimation').mockImplementation(animation => {
            swings.push(typeof animation === 'number' ? animation : (animation?.id ?? -1));
        });
        i.self().skills.setHitpoints(60);
        await time.advance(80);
        plays.mockRestore();
        // wom_bed_attack
        expect([swings.filter(id => id === 2167).length, i.self().skills.hitpoints.level]).toEqual([0, 60]);
    }, 300_000);

    it('blesses one whose prayers are all said, by what they have learnt and not by what is left', async () => {
        const { prayer } = i.self().skills;
        prayer.level = 0;
        let blessings = 0;
        for (let nth = 0; nth < 40; nth++) {
            i.self().inventory.clear();
            asked({ kind: 'thing', key: 'rs:logs', left: 1 });
            gives('rs:logs');
            prayer.level = 0;
            blessings += (await i.talkTo(HIM)).includes('a simple blessing') ? 1 : 0;
            i.self().interfaceState.closeAllSlots();
            await time.advance(2);
        }
        expect(blessings).toBeGreaterThan(0);
    }, 600_000);
});
