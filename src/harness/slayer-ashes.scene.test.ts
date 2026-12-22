import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Observation } from './clock';
import { Scene } from './scene';
import { clickInView } from './util/click-in-view';

/**
 * A nechryael and a pyrefiend shot with broad arrows: each leaves its ashes where it fell, and the shot sounds as the bow does,
 * whatever arrow it fires (OSRS recording 1862, 19 of 19 with broad arrows).
 */
const AT = { x: 3222, y: 3218 };
const MAGIC_SHORTBOW = 861;
const BOW_SOUND = 2693;
const SLAYER_ARROW_SOUND = 2703;
const BROAD_ARROW_LAUNCH = 325;
const BROAD_ARROW_TRAVEL = 326;

describe.each([
    ['a nechryael', 'rs:nechryael'],
    ['a pyrefiend', 'rs:pyrefiend'],
])('%s shot with broad arrows', (_name, key) => {
    let scene: Scene;
    let left: string[];
    const seen: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 431 });
        scene.placePlayer({
            at: AT,
            skills: { ranged: 99, slayer: 99, hitpoints: 99, defence: 99 },
            equipment: { main_hand: MAGIC_SHORTBOW, quiver: { itemId: gameId('rs:broad_arrows'), amount: 100 } },
        });
        scene.removeNpcsInView(AT);
        const npc = (await scene.spawnNpc(key, { x: AT.x + 4, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        const { player, time } = await scene.begin();
        npc.skills.setLevel('hitpoints', 1);
        await clickInView(player, time, `npc:${npc.worldIndex}`, 'Attack');
        for (let tick = 0; tick < 60 && npc.exists; tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        await time.advance(2);
        left = (await player.look(8)).groundItems.map(item => item.name ?? '');
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('leaves ashes', () => {
        expect(left.filter(item => item === 'Ashes')).toHaveLength(1);
    });

    it('is shot at with the arrow’s own graphics and the bow’s sound', () => {
        const heard = seen.filter(o => o.type === 'message.PlaySound').map(o => Number(o.soundId));
        expect(seen.some(o => o.type === 'self.graphic' && Number(o.id) === BROAD_ARROW_LAUNCH)).toBe(true);
        expect(seen.some(o => o.type === 'message.CreateProjectile' && Number(o.gfxId) === BROAD_ARROW_TRAVEL)).toBe(true);
        expect(heard).toContain(BOW_SOUND);
        expect(heard).not.toContain(SLAYER_ARROW_SOUND);
    });
});
