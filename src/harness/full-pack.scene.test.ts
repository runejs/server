import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { atFeet, fillPack } from './util/full-pack';

const SPELLBOOK = 192;
const HIGH_ALCHEMY = 26;
const ENCHANT_BOLTS = 595;
const BOLT_SCREEN = 432;
const OPAL_BOLTS = 93;

/**
 * What a player gets with no room for it falls at their feet, as Lost City's engine has it (InvOps.ts INV_ADD), and is
 * never lost: with something used up for it (a spell on a stack), and with nothing used up (a pocket, a sheep).
 * Crops refuse instead, in Lost City's words. Fletching's own cases are in its scene.
 */
describe('with a full pack', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let man: Npc;
    let sheep: Npc;
    let chef: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) => self().inventory.amount(gameId(key));
    const until = async (done: () => boolean | Promise<boolean>, ticks: number) => {
        for (let tick = 0; tick < ticks && !(await done()); tick++) {
            await time.advance(1);
        }
    };
    const npcRef = async (npc: Npc) =>
        (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!.ref;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 110 });
        man = await scene.spawnNpc('rs:man', { x: 3222, y: 3221 }, 'SOUTH');
        sheep = await scene.spawnNpc('rs:sheep', { x: 3220, y: 3220 }, 'SOUTH');
        chef = await scene.spawnNpc('rs:head_chef', { x: 3218, y: 3221 }, 'SOUTH');
        scene.spawnObject({ id: 313, at: { x: 3224, y: 3217 } });
        scene.spawnObject({ id: 5581, at: { x: 3219, y: 3217 } });
        scene.placePlayer({ at: { x: 3222, y: 3219 }, skills: { magic: 99, thieving: 60, hitpoints: 99, cooking: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    // A screen left open covers the view
    beforeEach(async () => {
        self().interfaceState.closeAllSlots();
        await time.advance(2);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('refuses to take an item or to take one off, each in its own words', async () => {
        fillPack(self(), {});
        const { x, y, level } = self().position;
        self().instance.spawnWorldItem(gameId('rs:bones'), new Position(x, y - 1, level), { owner: self(), expires: 50 });
        self().equipment.set(3, { itemId: gameId('rs:bronze_dagger'), amount: 1 });
        await time.advance(2);
        const bones = (await player.look(3)).groundItems.find(({ id }) => id === gameId('rs:bones'))!;
        await clickInView(player, time, bones.ref, 'Take');
        await time.advance(4);
        self().unequipItem('main_hand');
        await time.advance(1);
        expect((await player.look(0)).chat.slice(-2).map(({ text }) => text)).toEqual([
            "You don't have enough inventory space to hold that item.",
            "You don't have enough free inventory space to do that.",
        ]);
        expect([count('rs:bones'), count('rs:bronze_dagger')]).toEqual([0, 0]);
        self().equipment.clear();
    });

    it('drops the coins of High Level Alchemy cast on one of a stack', async () => {
        fillPack(self(), { 'rs:nature_rune': 5, 'rs:fire_rune': 20, 'rs:rune_arrow': 10 });
        await player.openTab(6);
        await time.advance(1);
        await player.click(`widget:${(SPELLBOOK << 16) | HIGH_ALCHEMY}`);
        await time.advance(1);
        await player.openTab(3);
        await time.advance(1);
        const slot = `item:${self().inventory.findIndex(gameId('rs:rune_arrow'))}`;
        const row = (await player.menuFor(slot)).menu.find(each => each.option.startsWith('Cast'))!;
        await player.click(slot, row.option);
        await time.advance(6);
        expect(count('rs:rune_arrow')).toBe(9);
        expect(count('rs:coins')).toBe(0);
        expect(atFeet(self(), 'rs:coins')).toBeGreaterThan(0);
    });

    it('drops the bolts enchanted from a bigger stack', async () => {
        fillPack(self(), { 'rs:air_rune': 10, 'rs:cosmic_rune': 5, 'rs:opal_bolt': 15 });
        await player.openTab(6);
        await time.advance(1);
        await player.click(`widget:${(SPELLBOOK << 16) | ENCHANT_BOLTS}`);
        await until(async () => (await player.look(0)).interfaces.screen === BOLT_SCREEN, 6);
        await player.click(`widget:${(BOLT_SCREEN << 16) | OPAL_BOLTS}`);
        await time.advance(3);
        expect(count('rs:opal_bolt')).toBe(5);
        expect(atFeet(self(), 'rs:opal_bolts_e')).toBe(10);
    });

    it('drops what comes out of a pocket', async () => {
        fillPack(self());
        const before = self().skills.thieving.exp;
        const earned = () => self().skills.thieving.exp > before;
        for (let attempt = 0; attempt < 12 && !earned(); attempt++) {
            await clickInView(player, time, await npcRef(man), 'Pickpocket');
            await until(earned, 10);
        }
        expect(earned()).toBe(true);
        // Beside the coins of the alchemy, if they still lie on this tile
        expect(count('rs:coins')).toBe(0);
        expect(atFeet(self(), 'rs:coins') % 3).toBe(0);
        expect(atFeet(self(), 'rs:coins')).toBeGreaterThan(0);
    });

    it('drops the wool of a shorn sheep', async () => {
        fillPack(self(), { 'rs:shears': 1 });
        const dropped = () => atFeet(self(), 'rs:wool') > 0;
        for (let attempt = 0; attempt < 10 && !dropped(); attempt++) {
            await player.openTab(3);
            await time.advance(1);
            await player.click(`item:${self().inventory.findIndex(gameId('rs:shears'))}`, 'Use');
            await time.advance(1);
            const ref = await npcRef(sheep);
            const row = (await player.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
            await player.click(ref, row.option);
            await until(dropped, 8);
        }
        expect(atFeet(self(), 'rs:wool')).toBe(1);
        expect(count('rs:wool')).toBe(0);
    });

    it('leaves wheat standing, and says there is no carrying more', async () => {
        fillPack(self());
        const chat = async () => (await player.look(0)).chat.map(line => line.text);
        await clickInView(player, time, 'object:313@3224,3217', 'Pick');
        await until(async () => (await chat()).includes("You can't carry any more grain."), 10);
        expect(await chat()).toContain("You can't carry any more grain.");
        expect(count('rs:grain')).toBe(0);
        expect((await player.look(10)).entities.some(entity => entity.type === 'object' && entity.id === 313 && entity.at.x === 3224)).toBe(
            true,
        );
    });

    it('drops the axe taken from the logs', async () => {
        fillPack(self());
        await clickInView(player, time, 'object:5581@3219,3217', 'Take-axe');
        await until(() => atFeet(self(), 'rs:bronze_axe') > 0, 10);
        expect(atFeet(self(), 'rs:bronze_axe')).toBe(1);
    });

    it("drops the head chef's spare hood", async () => {
        fillPack(self(), { 'rs:cooking_cape': 1 });
        await clickInView(player, time, await npcRef(chef), 'Talk-to');
        await talkThrough(player, time, ['Yes please.', 'Hood']);
        expect(atFeet(self(), 'rs:cooking_hood')).toBe(1);
        expect(count('rs:cooking_hood')).toBe(0);
    });
});
