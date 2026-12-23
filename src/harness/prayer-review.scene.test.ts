import { findItem } from '@engine/config/config-handler';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Prayer as the review found 2006 had it (plans/server/review/prayer.md): burying says "You dig a hole in the
 * ground..." on the click and "You bury the bones." a tick later, with no achievement; a ninja monkey's bones give 16; jogre
 * bones a chef has worked on bury; each prayer makes its own sound as it goes on and `cancel_prayer` as it is clicked off;
 * an Eye prayer turns off a Strength one; an altar recharges with `prayer_recharge`.
 */
const AT = { x: 3222, y: 3218 };
const PRAYER_TAB = 5;
const PRAYER_WIDGET = 271;
const INVENTORY_TAB = 3;

const said = (seen: Observation[]) =>
    seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => ({ tick: o.tick, text: String(o.message) }));
const sounds = (seen: Observation[]) => seen.filter(o => o.type === 'message.PlaySound').map(o => Number(o.soundId));

describe('burying bones', () => {
    let scene: Scene;
    let seen: Observation[];
    let xp: number[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 443 });
        const bone = (key: string) => ({ itemId: findItem(key)!.gameId, amount: 1 });
        scene.placePlayer({ at: AT, inventory: [bone('rs:bones'), bone('rs:bones_monkey_small_ninja'), bone('rs:pasty_jogre_bones')] });
        const { player, time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        seen = [];
        xp = [];
        for (const slot of [0, 1, 2]) {
            const before = me.skills.prayer.exp;
            await player.click(`item:${slot}`, 'Bury');
            seen.push(...(await time.advance(3)).observations);
            xp.push(me.skills.prayer.exp - before);
        }
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('digs, then buries the next tick, in the same words for every bone, and no achievement', () => {
        const lines = said(seen);
        const digs = lines.filter(line => line.text === 'You dig a hole in the ground...');
        const buries = lines.filter(line => line.text === 'You bury the bones.');
        expect(digs).toHaveLength(3);
        expect(buries.map(line => line.tick)).toEqual(digs.map(line => line.tick + 1));
        expect(lines.some(line => /Achievement|Grave Digger/.test(line.text))).toBe(false);
    });

    it('gives bones 4.5, the small ninja monkeys 16 and pasty jogre bones 17', () => {
        expect(xp).toEqual([4.5, 16, 17]);
    });
});

describe('prayers on and off, and at an altar', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let onSounds: number[];
    let offSounds: number[];
    let afterEye: string[];
    let rechargeSounds: number[];

    const click = async (button: number) => {
        await player.click(`widget:${(PRAYER_WIDGET << 16) | button}`);
        return (await time.advance(2)).observations;
    };
    const active = () => [...(scene.world.findPlayer(scene.username)!.metadata.prayers?.active ?? [])] as string[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 449 });
        scene.placePlayer({ at: AT, skills: { prayer: 99 } });
        // An altar of the 435 (409), set beside the player as the prayer scene does
        scene.spawnObject({ id: 409, at: { x: AT.x, y: AT.y + 3 } });
        ({ player, time } = await scene.begin());
        await player.openTab(PRAYER_TAB);
        await time.advance(1);
        // Burst of Strength (1) on, then Sharp Eye (36): the Eye turns the Strength prayer off
        onSounds = sounds(await click(1));
        await click(36);
        afterEye = active();
        offSounds = sounds(await click(36));
        const me = scene.world.findPlayer(scene.username)!;
        me.skills.setLevel('prayer', 10);
        const altar = (await player.look(6)).entities.find(entity => entity.type === 'object' && entity.id === 409)!;
        await player.click(altar.ref, 'Pray-at');
        rechargeSounds = sounds((await time.advance(10)).observations);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('makes the prayer its own sound going on, and cancel_prayer going off', () => {
        expect(onSounds).toContain(2688);
        expect(offSounds).toContain(2663);
    });

    it('turns a Strength prayer off with an Eye one', () => {
        expect(afterEye).toEqual(['sharp_eye']);
    });

    it('recharges at the altar with prayer_recharge', () => {
        expect(rechargeSounds).toContain(2674);
    });
});
