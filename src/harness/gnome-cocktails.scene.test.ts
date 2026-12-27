import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import { FrameRecorder } from './frames';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { standBeside } from './util/stand-beside';
import { trainedTo } from './util/trained-to';

/**
 * Gnome cocktails made as Blurberry teaches them: the guide, his four lessons with what he gives for each, the fruit cut with
 * his knife, the drinks mixed on the shaker's screen and poured; then the two that are heated on the gnomes' cooker by Hudo's.
 */
describe('gnome cocktails', () => {
    const SCREEN = 436;
    const KNIFE_BOX = 140;
    const [SLICE, DICE] = [4, 5];
    const COOKER = { id: 17131, at: { x: 2447, y: 3510 } };
    const INVENTORY_TAB = 3;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let blurberry: Npc;
    let seen: Observation[] = [];
    const frames = new FrameRecorder('gnome-cocktails', "The cocktail screen, the knife's box and the boxes after them.");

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
    const cut = async (fruit: string, how: number, shows: string) => {
        await useOn('rs:knife', item(fruit), 2);
        expect((await player.look(0)).interfaces.dialogue ?? (await player.look(0)).interfaces.chatbox).toBe(KNIFE_BOX);
        await frames.capture(player, 0, shows);
        await player.click(widget(KNIFE_BOX, how));
        await time.advance(2);
    };
    /** Mixes one on the shaker's screen; returns the box that follows. */
    const mix = async (button: number, shows: string): Promise<string> => {
        await choose('rs:cocktail_shaker', 'Mix-cocktail');
        expect((await player.look(0)).interfaces.screen).toBe(SCREEN);
        await frames.capture(player, 0, shows);
        await player.click(widget(SCREEN, button));
        return talkThrough(player, time, [], 20);
    };
    const pour = async (mixed: string): Promise<string> => {
        await choose(mixed, 'Pour');
        return talkThrough(player, time, [], 20);
    };
    const talk = async (choices: string[] = []): Promise<string> => {
        await standBeside(scene, time, blurberry);
        await player.click(`npc:${blurberry.worldIndex}`, 'Talk-to');
        return talkThrough(player, time, choices, 160);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 7806 });
        scene.placePlayer({ at: { x: 2480, y: 3488, level: 1 }, skills: { cooking: 40 } });
        blurberry = await scene.spawnNpc('rs:blurberry', { x: 2480, y: 3490, level: 1 });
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

    it('are taught by Blurberry, who gives his guide and then what a Fruit Blast takes', async () => {
        expect(await talk([`Ok then I'll give it a go.`])).toContain('Take a look at the book then come and talk to me.');
        expect(pack()).toEqual(ids('rs:cocktail_guide'));
        expect(await talk()).toContain(
            'Blurberry gives you two lemons, one orange, one pineapple, a cocktail shaker, a glass and a knife.',
        );
        expect([held('rs:lemon'), held('rs:cocktail_glass'), held('rs:knife')]).toEqual([2, 1, 1]);
        expect(await talk()).toContain(`I don't know what you have there but it's no Fruit Blast!`);
    }, 300_000);

    it('are mixed from the pack on the shaker’s screen, garnished with cut fruit, and poured', async () => {
        const before = xp();
        expect(await mix(104, 'The Fruit Blast alone can be made: the others are black glasses with red names.')).toContain(
            'You just need to pour this into an empty cocktail glass and garnish with sliced lemon before serving.',
        );
        expect([held('rs:mixed_blast'), held('rs:cocktail_shaker'), held('rs:lemon'), xp() - before]).toEqual([1, 0, 1, 30]);

        seen = [];
        await choose('rs:mixed_blast', 'Pour');
        expect(said()).toEqual(['You need a slice of lemon to finish this cocktail.']);
        await cut('rs:lemon', SLICE, 'Would you like to... slice the lemon, or dice it: a picture over each.');
        expect(said()).toContain('You cut the lemon into slices.');
        expect(await pour('rs:mixed_blast')).toContain('You pour the cocktail and add the finishing touches.');
        expect(pack()).toEqual(ids('rs:cocktail_guide', 'rs:cocktail_shaker', 'rs:knife', 'rs:fruit_blast'));
        expect(xp() - before).toBe(50);
    }, 300_000);

    it('go on through his other three lessons to his recommendation', async () => {
        const next = await talk();
        expect(next).toContain('You give Blurberry the Fruit Blast. He takes a sip...');
        expect(next).toContain('Blurberry gives you three pineapples, a pair of oranges, a lemon and a lime.');
        expect([held('rs:pineapple'), held('rs:orange'), held('rs:cocktail_glass')]).toEqual([3, 2, 1]);

        expect(await mix(120, 'The Fruit Blast and the Pineapple Punch can be made.')).toContain(
            'garnish with lime chunks, pineapple chunks and a slice of orange before serving.',
        );
        await cut('rs:lime', SLICE, 'Slices of lime, or chunks.');
        await cut('rs:orange', SLICE, 'Slices of orange, or chunks.');
        await cut('rs:pineapple', DICE, 'A ring of pineapple, or chunks.');
        seen = [];
        await choose('rs:mixed_punch', 'Pour');
        expect(said()).toEqual(['You need lime chunks to finish this cocktail.']);
        self().giveItem(gameId('rs:lime'));
        await cut('rs:lime', DICE, 'Slices of lime, or chunks.');
        await pour('rs:mixed_punch');
        expect(held('rs:pineapple_punch')).toBe(1);

        expect(await talk()).toContain('Blurberry gives you some vodka, gin, a lemon, a pineapple, a pair of limes and an orange.');
        await mix(111, 'The Wizard Blizzard can be made.');
        await cut('rs:pineapple', DICE, 'A ring of pineapple, or chunks.');
        // The slices of lime are left of the punch
        await pour('rs:mixed_blizzard');
        expect(await talk()).toContain(`A Short Green Guy, and don't bring me a gnome. Here's all you need.`);

        await mix(91, 'The Short Green Guy can be made.');
        await cut('rs:lime', SLICE, 'Slices of lime, or chunks.');
        await pour('rs:mixed_sgg');
        const over = await talk();
        expect(over).toContain(`Well I'm happy to recommend you to the Giannes.`);
        expect(over).toContain('you may have to travel all over Runescape to fulfil some of the other orders...');
        expect(await talk()).toContain('Well your training is over');
    }, 900_000);

    it('ask for what is missing: a shaker lost, or a drink that is the bar’s own', async () => {
        self().savedMetadata.gnomeTraining = { cocktails: 3 };
        await carry('rs:premade_p_punch', 'rs:cocktail_shaker');
        expect(await talk()).toContain('No, I need you to make the Pineapple Punch yourself.');
        await carry();
        expect(await talk([`I'm afraid I lost the cocktail shaker you gave to me.`])).toContain('please try not lose any more.');
        expect(pack()).toEqual(ids('rs:cocktail_shaker'));
    }, 300_000);

    it('are left alone when black: too low a level, or too little of something', async () => {
        await carry('rs:cocktail_shaker', 'rs:vodka', 'rs:gin', 'rs:dwellberries');
        trainedTo(self(), 'cooking', 31);
        await choose('rs:cocktail_shaker', 'Mix-cocktail');
        await player.click(widget(SCREEN, 129));
        await time.advance(2);
        expect(held('rs:mixed_dragon')).toBe(0);
        trainedTo(self(), 'cooking', 40);
        self().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 200_000);

    it.each([
        {
            name: 'a Drunk Dragon, garnished and then heated',
            button: 129,
            has: ['rs:vodka', 'rs:gin', 'rs:dwellberries', 'rs:pineapple_chunks', 'rs:pot_of_cream'],
            steps: ['pour rs:mixed_dragon', 'add rs:mixed_dragon:9575', 'heat rs:mixed_dragon:9576'],
            left: ['rs:cocktail_shaker', 'rs:drunk_dragon'],
            experience: 160,
        },
        {
            name: 'a Chocolate Saturday, heated and then garnished',
            button: 138,
            has: ['rs:whisky', 'rs:chocolate_bar', 'rs:equa_leaves', 'rs:bucket_of_milk', 'rs:chocolate_dust', 'rs:pot_of_cream'],
            steps: ['pour rs:mixed_saturday', 'heat rs:mixed_saturday:9572', 'add rs:mixed_saturday:9573'],
            left: ['rs:cocktail_shaker', 'rs:choc_saturday', 'rs:bucket'],
            experience: 170,
        },
    ])(
        'make $name',
        async ({ button, has, steps, left, experience }) => {
            self().teleport(new Position(2448, 3510, 1));
            await time.advance(3);
            await carry('rs:cocktail_shaker', 'rs:cocktail_glass', ...has);
            const before = xp();
            await mix(button, 'One that is heated can be made.');
            for (const step of steps) {
                const [does, what] = step.split(' ');
                if (does === 'heat') {
                    await useOn(what, `object:${COOKER.id}@${COOKER.at.x},${COOKER.at.y}`, 6);
                } else {
                    await choose(what, does === 'pour' ? 'Pour' : 'Add-ingredients');
                }
            }
            expect(pack()).toEqual(ids(...left));
            expect(xp() - before).toBe(experience);
        },
        300_000,
    );

    it('cut a pineapple into four rings', async () => {
        await carry('rs:knife', 'rs:pineapple');
        await cut('rs:pineapple', SLICE, 'A ring of pineapple, or chunks.');
        expect([held('rs:pineapple_ring'), said()]).toEqual([4, ['You cut the pineapple into rings.']]);
    }, 120_000);
});
