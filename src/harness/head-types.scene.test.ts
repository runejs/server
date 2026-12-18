import { findItem } from '@engine/config/config-handler';
import { appearanceBlock } from '@engine/world/actor/player/sync/player-sync-task';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** The body slots of an appearance block: an item (0x200 + id), the player's own kit (0x100 + kit), or nothing. */
const HAIR = 8;
const JAW = 11;
const slotsOf = (block: Uint8Array): number[] => {
    const slots: number[] = [];
    let at = 3; // gender, skull, prayer icon
    for (let slot = 0; slot < 12; slot++) {
        if (block[at] === 0) {
            slots.push(0);
            at += 1;
        } else {
            slots.push((block[at] << 8) | block[at + 1]);
            at += 2;
        }
    }
    return slots;
};

/**
 * What a head item hides of its wearer's own head, as players see it: a man with a beard puts on a full helm, a med
 * helm, a hat and a mask in turn (each through Wear), and the appearance the server sends shows his hair and beard as
 * each type says. The types are the OSRS cache's hair and jaw wear slots for the same item, worn models the same.
 */
describe('head items hide what their type says', () => {
    const HEADS = [
        { key: 'rs:bronze_full_helm', type: 'helmet', hair: false, beard: false },
        { key: 'rs:bronze_med_helm', type: 'medium_helmet', hair: false, beard: true },
        { key: 'rs:blue_wizard_hat', type: 'hat', hair: true, beard: true },
        { key: 'rs:face_mask', type: 'mask', hair: true, beard: false },
    ];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const bare: { hair: boolean; beard: boolean }[] = [];
    const worn: { key: string; type?: string; worn?: number; hair: boolean; beard: boolean }[] = [];

    const self = () => scene.world.findPlayer(scene.username)!;
    const shows = () => {
        const slots = slotsOf(appearanceBlock(self()).flipWriter());
        return { hair: slots[HAIR] >= 0x100 && slots[HAIR] < 0x200, beard: slots[JAW] >= 0x100 && slots[JAW] < 0x200 };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 77 });
        scene.placePlayer({ inventory: HEADS.map(head => findItem(head.key)!.gameId) });
        ({ player, time } = await scene.begin());
        // The facemask asks for 10 Slayer
        self().skills.setExp('slayer', self().skills.getExpForLevel(10));
        self().skills.setLevel('slayer', 10);
        await player.openTab(3);
        await time.advance(2);
        bare.push(shows());
        for (const head of HEADS) {
            const id = findItem(head.key)!.gameId;
            await player.click(`item:${self().inventory.findIndex(id)}`, 'Wear');
            await time.advance(2);
            worn.push({
                key: head.key,
                type: findItem(head.key)!.equipmentData?.equipmentType,
                worn: self().getEquippedItem('head')?.itemId,
                ...shows(),
            });
        }
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('shows hair and beard with nothing on the head', () => {
        expect(bare).toEqual([{ hair: true, beard: true }]);
    });

    it.each(HEADS.map((head, index) => [head.key, head.type, index] as const))('%s, a %s, hides what it should', (key, type, index) => {
        const head = HEADS[index];
        expect(worn[index]).toEqual({ key, type, worn: findItem(key)!.gameId, hair: head.hair, beard: head.beard });
    });
});
