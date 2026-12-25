import { findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Observation } from './clock';
import { FrameRecorder } from './frames';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { standBeside } from './util/stand-beside';

/**
 * Gnome cooking as Aluft Gianne teaches it: the cook book read by its index, his four dishes with what he gives for each, every one
 * shaped, baked, prepared on its screen, baked again and garnished by hand at the gnomes' cooker; then a bowl, and what goes wrong.
 */
describe('gnome cooking', () => {
    const COOKER = 'object:17131@2447,3510';
    /** Walked up to, it is used two ticks after the last step (item-on-object-arrivals.scene). */
    const BAKES_IN = 8;
    const CABINET = 'object:17132@2449,3512';
    const INVENTORY_TAB = 3;
    const BOOK = 27;
    const [BATTAS, BOWLS, CRUNCHIES] = [434, 435, 437];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let aluft: Npc;
    let seen: Observation[] = [];
    const frames = new FrameRecorder('gnome-cooking', "Gianne's cook book, and the screens of the battas, bowls and crunchies.");

    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.amount(gameId(key));
    const pack = () =>
        self()
            .inventory.items.flatMap(item => (item ? [item.itemId] : []))
            .sort((a, b) => a - b);
    const ids = (...keys: string[]) => keys.map(gameId).sort((a, b) => a - b);
    const said = () => seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    const xp = () => self().skills.cooking.exp;
    const widget = (id: number, child: number) => `widget:${(id << 16) | child}`;
    const item = (key: string) => `item:${self().inventory.findIndex(gameId(key))}`;
    const carry = async (...keys: string[]) => {
        self().inventory.clear();
        keys.forEach(key => self().giveItem(gameId(key)));
        await time.advance(1);
        seen = [];
    };
    const choose = async (key: string, option: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(item(key), option);
        await time.advance(2);
    };
    const useOn = async (key: string, target: string, wait: number) => {
        await choose(key, 'Use');
        const row = (await player.menuFor(target)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(target, row.option);
        await time.advance(wait);
    };
    /** Bakes one, and again for as long as it comes out burnt, with more dough to try: the roll is the game's own. */
    const halfBake = async ({ mould, raw, half, burnt, empties }: Record<'mould' | 'raw' | 'half' | 'burnt' | 'empties', string>) => {
        for (let tries = 0; tries < 20; tries++) {
            await useOn('rs:gianne_dough', item(mould), 1);
            await useOn(raw, COOKER, BAKES_IN);
            if (held(half) > 0) {
                return;
            }
            await choose(burnt, empties);
            expect(held(mould)).toBe(1);
            self().giveItem(gameId('rs:gianne_dough'));
        }
        throw new Error('never half baked');
    };
    const TRAY = {
        mould: 'rs:crunchy_tray',
        raw: 'rs:raw_crunchies',
        half: 'rs:half_baked_crunchy',
        burnt: 'rs:burnt_crunchies',
        empties: 'Empty Tray',
    };
    const TIN = { mould: 'rs:batta_tin', raw: 'rs:raw_batta', half: 'rs:half_baked_batta', burnt: 'rs:burnt_batta', empties: 'Empty Tin' };
    const BOWL = {
        mould: 'rs:gnomebowl_mould',
        raw: 'rs:raw_gnomebowl',
        half: 'rs:half_baked_bowl',
        burnt: 'rs:burnt_gnomebowl',
        empties: 'Empty Bowl',
    };
    const prepare = async (half: string, screen: number, button: number, shows: string): Promise<string> => {
        await choose(half, 'Prepare');
        expect((await player.look(0)).interfaces.screen).toBe(screen);
        await frames.capture(player, 0, shows);
        await player.click(widget(screen, button));
        return talkThrough(player, time, [], 20);
    };
    const talk = async (choices: string[] = []): Promise<string> => {
        await standBeside(scene, time, aluft);
        await player.click(`npc:${aluft.worldIndex}`, 'Talk-to');
        return talkThrough(player, time, choices, 160);
    };
    const bookText = async (): Promise<string> =>
        ((await player.interfaces()).widgets.screen ?? [])
            .filter(line => line.visible && line.text)
            .map(line => line.text)
            .join(' ')
            .replace(/<[^>]*>/g, '');

    beforeAll(async () => {
        scene = await Scene.create({ seed: 7806 });
        scene.placePlayer({ at: { x: 2448, y: 3508, level: 1 }, skills: { cooking: 45 } });
        aluft = await scene.spawnNpc('rs:aluft_gianne_snr', { x: 2449, y: 3507, level: 1 });
        ({ player, time } = await scene.begin());
        const advance = time.advance.bind(time);
        time.advance = async (ticks?: number) => {
            const result = await advance(ticks);
            seen.push(...result.observations);
            return result;
        };
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        frames.finish();
        await scene?.destroy();
    });

    beforeEach(() => {
        seen = [];
    });

    it('is taught by Aluft Gianne, whose cook book leads from its index to each dish and its picture', async () => {
        expect(findNpc('rs:aluft_gianne_snr')?.name).toBe('Aluft Gianne snr.');
        expect(await talk([`Ok, I'll give it a go.`])).toContain('Aluft hands you a cook book.');
        await choose('rs:gianne_s_cook_book', 'Read');
        expect((await player.look(0)).interfaces.screen).toBe(BOOK);
        expect(await bookText()).toMatch(/Gianne's Cook Book.*Gnome Bowls.*Gnome Battas/);
        await frames.capture(player, 0, 'The index: bowls and crunchies on the left page, battas on the right, pages 1 and 2.');
        // "Veg Ball", the fourth of the index, on its sixth line
        await player.click(widget(BOOK, 111));
        await time.advance(2);
        expect(await bookText()).toMatch(/Veg Ball.*As with all gnomebowl dishes,.*finding toads and worms/);
        await frames.capture(player, 0, 'The Veg Ball, its picture under its blue name, pages 9 and 10.');
        await player.click(widget(BOOK, 160));
        await time.advance(2);
        expect(await bookText()).toContain('Gnome Bowls');
        self().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 300_000);

    it('begins with Toad Crunchies, shaped, baked, prepared, baked again and garnished', async () => {
        expect(await talk()).toContain(
            `Aluft gives you two pairs of toad's legs, some gnome spice, some equa leaves, some dough and a crunchy tray.`,
        );
        expect([held('rs:toads_legs'), held('rs:gianne_dough'), held('rs:crunchy_tray')]).toEqual([2, 1, 1]);
        expect(await talk()).toContain(`Erm, I've not quite finished it yet.`);

        const before = xp();
        seen = [];
        await halfBake(TRAY);
        expect(said()).toEqual(expect.arrayContaining(['You put the Gianne dough into the crunchy tray.', 'You half-cook the crunchies.']));
        expect(
            await prepare('rs:half_baked_crunchy', CRUNCHIES, 91, 'The Toad Crunchies alone can be made: the others are black.'),
        ).toContain('This toad crunchy needs baking and garnishing with equa leaves.');
        expect([held('rs:half_made_crunchy:9581'), held('rs:toads_legs'), held('rs:gnome_spice')]).toEqual([1, 0, 1]);
        await useOn('rs:half_made_crunchy:9581', COOKER, BAKES_IN);
        expect(said()).toContain('You bake the crunchies.');
        expect(held('rs:crunchy_tray')).toBe(1);
        await useOn('rs:equa_leaves', item('rs:unfinished_crunchy:9582'), 2);
        expect(said()).toContain('You sprinkle the equa leaves over the gnome crunchies.');
        expect([held('rs:toad_crunchies'), held('rs:equa_leaves'), xp() - before]).toEqual([1, 0, 100]);
    }, 600_000);

    it('goes on through his other three to his recommendation, and a hundred of his dough', async () => {
        expect(await talk()).toContain('Aluft gives you two bars of chocolate, some chocolate dust, and some dough.');
        await halfBake(TRAY);
        await prepare('rs:half_baked_crunchy', CRUNCHIES, 114, 'The Choc Chip Crunchies can be made.');
        await useOn('rs:half_made_crunchy', COOKER, BAKES_IN);
        await useOn('rs:chocolate_dust', item('rs:unfinished_crunchy:9578'), 2);

        expect(await talk()).toContain(
            `Aluft gives you some cheese, some dough, some equa leaves, a pair of toad's legs and some more gnome spice.`,
        );
        const before = xp();
        await halfBake(TIN);
        expect(await prepare('rs:half_baked_batta', BATTAS, 102, 'The Toad Batta can be made.')).toContain(
            'This toad batta just requires baking to complete.',
        );
        await useOn('rs:half_made_batta:9482', COOKER, BAKES_IN);
        expect([held('rs:toad_batta'), held('rs:batta_tin'), xp() - before]).toEqual([1, 1, 152]);

        expect(await talk()).toContain(`Let's see if you can make a cheese and tomato batta next.`);
        await halfBake(TIN);
        await prepare('rs:half_baked_batta', BATTAS, 135, 'The Cheese and Tomato Batta can be made.');
        await useOn('rs:half_made_batta:9483', COOKER, BAKES_IN);
        await useOn('rs:equa_leaves', item('rs:unfinished_batta:9484'), 2);
        const over = await talk();
        expect(over).toContain(`You give Aluft the batta. He sniffs it then takes a bite...`);
        expect(over).toContain('Go and have a chat with him.');
        expect(over).toContain('Aluft Gianne gives you a voucher for 100 balls of Gianne Dough.');
        expect(held('rs:gianne_dough:noted')).toBe(100);
        expect(await talk()).not.toContain('voucher');
        expect(held('rs:gianne_dough:noted')).toBe(100);
        self().savedMetadata.gnomeTraining = { cooking: 7, cocktails: 6 };
        expect(await talk()).toContain('Blurberry tells me that you have finished training with him');
    }, 900_000);

    it('has a cabinet with the moulds and a knife for the taking, when there is room', async () => {
        await carry();
        await player.click(CABINET, 'Search');
        expect(await talkThrough(player, time, ['A gnome bowl'], 20)).toContain('You take a gnome bowl from the cupboard.');
        expect(pack()).toEqual(ids('rs:gnomebowl_mould'));
        await carry(...new Array<string>(28).fill('rs:logs'));
        await player.click(CABINET, 'Search');
        expect(await talkThrough(player, time, ['A knife'], 20)).toContain(`You'll need to clear some space in your backpack`);
        expect(held('rs:knife')).toBe(0);
    }, 200_000);

    it('makes a chocolate bomb, which takes two pots of cream and chocolate dust to finish', async () => {
        await carry('rs:gnomebowl_mould', 'rs:gianne_dough', ...new Array<string>(4).fill('rs:chocolate_bar'), 'rs:equa_leaves');
        const before = xp();
        await halfBake(BOWL);
        expect(said()).toContain('You use the mould to shape the dough into a rough bowl.');
        await prepare('rs:half_baked_bowl', BOWLS, 122, 'The Chocolate Bomb can be made.');
        await useOn('rs:half_made_bowl:9563', COOKER, BAKES_IN);
        expect(pack()).toEqual(ids('rs:unfinished_bowl:9564', 'rs:gnomebowl_mould'));
        self().giveItem(gameId('rs:pot_of_cream'));
        self().giveItem(gameId('rs:chocolate_dust'));
        await time.advance(1);
        seen = [];
        await useOn('rs:pot_of_cream', item('rs:unfinished_bowl:9564'), 2);
        expect(said()).toEqual(['You need 2 pots of cream and chocolate dust to finish this dish.']);
        self().giveItem(gameId('rs:pot_of_cream'));
        await time.advance(1);
        await useOn('rs:chocolate_dust', item('rs:unfinished_bowl:9564'), 2);
        expect(pack()).toEqual(ids('rs:chocolate_bomb', 'rs:gnomebowl_mould'));
        expect(xp() - before).toBe(190);
    }, 400_000);

    it('bakes nothing a second time without room for the mould', async () => {
        await carry('rs:half_made_batta:9482', ...new Array<string>(27).fill('rs:logs'));
        await useOn('rs:half_made_batta:9482', COOKER, BAKES_IN);
        expect(said()).toEqual(["You don't have enough inventory space."]);
        expect(held('rs:half_made_batta:9482')).toBe(1);
    }, 120_000);
});
