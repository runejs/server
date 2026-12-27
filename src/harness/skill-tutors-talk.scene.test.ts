import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/**
 * A new player goes round the skill tutors of September 2006 with empty hands: each is talked to in the client, gives
 * what Jagex's page of October 2006 has them give, gives it again when it is lost, and not when it is not.
 */
describe('a new player and the skill tutors', () => {
    const HALF_AN_HOUR = 30 * 60 * 1000;
    const stills = process.env.RUNEJS_STILLS;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let conversation: Conversation;
    const self = () => scene.world.findPlayer(scene.username)!;
    const amount = (key: string): number =>
        self().inventory.items.reduce((sum, item) => sum + (item?.itemId === gameId(key) ? item.amount : 0), 0);
    const lose = (key: string): void => {
        self().inventory.items.forEach((item, slot) => item?.itemId === gameId(key) && self().removeItem(slot));
    };
    const npc = (key: string): Npc => activeWorld.npcList.find((each): each is Npc => each?.key === key)!;

    /** Stands within reach of the tutor and clicks the option on them. */
    const choose = async (key: string, option: string, beside = { x: 0, y: -1 }): Promise<void> => {
        const { position, id } = npc(key);
        self().interfaceState.closeAllSlots();
        self().teleport(new Position(position.x + beside.x, position.y + beside.y, position.level));
        await time.advance(3);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.id === id)!;
        await clickInView(player, time, seen.ref, option);
        await time.advance(2);
    };
    /** Again, when they have strolled off to where nobody gets at them before the click. */
    const answers = async (key: string, option: string, beside?: { x: number; y: number }): Promise<void> => {
        for (let tries = 0; tries < 6; tries++) {
            await choose(key, option, beside);
            for (let tick = 0; tick < 10; tick++) {
                if ((await conversation.text()).length > 0) {
                    return;
                }
                await time.advance(1);
            }
        }
        throw new Error(`${key} never answered`);
    };
    const talk = async (key: string, choices: string[], beside?: { x: number; y: number }): Promise<string> => {
        await answers(key, 'Talk-to', beside);
        return (await conversation.through(choices, 200)).join(' ');
    };
    const claim = async (key: string): Promise<string> => {
        await answers(key, 'Claim');
        return (await conversation.through([], 60)).join(' ');
    };
    const still = async (name: string): Promise<void> => {
        if (stills) {
            await player.screenshot(`${stills}/${name}.png`);
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 114 });
        await scene.spawnNpc('rs:lumbridge_guide', { x: 3232, y: 3233 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        conversation = new Conversation(player, time);
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('Phileas, whom Tutorial Island sends everyone to, says where to begin, and hands out his book once', async () => {
        const quest = ['Where can I find a quest to go on?', 'No thank you.'];
        const said = await talk('rs:lumbridge_guide', quest);
        expect(said).toContain('I am Phileas, the Lumbridge Guide.');
        expect(said).toContain('my friend the cook is in need of a spot of help');
        expect(
            await talk('rs:lumbridge_guide', [
                'What monsters should I fight?',
                'How can I get a weapon?',
                'Where can I find a weapon?',
                'No thank you.',
            ]),
        ).toContain('you can get an iron dagger if you cross the bridge');
        const stronghold = ["I'd like to know more about security.", "I'd like to know about the Stronghold of Security.", 'No thank you.'];
        expect(await talk('rs:lumbridge_guide', stronghold)).toContain('The guide hands you a book.');
        expect(await talk('rs:lumbridge_guide', stronghold)).not.toContain('The guide hands you a book.');
        expect(amount('rs:security_book')).toBe(1);
        lose('rs:security_book');
    });

    it('Finlay gives a net, another when it is lost, and none to who has one', async () => {
        const basics = ['Can you teach me the basics of fishing please?', 'Goodbye.'];
        const west = { x: -1, y: 0 };
        expect(await talk('rs:fishing_tutor', basics, west)).toContain("you've lost your net have you?");
        expect(amount('rs:small_fishing_net')).toBe(1);
        expect(await talk('rs:fishing_tutor', basics, west)).toContain('I see you already have a net.');
        expect(amount('rs:small_fishing_net')).toBe(1);
        lose('rs:small_fishing_net');
        await talk('rs:fishing_tutor', basics, west);
        expect(amount('rs:small_fishing_net')).toBe(1);
        // In the bank is having it too: "if they have mislaid theirs"
        lose('rs:small_fishing_net');
        self().bank.add('rs:small_fishing_net');
        await talk('rs:fishing_tutor', basics, west);
        expect(amount('rs:small_fishing_net')).toBe(0);
    });

    it('Monlum gives a pickaxe, and another when it is lost', async () => {
        const basics = ['Can you teach me the basics of mining please?', 'Goodbye.'];
        expect(await talk('rs:mining_tutor', basics)).toContain('have a pick');
        expect(await talk('rs:mining_tutor', basics)).toContain('As you already have a pick');
        expect(amount('rs:bronze_pickaxe')).toBe(1);
        lose('rs:bronze_pickaxe');
        await talk('rs:mining_tutor', basics);
        expect(amount('rs:bronze_pickaxe')).toBe(1);
    });

    it('Wilfred gives an axe and a tinderbox, and whichever is lost', async () => {
        const basics = ['Can you teach me the basics of Woodcutting and Firemaking, please?'];
        await talk('rs:woodsman_tutor', basics);
        expect([amount('rs:bronze_axe'), amount('rs:tinderbox')]).toEqual([1, 1]);
        lose('rs:tinderbox');
        await talk('rs:woodsman_tutor', basics);
        expect([amount('rs:bronze_axe'), amount('rs:tinderbox')]).toEqual([1, 1]);
    });

    it('Harlan gives a training sword and shield, and the one that is missing', async () => {
        const gear = ['Can you tell me about different weapon types I can use?', "I'd like a training sword and shield."];
        expect(await talk('rs:melee_combat_tutor', gear)).toContain('Harlan gives you a training shield.');
        expect(await talk('rs:melee_combat_tutor', gear)).toContain('You already have them!');
        lose('rs:training_shield');
        expect(await talk('rs:melee_combat_tutor', gear)).toContain('You already have a sword but I can give you a shield.');
        expect([amount('rs:training_sword'), amount('rs:training_shield')]).toEqual([1, 1]);
    });

    it('Nemarti and Mikasi give by turns, half an hour apart', async () => {
        expect(await claim('rs:ranged_combat_tutor')).toContain('Nemarti gives you 25 training arrows.');
        expect([amount('rs:training_bow'), amount('rs:training_arrows')]).toEqual([1, 25]);
        expect(await claim('rs:magic_combat_tutor')).toContain('Come back in a while for runes');
        expect(amount('rs:mind_rune')).toBe(0);
        self().savedMetadata.combatTutorClaim -= HALF_AN_HOUR;
        expect(await claim('rs:magic_combat_tutor')).toContain('Mikasi gives you 30 air runes.');
        expect([amount('rs:mind_rune'), amount('rs:air_rune')]).toEqual([30, 30]);
        self().savedMetadata.combatTutorClaim -= HALF_AN_HOUR;
        expect(await claim('rs:ranged_combat_tutor')).toContain('You have a training bow in your inventory.');
        expect(await talk('rs:ranged_combat_tutor', ['What about fletching?'])).toContain('flax field');
        expect(await talk('rs:magic_combat_tutor', ['Teach me about making runes.'])).toContain('Duke of Lumbridge');
    });

    it('the others teach, and give nothing', async () => {
        const before = JSON.stringify(self().inventory.items);
        expect(await talk('rs:smithing_apprentice', [])).toContain("You'll need to have mined some ore to smelt first.");
        const food = ['Tell me about different food I can make.', 'Pies and Pizza', 'Go back to teaching', 'Goodbye.'];
        expect(await talk('rs:cooking_tutor', food)).toContain('Mmmm...pie.');
        const crafts = ['Tell me about different crafts.', 'Jewellery', 'Teach me crafting', 'Goodbye.'];
        expect(await talk('rs:crafting_tutor', crafts)).toContain('Sparkly gems');
        expect(await talk('rs:prayer_tutor', ['Tell me about different bones.', 'Big Bones', 'Goodbye.'])).toContain('dark dank places');
        const pin = ['How do I use the bank?', "What's this PIN thing that people keep talking about?", 'How do I set my PIN?', 'Goodbye.'];
        expect(await talk('rs:banker_tutor', pin, { x: 0, y: -2 })).toContain('Personal Identification Number');
        expect(JSON.stringify(self().inventory.items)).toBe(before);
    });

    it('the banker tutor opens the bank, by her words and by her Bank option', async () => {
        const across = { x: 0, y: -2 };
        const { widgetId } = widgets.bank.screenWidget;
        await choose('rs:banker_tutor', 'Talk-to', across);
        await conversation.until('Good day, how may I help you?');
        await conversation.click('Click here to continue');
        await conversation.until('Select an Option');
        await still('banker-menu');
        await time.advance(1);
        await conversation.click("I'd like to access my bank account please.");
        await time.advance(3);
        expect((await player.look(0)).interfaces.screen).toBe(widgetId);
        await choose('rs:banker_tutor', 'Bank', across);
        await time.advance(3);
        expect((await player.look(0)).interfaces.screen).toBe(widgetId);
    });

    it('Fritz teaches glass, gives a bucket and buys at twenty coins a piece', async () => {
        await talk('rs:fritz_the_glassblower', ["Yes please. I'd be fascinated to hear what you do."]);
        expect(amount('rs:bucket')).toBe(1);
        [1, 2, 3].forEach(() => self().giveItem('rs:molten_glass'));
        const sale = await talk('rs:fritz_the_glassblower', ['Yes', 'Sure, that sounds like a fair price.']);
        expect(sale).toContain('... 60 gold pieces!');
        expect([amount('rs:molten_glass'), amount('rs:coins')]).toEqual([0, 60]);
    });

    it('shows the icons to look for beside their words', async () => {
        await choose('rs:mining_tutor', 'Talk-to');
        await conversation.until('Can you teach me the basics of mining please?');
        await time.advance(1);
        await conversation.click('Can you teach me the basics of mining please?');
        await conversation.until('Click here to continue');
        await time.advance(1);
        await conversation.click('Click here to continue');
        await conversation.until('Look for this icon on your minimap to find mining rocks.');
        await still('mining-icon');
    });
});
