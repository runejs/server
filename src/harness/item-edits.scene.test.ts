import { cpSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findItem } from '@engine/config/config-handler';
import { cacheStale } from '@plugins/player/client-cache';
import { handleAdminRequest } from '@server/admin/admin-server';
import { builtCacheCrcs } from '@server/game/game-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

// The edits are kept beside the quest canon: a copy of it here, so the checked-in canon is never written.
const canon = mkdtempSync(join(tmpdir(), 'runejs-canon-'));
cpSync('data/quests/dynamic', canon, { recursive: true });
process.env.RUNEJS_DYNAMIC_QUESTS = canon;

/**
 * A static item changed on a running server (phase 9): the keeper's or operator's `item_edit`. A logged-in client sees
 * the new name, options and stats at once; its cache still matches the build, so it is never told to restart for it;
 * a restart keeps the edit; taking it back restores the item for everyone.
 */
describe('a static item edited live', () => {
    const SEED = 41;
    const AT = { x: 3222, y: 3218 };
    const EDIT = {
        examine: 'Short, pointy, and newly polished.',
        cache: { name: 'Polished dagger', inventory_options: [null, 'Wield', 'Polish', null, 'Drop'] },
        equipment_data: { offensive_bonuses: { stab: 9 } },
    };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const dagger = () => findItem('rs:bronze_dagger')!.gameId;

    const boot = async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: AT, inventory: [dagger()], equipment: { main_hand: dagger() } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    };

    afterAll(async () => {
        await scene?.destroy();
        rmSync(canon, { recursive: true, force: true });
    });

    describe('while the player is logged in', () => {
        beforeAll(boot, 180_000);
        afterAll(async () => {
            await scene.destroy();
        });

        it('starts as the dagger the cache has', async () => {
            expect((await player.look()).inventory.map(item => item.name)).toEqual(['Bronze dagger']);
        });

        it('shows the new name and options in the client, and gives the wearer the new stats, at once', async () => {
            const result = (await handleAdminRequest({ op: 'item_edit', key: 'rs:bronze_dagger', edit: EDIT })) as {
                errors: string[];
                changed: string[];
            };
            expect(result.errors).toEqual([]);
            expect(result.changed).toContain('rs:bronze_dagger');
            await time.advance(2);
            expect((await player.look()).inventory.map(item => item.name)).toEqual(['Polished dagger']);
            expect((await player.menuFor('item:0')).options).toContain('Polish');
            expect(self().bonuses.offensive.stab).toBe(9);
        });

        it('is kept beside the canon', () => {
            expect(JSON.parse(readFileSync(join(canon, 'item-edits.json'), 'utf8'))).toEqual({ 'rs:bronze_dagger': EDIT });
        });

        it("leaves the client's cache matching the build: it is not told to restart", () => {
            expect(cacheStale(builtCacheCrcs, self().metadata.clientCacheCrcs)).toBe(false);
        });
    });

    describe('after a restart', () => {
        beforeAll(boot, 180_000);

        it('is still edited, and sent to the client as it logs in', async () => {
            expect(findItem('rs:bronze_dagger')?.name).toBe('Polished dagger');
            expect((await player.look()).inventory.map(item => item.name)).toEqual(['Polished dagger']);
            expect(scene.world.playerOnline(scene.username)).toBe(true);
        });

        it('is itself again, for everyone at once, when the edit is taken back', async () => {
            const result = (await handleAdminRequest({ op: 'item_edit_remove', key: 'rs:bronze_dagger' })) as { errors: string[] };
            expect(result.errors).toEqual([]);
            await time.advance(2);
            expect((await player.look()).inventory.map(item => item.name)).toEqual(['Bronze dagger']);
            expect(self().bonuses.offensive.stab).not.toBe(9);
        });
    });
});
