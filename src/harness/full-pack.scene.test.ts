import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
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
 * Fletching's own cases are in its scene.
 */
describe('with a full pack', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let man: Npc;
    let sheep: Npc;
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
        scene.placePlayer({ at: { x: 3222, y: 3219 }, skills: { magic: 99, thieving: 60, hitpoints: 99 } });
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
});
