import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The shopkeepers of before 2006 whose Talk-to said nothing: each is heard once to the end that opens their shop, or to one
 * that does not. Trade, prices and stock are the other shop scenes'.
 */
describe("the older shopkeepers' talk", () => {
    const SHOP = 300;
    const AT = { x: 3222, y: 3218 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 157 });
        scene.placePlayer({ at: AT });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['rs:alkharid_dommik', ["Let's see what you've got, then."], "Let's see what you've got, then.", "Dommik's Crafting Store"],
        ['rs:jukat', ['Yes please.'], 'Straight from Frenaskrae!', 'Jukat'],
        ['rs:irksol', ["I'm interested in these deals."], 'Aha! A connoisseur!', 'irksol'],
        ['rs:hudo', ["I'll have a look."], 'Great stuff.', 'Grand Tree Groceries'],
        ['rs:rometti', ["I've no time for fashion."], 'Hmm... I did wonder.', null],
        ['rs:gnome_waiter', ["I'll take a look."], "not be accepted by some people as the 'real' thing.", "Gianne's Restaurant"],
        ['rs:rufus', ['Why do you only sell meats?'], 'Vegetarrrian...?', null],
        ['rs:barker', ['Yes, please.'], 'I have very many nice clothes, yes?', "Barkers' Habidashery"],
        ['rs:fidelio', ['Why are your prices so high?'], 'smuggled here at g-great personal risk!', null],
        ['rs:roachey', ['Yes please.'], 'or sell some fish?', 'Fishing Guild Shop.'],
        ['rs:fionella', ['Yes please. What are you selling?'], 'Take a look.', 'Legends Guild General Store.'],
        ['rs:siegfried_erkle', ['No thanks.'], 'if you change your mind, do pop back.', null],
        ['rs:chadwell', ["Let's see what you've got."], 'What can I get you?', 'West Ardougne General Store'],
        ['rs:rasolo', ['No'], 'I will travel wherever the business takes me.', null],
        ['rs:ogre_trader', ['Can I see what you are selling?'], 'I suppose so.', "Dal's General Ogre Supplies"],
        ['rs:ogre_merchant', ['Yes I do.'], "Welcome to Grud's Herblore Stall.", "Grud's Herblore Stall."],
        [
            'rs:bedabin_nomad',
            ['Where is the Shantay Pass?', 'What do you have to sell?'],
            'It will be a thirsty trip',
            'Bedabin Village Bartering',
        ],
        [
            'rs:sarah',
            ['Can you give me any Farming advice?', 'Can you tell me how to use the loom?', 'What do I need to weave baskets?'],
            'about 6 willow branches to weave a complete basket.',
            null,
        ],
        ['rs:vanessa', ['What are you selling?'], 'How can I help you?', "Vanessa's Farming shop."],
        ['rs:richard:2306', ['Can you give me any Farming advice?'], 'Yes - ask a gardener.', null],
        ['rs:alice', ['What are you selling?'], 'How can I help you?', "Alice's Farming shop."],
    ])(
        '%s: %j',
        async (keeper, choices, hears, title) => {
            self().interfaceState.closeAllSlots();
            const npc = await scene.world.spawnNpc(keeper, new Position(AT.x + 1, AT.y, 0), 'WEST', 0, null, { respawn: false });
            try {
                await time.advance(2);
                await clickInView(player, time, `npc:${npc.worldIndex}`, 'Talk-to');
                expect(await talkThrough(player, time, choices)).toContain(hears);
                await time.advance(3);
                const { interfaces } = await player.look(0);
                expect(interfaces.screen === SHOP).toBe(title !== null);
                if (title) {
                    expect(((await player.interfaces()).widgets.screen ?? []).map(({ text }) => text ?? '')).toContain(title);
                }
            } finally {
                npc.kill(false);
                await time.advance(1);
            }
        },
        60_000,
    );
});
