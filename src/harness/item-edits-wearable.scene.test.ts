import { cpSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { itemMap } from '@engine/config/config-handler';
import type { ItemDetails } from '@engine/config/item-config';
import { handleAdminRequest } from '@server/admin/admin-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

// The edits are kept beside the quest canon: a copy of it here, so the checked-in canon is never written.
const canon = mkdtempSync(join(tmpdir(), 'runejs-canon-'));
cpSync('data/quests/dynamic', canon, { recursive: true });
process.env.RUNEJS_DYNAMIC_QUESTS = canon;

/**
 * An item the configs never made wearable, made wearable on a running server: a top with worn models and a Wear option
 * in its cache but no equipment (found, not named, so a later fill cannot take it away). `item_edit` gives it a slot
 * and stats, and the player holding it puts it on without a restart, with its bonuses.
 */
describe('an item made wearable live', () => {
    const WEARABLE = {
        equipment_data: {
            equipment_slot: 'torso',
            equipment_type: 'full_top',
            requirements: { skills: { defence: 1 } },
            offensive_bonuses: { stab: 0, slash: 0, crush: 0, magic: 0, ranged: 0 },
            defensive_bonuses: { stab: 0, slash: 0, crush: 0, magic: 4, ranged: 0 },
            skill_bonuses: { strength: 0, prayer: 4 },
        },
    };

    let top: ItemDetails;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let wornBefore: number | undefined;
    let editResult: { errors: string[]; changed?: string[] };
    let wornAfter: number | undefined;
    let prayerBonus: number | undefined;
    let magicDefence: number | undefined;

    const self = () => scene.world.findPlayer(scene.username)!;
    const wear = async () => {
        await player.click('item:0', 'Wear');
        await time.advance(2);
        return self().getEquippedItem('torso')?.itemId;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 91 });
        top = Object.values(itemMap).find(
            item =>
                !item.equipmentData?.equipmentSlot &&
                !item.stackable &&
                !item.key.endsWith(':noted') &&
                item.inventoryOptions?.includes('Wear') &&
                item.definition.model3d.maleModels[1] >= 0,
        )!;
        scene.placePlayer({ inventory: [top.gameId] });
        ({ player, time } = await scene.begin());
        await player.openTab(3);
        await time.advance(2);

        wornBefore = await wear();

        editResult = (await handleAdminRequest({ op: 'item_edit', key: top.key, edit: WEARABLE })) as typeof editResult;
        await time.advance(2);

        wornAfter = await wear();
        prayerBonus = self().bonuses.skill.prayer;
        magicDefence = self().bonuses.defensive.magic;
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
        rmSync(canon, { recursive: true, force: true });
    });

    it('cannot be worn as the configs have it', () => {
        expect(wornBefore).toBeUndefined();
    });

    it('takes a first slot and stats through item_edit', () => {
        expect(editResult.errors).toEqual([]);
        expect(editResult.changed).toContain(top.key);
    });

    it('is worn at once, with its bonuses, and no restart', () => {
        expect(wornAfter).toBe(top.gameId);
        expect(prayerBonus).toBe(4);
        expect(magicDefence).toBe(4);
    });

    it('is kept beside the canon', () => {
        expect(JSON.parse(readFileSync(join(canon, 'item-edits.json'), 'utf8'))[top.key]).toEqual(WEARABLE);
    });
});
