import { gameId } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { farmOf, showsAll } from '@plugins/skills/farming/acts';
import { type Patch, crops, hasten, patchOf } from '@plugins/skills/farming/farm';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/**
 * Those who help a farmer (plans/server/review/farming.md, part 5): Elstan paid to look after an allotment and selling a rake, Heskel paid to
 * chop down an oak, the leprechaun asked about his shed, and an amulet of nature that tells of a patch.
 */
const FALADOR_FARM = { at: new Position(3054, 3308, 0), allotment: 'rs:object/8550' };
const FLOWERS = { object: 'rs:object/7847', ref: 'object:7847@3054,3307' };
const FALADOR_PARK = { at: new Position(3002, 3374, 0), tree: 'rs:object/8389' };

describe("a farmer's helpers", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const give = (items: Record<string, number>): void => {
        for (const [key, amount] of Object.entries(items)) {
            for (let given = 0; given < amount; given++) {
                me().giveItem(gameId(key));
            }
        }
    };
    const patch = (object: string): Patch => patchOf(farmOf(me()), object);
    const has = (object: string, what: Partial<Patch>): void => {
        farmOf(me()).patches[object] = { weeds: 0, stage: 0, ...what };
        showsAll(me());
    };
    const goes = async (at: Position): Promise<void> => {
        me().interfaceState.closeAllSlots();
        me().inventory.clear();
        me().teleport(at.copy());
        await time.advance(5);
    };
    const talksTo = async (name: string, choices: string[]): Promise<string> => {
        const { ref } = (await player.look(12)).entities.find(seen => seen.type === 'npc' && seen.name === name)!;
        await clickInView(player, time, ref, 'Talk-to');
        return (await talk.through(choices)).join(' ');
    };
    const until = async (done: (seen: Observation[]) => boolean, ticks: number): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks && !done(seen); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(done(seen)).toBe(true);
        return seen;
    };
    const saying =
        (words: string) =>
        (seen: Observation[]): boolean =>
            seen.some(o => o.type === 'message.ReceiveChatboxMessage' && String(o.message).includes(words));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2231, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: FALADOR_FARM.at, skills: { farming: 50, hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('are a gardener who looks after an allotment, for his charge and no less', async () => {
        const asks = ['Would you look after my crops for me?', 'The north-western allotment.'];
        await goes(FALADOR_FARM.at);
        expect(await talksTo('Elstan', asks)).toContain("You don't have any seeds planted in that patch.");

        has(FALADOR_FARM.allotment, { crop: 'potato' });
        give({ 'rs:compost': 1 });
        const refused = await talksTo('Elstan', asks);
        expect(refused).toContain('If you like, but I want 2 buckets of compost for that.');
        expect(refused).toContain("I'm afraid I don't have enough of those at the moment.");
        expect(patch(FALADOR_FARM.allotment).paid).toBeUndefined();

        give({ 'rs:compost': 1 });
        expect(await talksTo('Elstan', [...asks, "Okay, it's a deal."])).toContain("I'll make sure that patch grows for you.");
        expect([held('rs:compost'), patch(FALADOR_FARM.allotment).paid]).toEqual([0, true]);
        expect(await talksTo('Elstan', asks)).toContain("I'm already looking after that patch for you.");
        await clickInView(player, time, 'object:8550@3050,3307', 'Inspect');
        await until(saying('A nearby gardener is looking after this patch for you.'), 15);
    }, 300_000);

    it('are the same gardener with a rake to sell, and advice', async () => {
        await goes(FALADOR_FARM.at);
        me().giveItem({ itemId: gameId('rs:coins'), amount: 20 });
        const sold = await talksTo('Elstan', [
            'Can you give me any farming advice?',
            'Can you sell me something?',
            'A rake.',
            'Yes, that sounds like a fair price.',
        ]);
        expect(sold).toContain('Elstan hands over your purchase.');
        expect([held('rs:rake'), held('rs:coins')]).toEqual([1, 5]);
        expect(await talksTo('Elstan', ['Can you sell me something?', 'A rake.'])).toContain("I don't have enough money for that");
    }, 300_000);

    it('are a gardener who chops down a grown tree for 200 coins, and leaves no roots', async () => {
        await goes(FALADOR_PARK.at);
        has(FALADOR_PARK.tree, { crop: 'oak', stage: crops.get('oak')!.stages, checked: true });
        me().giveItem({ itemId: gameId('rs:coins'), amount: 250 });
        await talksTo('Heskel', ['Would you chop my tree down for me?', "Here's 200 Coins - chop my tree down please."]);
        expect(patch(FALADOR_PARK.tree)).toMatchObject({ weeds: 0, stage: 0 });
        expect(patch(FALADOR_PARK.tree).crop).toBeUndefined();
        expect([held('rs:coins'), held('rs:oak_roots')]).toEqual([50, 0]);
    }, 300_000);

    it('are a leprechaun who says what he does before he opens his shed', async () => {
        await goes(FALADOR_FARM.at);
        const said = await talksTo('Tool Leprechaun', ['What can you store?', 'Yes please.']);
        expect(said).toContain("Ah, 'tis a foine day to be sure!");
        expect(said).toContain("We'll take a few buckets off yer hands too");
        expect(me().interfaceState.widgetOpen('screen', 125)).toBe(true);
    }, 300_000);

    it('are an amulet that hums as its patch grows, and tells how it fares', async () => {
        await goes(FALADOR_FARM.at);
        has(FLOWERS.object, { crop: 'marigold' });
        give({ 'rs:amulet_of_nature': 1 });
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', 'Use');
        await time.advance(1);
        const { menu } = await player.menuFor(FLOWERS.ref);
        await player.click(FLOWERS.ref, menu.find(({ option }) => option.startsWith('Use'))!.option);
        await until(saying('You attune the amulet to the flower patch.'), 15);

        await player.click('item:0', 'Rub');
        await talk.until("I am bound to your flower patch in Falador.'");
        await talk.click('Click here to continue');
        await talk.until('Your patch is growing nicely, free from disease and is at state 1/5.');

        me().interfaceState.closeAllSlots();
        await time.advance(1);
        await player.click('item:0', 'Wear');
        await time.advance(2);
        expect(me().isItemEquipped('rs:amulet_of_nature')).toBe(true);
        Object.assign(patch(FLOWERS.object), { due: Date.now(), paid: true });
        hasten(farmOf(me()), 5);
        await until(saying('A low hum resonates from the Amulet of Nature'), 15);
        expect(patch(FLOWERS.object).stage).toBeGreaterThan(0);
    }, 300_000);
});
