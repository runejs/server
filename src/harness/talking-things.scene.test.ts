import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { SentToPlayer } from './util/sent';

const id = (key: string) => findItem(key)!.gameId;
const chat = (observations: Observation[]): string[] =>
    observations.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));

/**
 * Six clicks with nobody's name on them: Draynor's guard up a tree, Zanaris' dairy cow, Ali the Leaflet Dropper, Tindel
 * Marchant, the Desert Phoenix and Pollnivneach's camels.
 */
describe('things that answer back', () => {
    const TREE = 10041;
    const COW = 12111;
    const INVENTORY_TAB = 3;
    // By the tree, with room for the NPCs brought to it
    const AT = { x: 3084, y: 3246 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;
    let sent: SentToPlayer;
    let ali: Npc;
    let tindel: Npc;
    let phoenix: Npc;
    let camel: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const amount = (key: string) => self().inventory.amount(id(key));
    const object = async (objectId: number): Promise<string> =>
        (await player.look(8)).entities.find(({ type, id: entity }) => type === 'object' && entity === objectId)!.ref;
    const onTree = async (option: string, ticks: number): Promise<Observation[]> => {
        await player.click(await object(TREE), option);
        return (await time.advance(ticks)).observations;
    };
    const onNpc = async (npc: Npc, option: string, ticks: number): Promise<Observation[]> => {
        await player.click(`npc:${npc.worldIndex}`, option);
        return (await time.advance(ticks)).observations;
    };
    const closeAll = async () => {
        self().interfaceState.closeAllSlots();
        await time.advance(2);
    };
    const beside = async ({ position: { x, y } }: Npc) => {
        self().teleport(new Position(x - 1, y, 0));
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 5 });
        scene.placePlayer({ at: AT, skills: { thieving: 99 } });
        const spawn = (key: string, x: number, y: number) => scene.spawnNpc(key, { x, y }, 'SOUTH', { respawn: false });
        ali = await spawn('rs:ali_the_leaflet_dropper', 3081, 3247);
        tindel = await spawn('rs:tindel_marchant', 3081, 3250);
        phoenix = await spawn('rs:desert_phoenix', 3078, 3247);
        camel = await spawn('rs:ali_the_camel', 3078, 3250);
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
        sent = new SentToPlayer(self(), scene.world);
        await time.advance(2);
        await player.openTab(INVENTORY_TAB);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('sends whoever hails the man up the tree to the guard by the bank', async () => {
        await onTree('Talk to', 4);
        const said = (await talk.through([])).join(' ');
        expect(said).toContain("I'm trying to observe a suspect. Leave me alone!");
        expect(said).toContain('the one by the bank door');
    });

    it('buys a stew for him, whose bowl falls 25 ticks later', async () => {
        self().giveItem(id('rs:stew'));
        await time.advance(1);
        await onTree('Talk to', 3);
        await talk.through(['Ok, take the stew!']);
        expect([amount('rs:stew'), amount('rs:coins')]).toEqual([0, 30]);
        await onTree('Talk to', 2);
        await talk.until('I think I should leave him in peace to finish his stew!');
        await closeAll();
        await time.advance(25);
        const [ate, dropped] = [2393, 2739].map(sound => sent.sounds.find(({ id: heard }) => heard === sound)!.tick);
        expect(dropped - ate).toBe(25);
        expect((await player.look(8)).groundItems.map(({ id: item }) => item)).toContain(id('rs:bowl'));
    });

    it('cries out at an axe, and gives no logs', async () => {
        self().giveItem(id('rs:bronze_axe'));
        await time.advance(1);
        await onTree('Chop down', 6);
        expect(sent.sounds.filter(({ id: heard }) => heard === 513)).toHaveLength(1);
        expect(await talk.text()).toContain('Guard');
        expect(amount('rs:logs')).toBe(0);
        await closeAll();
    });

    it('hands out one flyer to a player, who can read it, and shouts for the shops', async () => {
        const shouts = jest.spyOn(ali, 'say');
        await beside(ali);
        await onNpc(ali, 'Take-flyer', 2);
        await talk.through([]);
        expect(amount('rs:al_kharid_flyer')).toBe(1);
        await onNpc(ali, 'Take-flyer', 2);
        await talk.until('Look at the flyer you already have!');
        await closeAll();
        await player.click(`item:${self().inventory.findIndex(id('rs:al_kharid_flyer'))}`, 'Read');
        await talk.until('Come to the Al Kharid Market place!');
        await talk.click('Click here to continue');
        await talk.until('You notice that the money off voucher is out of date.');
        await closeAll();
        shouts.mockClear();
        await time.advance(34);
        expect(shouts).toHaveBeenCalledTimes(4);
    });

    it('finds out what a rusty sword was, for 100 coins', async () => {
        await beside(tindel);
        self().inventory.clear();
        await onNpc(tindel, 'Sword give', 2);
        await talk.until("you don't seem to have any swords that need to be identified.");
        await closeAll();
        self().giveItem(id('rs:rusty_sword'));
        self().giveItem({ itemId: id('rs:coins'), amount: 150 });
        await time.advance(1);
        await onNpc(tindel, 'Sword give', 2);
        await talk.until('You hand Tindel 100 coins plus the rusty sword.');
        // The box with two pictures, one line
        expect((await player.look(0)).interfaces.chatbox).toBe(101);
        expect([amount('rs:rusty_sword'), amount('rs:coins')]).toEqual([0, 50]);
        const said = (await talk.through([])).join(' ');
        expect(said).toContain('it turned out to be');
        expect(said).toContain('Tindel gives you');
        expect(self().inventory.items.filter(item => item !== null)).toHaveLength(2);
    });

    it('loses a feather to a thief, who may have only one', async () => {
        await beside(phoenix);
        const grabbed = await onNpc(phoenix, 'Grab-feather', 4);
        expect(chat(grabbed)).toEqual(
            expect.arrayContaining(["You attempt to grab the phoenix's tail-feather.", 'You grab a tail-feather.']),
        );
        expect(grabbed.some(({ type, id: animation }) => type === 'self.animation' && animation === 881)).toBe(true);
        expect(amount('rs:phoenix_feather')).toBe(1);
        expect(chat(await onNpc(phoenix, 'Grab-feather', 3))).toContain('You already have a phoenix tail-feather.');
    });

    it('answers a remark only for whoever wears a camulet', async () => {
        await beside(camel);
        await onNpc(camel, 'Pet', 2);
        expect(await talk.through([])).not.toContain('Ali the Camel');
        self().equipment.set(2, { itemId: id('rs:camulet'), amount: 1 });
        await onNpc(camel, 'Pet', 2);
        expect(await talk.through([])).toContain('Ali the Camel');
    });

    it("has Zanaris' dairy cow complain", async () => {
        self().teleport(new Position(2434, 4450, 0));
        await time.advance(3);
        await player.click(await object(COW), 'Talk-to');
        await time.advance(3);
        await talk.until('What are yooo interrupting me for?');
    });
});
