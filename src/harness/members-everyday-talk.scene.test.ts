import { findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** People of the members' lands with everyday talk, one at a time beside the player. */
describe("everyday talk in the members' lands", () => {
    const SHOP = 300;
    const BESIDE = new Position(3224, 3218, 0);

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let npc: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => self().inventory.amount(gameId(key));

    const talkTo = async (key: string, choices: string[] = []): Promise<string> => {
        self().interfaceState.closeAllSlots();
        npc = await scene.world.spawnNpc(key, BESIDE, 'WEST', 0, null, { respawn: false });
        await time.advance(2);
        await clickInView(player, time, `npc:${npc.worldIndex}`, 'Talk-to');
        const said = await talkThrough(player, time, choices, 160);
        await time.advance(1);
        return said;
    };
    const leave = async (): Promise<void> => {
        npc.kill(false);
        await time.advance(1);
    };
    const hears = async (key: string, line: string, choices: string[] = []): Promise<void> => {
        expect(await talkTo(key, choices)).toContain(line);
        await leave();
    };
    const opens = async (key: string, title: string, choices: string[]): Promise<void> => {
        await talkTo(key, choices);
        expect((await player.look(0)).interfaces.screen).toBe(SHOP);
        expect(((await player.interfaces()).widgets.screen ?? []).map(({ text }) => text)).toContain(title);
        await leave();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 91 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('opens the shops', async () => {
        await opens('rs:fionella', 'Legends Guild General Store.', ['Yes please. What are you selling?']);
        await opens('rs:siegfried_erkle', 'Legends Guild Shop of Useful Items.', ['Do you sell Silverlight?', 'What are you selling?']);
        await opens('rs:bedabin_nomad', 'Bedabin Village Bartering', ['Where is the Shantay Pass?', 'What do you have to sell?']);
        await talkTo('rs:roachey', ['Yes please.']);
        expect((await player.look(0)).interfaces.screen).toBe(SHOP);
        await leave();
        await talkTo('rs:chadwell', [`Let's see what you've got.`]);
        expect((await player.look(0)).interfaces.screen).toBe(SHOP);
        await leave();
        await talkTo('rs:jukat', ['Yes please.']);
        expect((await player.look(0)).interfaces.screen).toBe(SHOP);
        await leave();
    }, 240_000);

    it("no longer has Silverlight in the Legends' Guild, as since August 2006", () => {
        const sold = findShop('rs:shop/legendsguildshop')!.container.items.map(item => item?.itemId);
        expect(sold).toContain(gameId('rs:mithril_seeds'));
        expect(sold).not.toContain(gameId('rs:silverlight'));
    });

    it("has Camelot's knights point to the King", async () => {
        await hears('rs:sir_lucan', 'Talk to the King then adventurer.');
        await hears('rs:sir_palomedes', 'asking the King if he has any tasks for you.');
        await hears('rs:sir_pelleas', 'I believe he has a quest at the moment.');
        await hears('rs:sir_tristram', 'a weird way of saying hello');
    }, 240_000);

    it("turns a stranger away from the arena, and sells the barman's beer", async () => {
        await hears('rs:khazard_guard', 'This area is restricted, leave now!');
        await hears('rs:khazard_guard:255', 'Get out of my house stranger.');
        await hears('rs:khazard_guard:256', 'Get off our land.');
        await hears('rs:local', 'There are some rich folk fighting tomorrow.');
        await hears('rs:khazard_barman', `I don't have enough money with me.`, [`I'll have a beer please.`]);
        self().giveItem({ itemId: gameId('rs:coins'), amount: 2 });
        await hears('rs:khazard_barman', `There you go, that's two gold coins.`, [`I'll have a beer please.`]);
        expect([held('rs:coins'), held('rs:beer')]).toEqual([0, 1]);
    }, 240_000);

    it('has the rest say theirs', async () => {
        await hears('rs:bedabin_nomad_guard', 'Orders of Al Shabim.');
        await hears('rs:sigbert_the_adventurer', 'Salarin the twisted.', [`Why what's down there?`]);
        await hears('rs:wizard_frumscone', 'Do you like my magic Zombies?');
        await hears('rs:holgart:700', 'Just smell that sea air');
        await hears('rs:digsite_workman', 'Earth Sciences certificate', ['Can I dig around here?', 'Appropriate exam level?']);
        await hears('rs:gunnjorn', 'in a clockwise direction.');
        await hears('rs:gerald', 'The last one was this big!');
        await hears('rs:achietties', "I've never heard of YOU.", [`I'm a hero, may I apply to join?`]);
        await hears('rs:caleb', 'a special and unique fish salad.', ['I see you are a chef, will you cook me anything?']);
        await hears('rs:lord_daquarius', 'Then begone knave');
        await hears('rs:anita', 'Anita is busy cleaning.');
        await hears('rs:fairy', '');
        await talkTo('rs:femi');
        expect((await player.look(0)).chat.at(-1)?.text).toBe('The little gnome is too busy to talk.');
        await leave();
    }, 240_000);

    it('has Hadley answer until the goodbye', async () => {
        const said = await talkTo('rs:hadley', [
            'What happened to the elf king?',
            'Where else is worth visiting around here?',
            'Thanks then, goodbye.',
        ]);
        expect(said).toContain('no one has managed to get in.');
        expect(said).toContain('the deceased elven queen Glarial.');
        expect(said).toContain('Enjoy your visit.');
        await leave();
    }, 240_000);

    it('has Colonel Radick fight whoever calls himself a foe', async () => {
        expect(await talkTo('rs:colonel_radick', ['Friend'])).toContain('Ok good to hear it.');
        await leave();
        expect(await talkTo('rs:colonel_radick', ['Foe!'])).toContain('Oh righty...');
        const attacks = jest.spyOn(npc, 'playAnimation');
        await time.advance(8);
        expect(attacks).toHaveBeenCalled();
        attacks.mockRestore();
        await leave();
    }, 240_000);
});
