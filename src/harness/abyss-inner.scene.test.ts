import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import { altars } from '@plugins/skills/runecrafting/runecrafting-constants';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { atFeet, fillPack } from './util/full-pack';

/**
 * The Abyss's inner ring. Its rifts (the 435's 7129-7141, "Exit-through") lead to their altars with no talisman
 * (OSRS wiki: Abyss); the cosmic, law and death rifts need their quests and say so, and the law rift takes no weapons; the blood and soul
 * rifts say "A strange power blocks your exit." (wiki: Transcript:Blood rift, historical). The Dark mage stands at the
 * centre (wiki: 3039, 4834) and repairs worn pouches, in the bank too, and replaces a lost Abyssal book. A tiara put
 * on in the Abyss keeps its layout: both live in varp 491 (varbits 607-619 and 625).
 */
const id = (key: string): number => findItem(key)!.gameId;
// Tiles of the inner ring's walkway, beside what each test uses (the "Abyssal rift" scenery blocks the mage's south side)
const BESIDE_DARK_MAGE = new Position(3039, 4835, 0);
const BESIDE_RIFT: Record<string, Position> = {
    'Air rift': new Position(3049, 4826, 0),
    'Blood rift': new Position(3026, 4834, 0),
    'Cosmic rift': new Position(3027, 4838, 0),
    'Law rift': new Position(3050, 4839, 0),
    'Death rift': new Position(3050, 4838, 0),
};
const said = (observations: Observation[]) =>
    observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));

describe('the Abyss, inner ring', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => ({ x: self().position.x, y: self().position.y });

    beforeAll(async () => {
        scene = await Scene.create({ seed: 59, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: BESIDE_DARK_MAGE.x, y: BESIDE_DARK_MAGE.y }, inventory: [id('rs:air_tiara')] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** Stands the player beside a rift, so it is on screen, and gives it. */
    const rift = async (name: string) => {
        self().teleport(BESIDE_RIFT[name]);
        await time.advance(2);
        return (await player.look(6)).entities.find(e => e.type === 'object' && e.name === name);
    };

    it('keeps the Abyss layout when a tiara is put on, and the tiara still lights its ruins', async () => {
        // Layout 7 of the twelve (varbit 625, bits 18-29 of varp 491)
        self().outgoingPackets.updateClientConfig(491, 7 << 18);
        await time.advance(1);
        await player.click('item:0', 'Wear');
        await time.advance(2);
        expect((await player.varp(491)).value).toBe((7 << 18) | 1);
    });

    it('takes a player through the air rift to the air altar', async () => {
        const air = (await rift('Air rift'))!;
        expect(air).toBeDefined();
        await player.click(air.ref, 'Exit-through');
        for (let tick = 0; tick < 20 && at().y < 4900 && Math.abs(at().x - 2841) > 20; tick++) {
            await time.advance(1);
        }
        expect(at()).toEqual({ x: 2841, y: 4830 });
    });

    const boxText = async () => (await new Conversation(player, time).text()).join(' ');
    /** Clicks a rift and gives what its box says, or nothing where it lets the player through. */
    const answers = async (name: string): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        await player.click((await rift(name))!.ref, 'Exit-through');
        for (let tick = 0; tick < 15 && !(await boxText()) && at().x > 3000; tick++) {
            await time.advance(1);
        }
        return boxText();
    };

    it('keeps the blood rift shut', async () => {
        const blood = (await rift('Blood rift'))!;
        await player.click(blood.ref, 'Exit-through');
        const seen: Observation[] = [];
        for (let tick = 0; tick < 15; tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(said(seen)).toContain('A strange power blocks your exit.');
    });

    it.each([
        ['Cosmic rift', 'Lost City'],
        ['Law rift', 'Troll Stronghold'],
        ['Death rift', "Mourning's End Part II"],
    ])('says at the %s which quest it wants', async (name, quest) => {
        expect(await answers(name)).toContain(`You must complete ${quest} before you can enter this rift.`);
        expect(at().x).toBeGreaterThan(3000);
        expect(at().y).toBeLessThan(4900);
    });

    it('takes nobody with a weapon to holy Entrana, and whoever has none', async () => {
        self().getQuest('rs:troll_stronghold').complete = true;
        self().inventory.add({ itemId: id('rs:bronze_dagger'), amount: 1 });
        expect(await answers('Law rift')).toContain('NO WEAPONS OR ARMOUR are permitted on holy Entrana AT ALL.');
        expect(at().y).toBeLessThan(4900);
        self().inventory.remove(self().inventory.findIndex(id('rs:bronze_dagger')));
        await answers('Law rift');
        const { entrances } = altars.get('law')!;
        expect(entrances.some(entrance => entrance.equals(self().position))).toBe(true);
    });

    it('takes one who has been to Zanaris through the cosmic rift, to the cosmic altar', async () => {
        self().setQuestProgress('rs:lost_city', 'complete');
        await time.advance(3);
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        await player.click((await rift('Cosmic rift'))!.ref, 'Exit-through');
        const { entrances } = altars.get('cosmic')!;
        const arrived = () => entrances.some(entrance => entrance.equals(self().position));
        for (let tick = 0; tick < 15 && !arrived(); tick++) {
            await time.advance(1);
        }
        expect(arrived()).toBe(true);
    });

    it("repairs a worn pouch, in the bank too, through the Dark mage's help", async () => {
        self().teleport(BESIDE_DARK_MAGE);
        self().inventory.add({ itemId: id('rs:giant_pouch:5515'), amount: 1 });
        self().bank.add({ itemId: id('rs:large_pouch:5513'), amount: 1 });
        self().bank.add({ itemId: id('rs:abyssal_book'), amount: 1 });
        self().savedMetadata.essencePouches = {
            giant: { count: 0, essence: null, wear: 500 },
            large: { count: 0, essence: null, wear: 450 },
        };
        await time.advance(3);
        const mage = (await player.look(15)).entities.find(e => e.type === 'npc' && e.name === 'Dark mage')!;
        expect(mage).toBeDefined();
        await player.click(mage.ref, 'Talk-to');
        const lines = await talkThrough(player, time, ['I need your help with something...', 'Can you repair my pouches?'], 80);
        expect(lines).toContain('A simple transfiguration spell should resolve that for you. Now leave me be!');
        expect(self().inventory.has(id('rs:giant_pouch'))).toBe(true);
        expect(self().bank.items.some(item => item?.itemId === id('rs:large_pouch'))).toBe(true);
        expect(self().savedMetadata.essencePouches.giant.wear).toBe(0);
    });

    it('gives another Abyssal book to a player who has lost theirs', async () => {
        self().bank.items.forEach((item, slot) => item?.itemId === id('rs:abyssal_book') && self().bank.remove(slot));
        await time.advance(1);
        const mage = (await player.look(15)).entities.find(e => e.type === 'npc' && e.name === 'Dark mage')!;
        await player.click(mage.ref, 'Talk-to');
        await talkThrough(player, time, ['I need your help with something...', 'Can I have another Abyssal book?'], 80);
        expect(self().inventory.has(id('rs:abyssal_book'))).toBe(true);
    });

    it('leaves it at the feet of a player with a full pack', async () => {
        self().interfaceState.closeAllSlots();
        fillPack(self());
        await time.advance(2);
        const mage = (await player.look(15)).entities.find(e => e.type === 'npc' && e.name === 'Dark mage')!;
        await player.click(mage.ref, 'Talk-to');
        await talkThrough(player, time, ['I need your help with something...', 'Can I have another Abyssal book?'], 80);
        expect(self().inventory.has(id('rs:abyssal_book'))).toBe(false);
        expect(atFeet(self(), 'rs:abyssal_book')).toBe(1);
    });
});
