import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { findItem, widgets } from '@engine/config/config-handler';
import { NATIVE_ITEM_COUNT } from '@engine/config/item-registry';
import type { PlayerSave } from '@engine/world/actor/player/player-data';
import { saveDirectory, savePlayerData } from '@engine/world/actor/player/player-data';
import { cacheStale } from '@plugins/player/client-cache';
import { handleAdminRequest } from '@server/admin/admin-server';
import { builtCacheCrcs } from '@server/game/game-server';
import type { PlayerChannel, WidgetView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

// The additions are kept beside the quest canon: a copy of it here, so the checked-in canon is never written.
const canon = mkdtempSync(join(tmpdir(), 'runejs-canon-'));
cpSync('data/quests/dynamic', canon, { recursive: true });
process.env.RUNEJS_DYNAMIC_QUESTS = canon;

afterAll(() => rmSync(canon, { recursive: true, force: true }));

const styleTables = JSON.parse(readFileSync('data/config/combat-styles.json', 'utf8')) as Record<string, { widget: number }>;

/**
 * A new item made on a running server (phase 9b): the keeper's or operator's `item_add`, here the operator's whip,
 * keyed in a mod's namespace, apart from the game's rs: items. A logged-in client sees it at once;
 * an admin's examine names its key; it is given, wielded, banked and withdrawn as a note; a relog and a restart keep
 * it; the client's cache still matches the build all along; a live change to its special gives the wielder the new
 * combat tab; a client that cannot show it is turned away. An item added before keys had namespaces (the host's
 * rs:hennings_whip) is renamed into a namespace while held and wielded, and a save that names its old key still loads it.
 */
describe('a static item added live', () => {
    const SEED = 43;
    /** Seers' Village bank, beside a booth. */
    const AT = { x: 2725, y: 3492 };
    const PURPLE = (51 << 10) | (6 << 7) | 30;
    const GOLD = (8 << 10) | (7 << 7) | 70;
    const WHIP = {
        namespace: 'harness',
        slug: 'harness_whip',
        clone: 'rs:abyssal_whip',
        edit: {
            examine: "Henning's own whip. It hums with a faint purple glow.",
            weight: 0.2,
            cache: {
                name: 'Hennings whip',
                value: 250000,
                colours: [
                    [0, PURPLE],
                    [16, PURPLE],
                    [528, GOLD],
                ],
                inventory_options: [null, 'Wield', 'Crack', null, 'Drop'],
                ground_options: [null, null, 'Take', null, 'Admire'],
                model: { zoom: 760, rotation_x: 300 },
            },
            equipment_data: {
                requirements: { skills: { attack: 20 } },
                offensive_bonuses: { slash: 95 },
                defensive_bonuses: { slash: 5 },
                skill_bonuses: { strength: 88, prayer: 2 },
            },
        },
    };

    /** The whip's key: its mod's namespace, and its slug. */
    const KEY = 'harness:harness_whip';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let saved: PlayerSave;
    const self = () => scene.world.findPlayer(scene.username)!;
    const whip = () => findItem(KEY)!;
    const names = async () => (await player.look()).inventory.map(item => item.name);
    const combatTab = async () => (await player.look()).interfaces.tabs[0];
    /** What the chatbox says after examining the first inventory slot. */
    const examine = async (): Promise<string[]> => {
        const before = (await player.look()).chat.length;
        await player.click('item:0', 'Examine');
        let lines: string[] = [];
        for (let tick = 0; tick < 5 && lines.length < 2; tick++) {
            await time.advance(1);
            lines = (await player.look()).chat.slice(before).map(line => line.text);
        }
        return lines;
    };
    const itemAction = (widget: { widgetId: number; containerId: number }, itemId: number, slot: number, option: string) =>
        self().actionPipeline.call('item_interaction', self(), itemId, slot, widget.widgetId, widget.containerId, option);

    describe('made while the player is logged in', () => {
        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ at: AT, skills: { attack: 20 }, rights: 'admin' });
            ({ player, time } = await scene.begin());
            await time.advance(2);
        }, 180_000);

        afterAll(async () => {
            await scene.destroy();
        });

        it('is refused a key in a namespace the game keeps for itself', async () => {
            const result = (await handleAdminRequest({ op: 'item_add', ...WHIP, namespace: 'rs' })) as { errors: string[] };
            expect(result.errors.join()).toMatch(/not a namespace for items/);
        });

        it("gets its namespace's key, the lowest id free, and its note the next", async () => {
            const result = (await handleAdminRequest({ op: 'item_add', ...WHIP, by: 'the harness' })) as {
                errors: string[];
                key: string;
                id: number;
                noteId: number;
            };
            expect(result.errors).toEqual([]);
            expect(result.key).toBe(KEY);
            // The lowest number no item holds, from the one item registry (docs/MODS.md#numbering)
            expect(result.id).toBeGreaterThanOrEqual(NATIVE_ITEM_COUNT);
            expect(result.noteId).toBe(result.id + 1);
            expect(whip().gameId).toBe(result.id);
        });

        it('is kept beside the canon, and nowhere in the item files', () => {
            const kept = JSON.parse(readFileSync(join(canon, 'item-additions.json'), 'utf8'));
            expect(kept.ids[KEY]).toBe(whip().gameId);
            expect(kept.items[KEY]).toMatchObject({ file: 'added/harness.json', by: 'the harness' });
            expect(readFileSync('data/config/items/equipment/whips.json', 'utf8')).not.toContain(KEY);
        });

        it('is drawn and named in the pack once given, with its own options', async () => {
            self().giveItem(whip().gameId);
            self().giveItem(whip().gameId);
            await time.advance(2);
            expect(await names()).toEqual(['Hennings whip', 'Hennings whip']);
            expect((await player.menuFor('item:0')).options).toContain('Crack');
        });

        it("tells an admin who examines it the item's key", async () => {
            expect(await examine()).toEqual(["Henning's own whip. It hums with a faint purple glow.", `Item: ${KEY}`]);
        });

        it('is wielded, with its own stats and the combat tab of the whip it was copied from', async () => {
            await player.click('item:0', 'Wield');
            await time.advance(2);
            expect(self().getEquippedItem('main_hand')?.itemId).toBe(whip().gameId);
            expect(self().bonuses.offensive.slash).toBe(95);
            expect(self().bonuses.skill.strength).toBe(88);
            expect(await combatTab()).toBe(styleTables.whip.widget);
        });

        it('is banked, drawn in the bank, and withdrawn as its note and back', async () => {
            // The nearest booth the camera shows: one behind the counter's corner may be off screen.
            const booths = (await player.look()).entities
                .filter(entity => entity.type === 'object' && entity.name === 'Bank booth')
                .sort((a, b) => Math.hypot(a.at.x - AT.x, a.at.y - AT.y) - Math.hypot(b.at.x - AT.x, b.at.y - AT.y));
            expect(booths.length).toBeGreaterThan(0);
            let opened = false;
            for (const booth of booths) {
                opened = await player.click(booth.ref, 'Use-quickly').then(
                    () => true,
                    () => false,
                );
                if (opened) {
                    break;
                }
            }
            expect(opened).toBe(true);
            for (let tick = 0; tick < 10 && (await player.look()).interfaces.screen !== widgets.bank.screenWidget.widgetId; tick++) {
                await time.advance(1);
            }
            expect((await player.look()).interfaces.screen).toBe(widgets.bank.screenWidget.widgetId);

            itemAction(widgets.bank.tabWidget, whip().gameId, self().inventory.findIndex(whip().gameId), 'deposit-1');
            await time.advance(2);
            expect(self().bank.amount(whip().gameId)).toBe(1);
            const drawn = Object.values((await player.interfaces()).widgets)
                .flat()
                .filter((widget): widget is WidgetView => widget !== undefined)
                .flatMap(widget => widget.items ?? []);
            expect(drawn.map(item => item.name)).toContain('Hennings whip');

            const note = findItem(`${KEY}:noted`)!;
            // The bank's note button, as the client's click sets it; the withdrawal runs on the next tick.
            self().settings.bankWithdrawNoteMode = 1;
            itemAction(widgets.bank.screenWidget, whip().gameId, self().bank.findIndex(whip().gameId), 'withdraw-1');
            await time.advance(2);
            self().settings.bankWithdrawNoteMode = 0;
            expect(self().inventory.has(note.gameId)).toBe(true);
            expect((await player.look()).inventory.map(item => [item.id, item.name])).toEqual([[note.gameId, 'Hennings whip']]);

            itemAction(widgets.bank.tabWidget, note.gameId, self().inventory.findIndex(note.gameId), 'deposit-1');
            await time.advance(1);
            itemAction(widgets.bank.screenWidget, whip().gameId, self().bank.findIndex(whip().gameId), 'withdraw-1');
            await time.advance(2);
            expect(await names()).toEqual(['Hennings whip']);
            self().interfaceState.closeAllSlots();
            await time.advance(1);
        });

        it("leaves the client's cache matching the build: it is not told to restart", () => {
            expect(cacheStale(builtCacheCrcs, self().metadata.clientCacheCrcs)).toBe(false);
        });

        it('is still there after a relog, held and wielded', async () => {
            await scene.relog(time);
            await time.advance(2);
            expect(await names()).toEqual(['Hennings whip']);
            expect(self().getEquippedItem('main_hand')?.itemId).toBe(whip().gameId);
            expect(cacheStale(builtCacheCrcs, self().metadata.clientCacheCrcs)).toBe(false);
            saved = JSON.parse(readFileSync(join(saveDirectory(), `${scene.username}.json`), 'utf8'));
            expect(saved.inventory.filter(Boolean)).toEqual([{ itemId: whip().gameId, amount: 1, key: KEY }]);
        });
    });

    describe('after a restart', () => {
        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ save: saved });
            ({ player, time } = await scene.begin());
            await time.advance(2);
        }, 180_000);

        afterAll(async () => {
            await scene.destroy();
        });

        it('is the same item at the same id, held and wielded, and drawn as it logs in', async () => {
            expect(whip().gameId).toBe(saved.inventory.find(Boolean)!.itemId);
            expect(await names()).toEqual(['Hennings whip']);
            expect(self().getEquippedItem('main_hand')?.itemId).toBe(whip().gameId);
            expect(self().bonuses.offensive.slash).toBe(95);
            expect(cacheStale(builtCacheCrcs, self().metadata.clientCacheCrcs)).toBe(false);
        });

        it('gives its wielder the new combat tab when its weapon data changes live', async () => {
            const longsword = findItem('rs:dragon_longsword')!.equipmentData.weaponInfo!;
            const result = (await handleAdminRequest({
                op: 'item_edit',
                key: KEY,
                edit: { equipment_data: { weapon_info: longsword } },
            })) as { errors: string[] };
            expect(result.errors).toEqual([]);
            await time.advance(2);
            expect(await combatTab()).toBe(styleTables[longsword.style].widget);
            expect(await combatTab()).not.toBe(styleTables.whip.widget);
        });

        it('refuses an edit that names a special nobody performs', async () => {
            const result = (await handleAdminRequest({
                op: 'item_edit',
                key: KEY,
                edit: { equipment_data: { weapon_info: { special_attack: { energy: 25, key: 'rs:no_such_special' } } } },
            })) as { errors: string[] };
            expect(result.errors.join()).toMatch(/no special attack the server has/);
        });
    });

    describe('added before keys had namespaces, and renamed into one while held and wielded', () => {
        /** As the host's rs:hennings_whip: a live item with an rs: key, made before item_add took a namespace. */
        const OLD = 'rs:legacy_whip';
        const NEW = 'harness:legacy_whip';
        let id: number;
        let oldSave: PlayerSave;

        beforeAll(async () => {
            const path = join(canon, 'item-additions.json');
            const ledger = JSON.parse(readFileSync(path, 'utf8'));
            id = ledger.next;
            ledger.ids[OLD] = id;
            ledger.ids[`${OLD}:noted`] = id + 1;
            ledger.items[OLD] = { file: 'equipment/whips.json', config: ledger.items[KEY].config };
            ledger.next = id + 2;
            writeFileSync(path, JSON.stringify(ledger, null, 4));
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ at: AT, skills: { attack: 20 }, rights: 'admin', inventory: [id], equipment: { main_hand: id } });
            ({ player, time } = await scene.begin());
            await time.advance(2);
        }, 180_000);

        afterAll(async () => {
            await scene.destroy();
        });

        it('is examined as its old key, and saved under it', async () => {
            expect(await examine()).toEqual(["Henning's own whip. It hums with a faint purple glow.", `Item: ${OLD}`]);
            savePlayerData(self());
            oldSave = JSON.parse(readFileSync(join(saveDirectory(), `${scene.username}.json`), 'utf8'));
            expect(oldSave.inventory.filter(Boolean)).toEqual([{ itemId: id, amount: 1, key: OLD }]);
        });

        it('takes its new key live: held and wielded at the same id, with the same stats, examined as the new key', async () => {
            const result = (await handleAdminRequest({ op: 'item_rename', from: OLD, namespace: 'harness', slug: 'legacy_whip' })) as {
                errors: string[];
                key: string;
                id: number;
                noteId: number;
            };
            expect(result).toMatchObject({ errors: [], key: NEW, id, noteId: id + 1 });
            await time.advance(2);
            expect(findItem(OLD)).toBeNull();
            expect(await names()).toEqual(['Hennings whip']);
            expect(self().inventory.items.find(Boolean)?.itemId).toBe(id);
            expect(self().getEquippedItem('main_hand')?.itemId).toBe(id);
            expect(self().bonuses.offensive.slash).toBe(95);
            expect(await examine()).toEqual(["Henning's own whip. It hums with a faint purple glow.", `Item: ${NEW}`]);
            const kept = JSON.parse(readFileSync(join(canon, 'item-additions.json'), 'utf8'));
            expect(kept.aliases).toMatchObject({ [OLD]: NEW, [`${OLD}:noted`]: `${NEW}:noted` });
            expect(kept.items[NEW]).toMatchObject({ file: 'added/harness.json' });
            expect(kept.items[OLD]).toBeUndefined();
        });

        it('is still there after a relog, and saved under its new key', async () => {
            await scene.relog(time);
            await time.advance(2);
            expect(await names()).toEqual(['Hennings whip']);
            expect(self().getEquippedItem('main_hand')?.itemId).toBe(id);
            const save = JSON.parse(readFileSync(join(saveDirectory(), `${scene.username}.json`), 'utf8'));
            expect(save.inventory.filter(Boolean)).toEqual([{ itemId: id, amount: 1, key: NEW }]);
        });

        describe('after a restart, from a save that still names the old key', () => {
            beforeAll(async () => {
                await scene.destroy();
                scene = await Scene.create({ seed: SEED });
                scene.placePlayer({ save: oldSave });
                ({ player, time } = await scene.begin());
                await time.advance(2);
            }, 180_000);

            it('loads the item it is now, held and wielded, and nothing is set aside', async () => {
                expect(await names()).toEqual(['Hennings whip']);
                expect(self().inventory.items.find(Boolean)?.itemId).toBe(id);
                expect(self().getEquippedItem('main_hand')?.itemId).toBe(id);
                expect(self().savedMetadata.unmappedItems).toBeUndefined();
                expect(await examine()).toEqual(["Henning's own whip. It hums with a faint purple glow.", `Item: ${NEW}`]);
            });
        });
    });
});

const describeWithLegacy = process.env.RUNEJS_LEGACY_CLIENT_DIR ? describe : describe.skip;

describeWithLegacy('a client that cannot show items added live', () => {
    const clientDir = process.env.RUNEJS_CLIENT_DIR;
    let scene: Scene;
    let shown: string[] = [];

    beforeAll(async () => {
        process.env.RUNEJS_CLIENT_DIR = process.env.RUNEJS_LEGACY_CLIENT_DIR;
        // The canon copy still holds the whip added above, as a restarted host's would.
        scene = await Scene.create({ seed: 43 });
        scene.placePlayer({ at: { x: 2725, y: 3492 } });
        const { player, time } = await scene.begin();
        for (let tick = 0; tick < 10 && !shown.some(line => line.includes('cannot show')); tick++) {
            shown = (await player.look()).chat.map(line => line.text);
            await time.advance(1);
        }
        await time.advance(12);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
        process.env.RUNEJS_CLIENT_DIR = clientDir;
    });

    it('is told why and turned away as it logs in', () => {
        expect(shown.join(' ')).toContain('items your client cannot show');
        expect(scene.world.playerOnline(scene.username)).toBe(false);
    });
});
