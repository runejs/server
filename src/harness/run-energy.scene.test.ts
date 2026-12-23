import { findItem, widgets } from '@engine/config/config-handler';
import { handleAdminRequest } from '@server/admin/admin-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

const SETTINGS_TAB = 11;
const RUN_BUTTON = 0;
const RUN_VARP = 173;

/**
 * Run energy: running spends it, standing brings it back, and the whip's Energy Drain takes a tenth of another
 * player's and gives it to the wielder.
 */
const named = (name: string) => (entity: { type: string; name: string | null }) =>
    entity.type === 'player' && entity.name?.toLowerCase() === name;

describe('running and resting', () => {
    const SEED = 51;
    const START = { x: 3090, y: 3530 };
    const ENERGY = 50;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: START, runEnergy: ENERGY, settings: { runEnabled: true } });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('spends energy while running and earns it back standing still', async () => {
        expect(scene.truth().player.runEnergy).toBe(ENERGY);
        await player.walkTo(START.x, START.y + 18);
        await time.advance(10);
        expect(scene.truth().player.position.y).toBe(START.y + 18);
        const afterRun = scene.truth().player.runEnergy;
        expect(afterRun).toBeLessThan(ENERGY);

        await time.advance(25);
        expect(scene.truth().player.runEnergy).toBeGreaterThan(afterRun);
    });
});

/** They take weight off whoever wears them, not whoever carries them (Jagex's Knowledge Base, article 1908, 2 November 2006). */
describe('the boots of lightness', () => {
    const START = { x: 3090, y: 3530 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 54 });
        scene.placePlayer({
            at: START,
            inventory: ['rs:boots_of_lightness', 'rs:rune_platebody'].map(key => ({ itemId: findItem(key)!.gameId, amount: 1 })),
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('take four kilograms and a half off when put on, and give them back when taken off', async () => {
        const self = scene.world.findPlayer(scene.username)!;
        const body = findItem('rs:rune_platebody')!.weight;
        const told = jest.spyOn(self.outgoingPackets, 'updateCarryWeight');
        expect(self.carryWeight).toBe(Math.round(body + 0.34));
        await player.click('item:0', 'Wear');
        await time.advance(2);
        expect(self.getEquippedItem('feet')).not.toBeNull();
        expect(self.carryWeight).toBe(Math.round(body - 4.5));
        expect(told).toHaveBeenLastCalledWith(Math.round(body - 4.5));
        self.unequipItem('feet');
        await time.advance(1);
        expect(self.carryWeight).toBe(Math.round(body + 0.34));
        told.mockRestore();
    });
});

describe('the whip on another player', () => {
    const SEED = 52;
    const FIRST = { x: 3090, y: 3530 };
    const SECOND = { x: 3092, y: 3530 };
    const SKILLS = { attack: 70, strength: 60, hitpoints: 60 };
    const ABYSSAL_WHIP = 4151;
    const WHIP_TAB = 93;
    const SPECIAL_BUTTON = 8;
    const FIRST_ENERGY = 50;
    const SECOND_ENERGY = 80;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: FIRST, skills: SKILLS, equipment: { main_hand: ABYSSAL_WHIP }, runEnergy: FIRST_ENERGY });
        scene.placeSecondPlayer({ at: SECOND, skills: SKILLS, runEnergy: SECOND_ENERGY, settings: { autoRetaliateEnabled: false } });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes a tenth of the struck player run energy and gives it to the wielder', async () => {
        const other = (await player.look(3)).entities.find(named(scene.secondUsername))!;
        const second = () => scene.truthOf(scene.secondUsername).player.runEnergy;
        // The special can miss; the bar holds two
        for (let attempt = 0; attempt < 2 && second() === SECOND_ENERGY; attempt++) {
            await player.openTab(0);
            await time.advance(1);
            await player.click(`widget:${(WHIP_TAB << 16) | SPECIAL_BUTTON}`);
            await player.click(other.ref, 'Attack');
            await time.advance(4);
        }
        expect(second()).toBe(SECOND_ENERGY - 10);
        expect(scene.truth().player.runEnergy).toBe(FIRST_ENERGY + 10);
    });
});

/**
 * An operator's grant: with unlimited running, the admin channel's run_energy fills the energy and running stops
 * costing any; taken away, running spends it again.
 */
describe('unlimited running', () => {
    const START = { x: 3090, y: 3530 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 53 });
        scene.placePlayer({ at: START, runEnergy: 1000, settings: { runEnabled: true } });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('fills the energy and keeps it full however far the player runs', async () => {
        expect(await handleAdminRequest({ op: 'run_energy', username: scene.username, unlimited: true })).toEqual({
            energy: 10000,
            unlimited: true,
        });
        await player.walkTo(START.x, START.y + 18);
        await time.advance(12);
        // The scene's view of the player gives run energy as the client shows it, in percent
        expect(scene.truth().player.runEnergy).toBe(100);
    });

    it('spends energy again once the grant is taken away', async () => {
        await handleAdminRequest({ op: 'run_energy', username: scene.username, unlimited: false });
        await player.walkTo(START.x, START.y);
        await time.advance(12);
        expect(scene.truth().player.runEnergy).toBeLessThan(100);
    });

    it('says so when run is clicked with no energy left, and puts the button out', async () => {
        const self = scene.world.findPlayer(scene.username)!;
        self.settings.runEnabled = false;
        self.setRunEnergy(0);
        await player.openTab(SETTINGS_TAB);
        await time.advance(1);
        await player.click(`widget:${(widgets.settingsTab << 16) | RUN_BUTTON}`);
        await time.advance(2);
        expect((await player.look(0)).chat.map(({ text }) => text)).toContain("You don't have enough energy left to run!");
        expect(self.settings.runEnabled).toBe(false);
        expect((await player.varp(RUN_VARP)).value).toBe(0);
    });
});
