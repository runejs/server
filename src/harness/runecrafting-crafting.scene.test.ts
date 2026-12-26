import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { trainedTo } from './util/trained-to';

/**
 * Binding runes at an altar, as the client shows it: OSRS recording 822 (r224, ticks 202-208) plays the player's
 * animation 791, graphic 186 at height 92 and sound 2710 once, with "You bind the temple's power into Air Runes." on
 * every craft. Rune essence is used before pure, never both at once (Lost City 377's `runecraft_count_essence`);
 * with neither, a message box names what the altar takes. The Mind altar needs level 2 (OSRS wiki: Runecraft).
 */
const id = (key: string): number => findItem(key)!.gameId;
const AIR_TEMPLE = { x: 2843, y: 4832 };
const MIND_TEMPLE = { x: 2793, y: 4830 };

const ofType = (observations: Observation[], type: string) => observations.filter(o => o.type === type);

describe('binding runes at an altar', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) =>
        self()
            .inventory.items.filter(item => item?.itemId === id(key))
            .reduce((sum, item) => sum + item!.amount, 0);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 31 });
        scene.placePlayer({
            at: AIR_TEMPLE,
            skills: { runecrafting: 1 },
            inventory: [...Array(5).fill(id('rs:rune_essence')), ...Array(3).fill(id('rs:pure_essence'))],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const altar = async () => (await player.look(10)).entities.find(e => e.type === 'object' && e.name === 'Altar')!;

    it('binds the rune essence first, with the animation, the graphic, the sound and the message', async () => {
        const target = await altar();
        await player.click(target.ref, 'Craft-rune');
        const seen: Observation[] = [];
        for (let tick = 0; tick < 8 && count('rs:air_rune') === 0; tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(count('rs:air_rune')).toBe(5);
        expect(count('rs:rune_essence')).toBe(0);
        expect(count('rs:pure_essence')).toBe(3);
        expect(ofType(seen, 'self.animation').map(o => o.id)).toContain(791);
        expect(ofType(seen, 'self.graphic')).toContainEqual(expect.objectContaining({ id: 186, height: 92, delay: 0 }));
        // The sound packet's second byte is how many times it plays: once
        expect(ofType(seen, 'message.PlaySound')).toContainEqual(expect.objectContaining({ soundId: 2710, volume: 1 }));
        expect(ofType(seen, 'message.ReceiveChatboxMessage').map(o => o.message)).toContain("You bind the temple's power into Air Runes.");
    });

    it('binds the pure essence next, used on the altar', async () => {
        await time.advance(3);
        const target = await altar();
        const slot = self().inventory.items.findIndex(item => item?.itemId === id('rs:pure_essence'));
        await player.click(`item:${slot}`, 'Use');
        await player.click(target.ref);
        for (let tick = 0; tick < 8 && count('rs:pure_essence') > 0; tick++) {
            await time.advance(1);
        }
        expect(count('rs:pure_essence')).toBe(0);
        expect(count('rs:air_rune')).toBe(8);
    });

    it('says what the altar takes, in a message box, when the player has none', async () => {
        await time.advance(3);
        const target = await altar();
        await player.click(target.ref, 'Craft-rune');
        await time.advance(4);
        const views = await player.interfaces();
        const lines = Object.values(views.widgets)
            .flat()
            .filter(w => w?.visible && w.text)
            .map(w => w!.text);
        expect(lines).toContain('You do not have any rune essences to bind.');
    });

    it('needs Runecrafting level 2 for mind runes', async () => {
        self().teleport(new Position(MIND_TEMPLE.x, MIND_TEMPLE.y, 0));
        self().inventory.add({ itemId: id('rs:rune_essence'), amount: 1 });
        await time.advance(3);
        const target = await altar();
        await player.click(target.ref, 'Craft-rune');
        const box = async () =>
            Object.values((await player.interfaces()).widgets)
                .flat()
                .filter(w => w?.visible && w.text)
                .map(w => w!.text)
                .join(' ');
        // The walk to the altar first
        for (let tick = 0; tick < 12 && !(await box()).includes('Runecrafting level'); tick++) {
            await time.advance(1);
        }
        expect(await box()).toContain('You need a Runecrafting level of at least 2 to craft Mind rune.');
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        expect(count('rs:mind_rune')).toBe(0);
        expect(count('rs:rune_essence')).toBe(1);
        // At level 2 the same click binds it
        trainedTo(self(), 'runecrafting', 2);
        await player.click(target.ref, 'Craft-rune');
        for (let tick = 0; tick < 8 && count('rs:mind_rune') === 0; tick++) {
            await time.advance(1);
        }
        expect(count('rs:mind_rune')).toBe(1);
    });
});
