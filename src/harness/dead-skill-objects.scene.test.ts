import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Objects that answered every click with "Nothing interesting happens.", each clicked once as a player would. */
describe('skill objects that did nothing', () => {
    const AT = { x: 3222, y: 3214 };
    /** Where the object of the test stands: a tile of its own each, since a picked one grows back on its tile. */
    const at = { x: AT.x + 1, y: AT.y };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) => self().inventory.items.filter(item => item?.itemId === gameId(key)).length;
    const chat = async () => (await player.look(0)).chat.map(line => line.text);

    /** Puts an object on the next free tile, with the player beside it. */
    const place = async (id: number) => {
        self().interfaceState.closeAllSlots();
        at.y += 1;
        self().teleport(new Position(AT.x, at.y, 0));
        await time.advance(2);
        await self().instance.spawnGameObject({ objectId: id, ...at, level: 0, type: 10, orientation: 0 });
        await time.advance(1);
    };

    /** Places an object, clicks its option and lets it play out. */
    const click = async (id: number, option: string, ticks: number) => {
        await place(id);
        await clickInView(player, time, `object:${id}@${at.x},${at.y}`, option);
        await time.advance(ticks);
    };
    const pack = (...keys: string[]) => {
        self().inventory.clear();
        for (const key of keys) {
            self().giveItem(gameId(key));
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 114 });
        scene.placePlayer({
            at: AT,
            skills: { attack: 7, crafting: 99, woodcutting: 99, hitpoints: 50 },
            equipment: { hands: gameId('rs:leather_gloves') },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('nettles are picked in gloves', async () => {
        pack();
        await click(1181, 'Pick', 5);
        expect(count('rs:nettles')).toBe(1);
        expect((await player.look(0)).self.position).toMatchObject(at);
        expect(await chat()).toContain('You pick a handful of nettles.');
    });

    it("Draynor Manor's cabbage is its own", async () => {
        pack();
        await click(11494, 'Pick', 4);
        expect([count('rs:cabbage:1967'), count('rs:cabbage')]).toEqual([1, 0]);
    });

    it('a dummy teaches a beginner five Attack experience a hit', async () => {
        const before = self().skills.attack.exp;
        await click(823, 'Attack', 4);
        expect(self().skills.attack.exp - before).toBeCloseTo(5);
        expect(await chat()).toContain('You hit the dummy.');
    });

    it('a cactus cut with a knife tops up a waterskin', async () => {
        pack('rs:knife', 'rs:waterskin_3');
        await place(2670);
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId('rs:knife'))}`, 'Use');
        await time.advance(1);
        const cactus = `object:2670@${at.x},${at.y}`;
        const row = (await player.menuFor(cactus)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(cactus, row.option);
        await time.advance(3);
        expect(count('rs:waterskin_4')).toBe(1);
        expect(await chat()).toContain('You top up your skin with water from the cactus.');
    });

    it('a winch is jammed', async () => {
        await click(255, 'Operate', 3);
        expect(await chat()).toContain("It seems the winch is jammed - I can't move it.");
    });

    it("a pottery oven's Fire asks what to fire", async () => {
        pack('rs:unfired_pot');
        // An oven is used from its east side only, two tiles long as it lies
        at.x = AT.x - 1;
        await click(11601, 'Fire', 1);
        // The choice of what to make stands in the slot of the level boxes, not of the conversations
        const asked = async () => (await player.look(0)).interfaces.dialogue === 306;
        for (let tick = 0; tick < 10 && !(await asked()); tick++) {
            await time.advance(1);
        }
        expect(await asked()).toBe(true);
    });
});
