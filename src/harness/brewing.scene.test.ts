import { gameId } from '@engine/config/config-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { breweryAt } from '@plugins/skills/brewing/brewery';
import { farmOf } from '@plugins/skills/farming/acts';
import { hasten } from '@plugins/skills/farming/farm';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/**
 * Brewing in Keldagrim (plans/server/review/brewing.md): an Asgarnian ale from the water to the last glass and a keg, apple mush, a brew let
 * out too soon, and Blandebir's yeast. And the way into Port Phasmatys' brewery and out of it, through the trapdoor behind the Green Ghost's bar.
 */
const BREWERY = new Position(2916, 10193, 1);
const VAT = { object: 'rs:object/7494', ref: 'object:7494@2917,10194' };
const BARREL = 'object:7431@2917,10193';
const VALVE = 'object:7442@2918,10193';
const APPLES = 'object:7403@2914,10192';

describe('brewing', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const brewery = () => breweryAt(farmOf(me()), VAT.object);
    const give = (items: Record<string, number>): void => {
        for (const [key, amount] of Object.entries(items)) {
            for (let given = 0; given < amount; given++) {
                me().giveItem(gameId(key));
            }
        }
    };
    const until = async (done: () => boolean, ticks: number): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks && !done(); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(done()).toBe(true);
        return seen;
    };
    const uses = async (key: string, ref: string): Promise<void> => {
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${me().inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const { menu } = await player.menuFor(ref);
        await player.click(ref, menu.find(({ option }) => option.startsWith('Use'))!.option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2233, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BREWERY, skills: { cooking: 30, hitpoints: 50 } });
        ({ player, time } = await scene.begin());
    }, 300_000);

    beforeEach(async () => {
        me().inventory.clear();
        farmOf(me()).breweries = {};
        me().teleport(BREWERY.copy());
        await time.advance(3);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('is an ale, from the water to the last glass', async () => {
        give({
            'rs:bucket_of_water': 2,
            'rs:barley_malt': 2,
            'rs:the_stuff': 2,
            'rs:asgarnian_hops': 4,
            'rs:ale_yeast': 1,
            'rs:beer_glass': 2,
            'rs:calquat_keg': 1,
        });
        // Not before the water
        await uses('rs:barley_malt', VAT.ref);
        await time.advance(6);
        expect(held('rs:barley_malt')).toBe(2);
        await uses('rs:bucket_of_water', VAT.ref);
        await until(() => brewery().vat?.step === 'water', 12);
        expect([held('rs:bucket_of_water'), held('rs:bucket')]).toEqual([0, 2]);
        await uses('rs:barley_malt', VAT.ref);
        await until(() => brewery().vat?.step === 'malt', 12);
        // Once, and after the malt
        await uses('rs:the_stuff', VAT.ref);
        await until(() => brewery().vat?.hasStuff === true, 12);
        await uses('rs:the_stuff', VAT.ref);
        await time.advance(6);
        expect(held('rs:the_stuff')).toBe(1);
        await uses('rs:asgarnian_hops', VAT.ref);
        await until(() => brewery().vat?.step === 'hops', 12);
        expect(brewery().vat).toEqual({ step: 'hops', brew: 1, hasStuff: true });
        await uses('rs:ale_yeast', VAT.ref);
        await until(() => brewery().vat?.step === 'brewing', 12);
        expect([held('rs:barley_malt'), held('rs:asgarnian_hops'), held('rs:ale_yeast'), held('rs:pot')]).toEqual([0, 0, 0, 1]);

        hasten(farmOf(me()), 5000);
        await until(() => brewery().vat?.step !== 'brewing', 15);
        // Whatever it has become, this one is good
        brewery().vat = { step: 'done', brew: 1 };
        const before = me().skills.cooking.exp;
        await clickInView(player, time, VALVE, 'Turn');
        await until(() => brewery().barrel?.holds === 'ale', 15);
        expect(me().skills.cooking.exp - before).toBeCloseTo(248, 0);
        await time.advance(2);
        expect((await player.menuFor(BARREL)).menu.map(({ target }) => target).join()).toContain('Asgarnian Ale');

        await uses('rs:beer_glass', BARREL);
        await until(() => held('rs:asgarnian_ale') === 1, 15);
        expect(brewery().barrel!.left).toBe(7);
        await uses('rs:calquat_keg', BARREL);
        await until(() => held('rs:asgarnian_ale_4') === 1, 15);
        expect(brewery().barrel!.left).toBe(3);
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${me().inventory.findIndex(gameId('rs:asgarnian_ale_4'))}`, 'Drink');
        await until(() => held('rs:asgarnian_ale_3') === 1, 5);
    }, 600_000);

    it('is lost to one who will not wait, and the barrel is drained', async () => {
        brewery().vat = { step: 'brewing', brew: 1, stages: 1, due: Date.now() + 9_000_000 };
        await clickInView(player, time, VALVE, 'Turn');
        await until(() => brewery().barrel?.holds === 'unfinished', 15);
        await time.advance(2);
        await clickInView(player, time, BARREL, 'Drain');
        await until(() => brewery().barrel === undefined, 15);
    }, 300_000);

    it('is apple mush for cider, four apples to a bucket', async () => {
        give({ 'rs:cooking_apple': 5, 'rs:bucket': 1 });
        await uses('rs:cooking_apple', APPLES);
        await until(() => held('rs:apple_mush') === 1, 20);
        expect([held('rs:cooking_apple'), held('rs:bucket')]).toEqual([1, 0]);
    }, 300_000);

    it('has a way down behind the bar in Port Phasmatys, a vat there that takes water, and a way out', async () => {
        const behindTheBar = new Position(3681, 3497, 0);
        const { x, y } = behindTheBar;
        me().teleport(behindTheBar);
        await time.advance(3);
        give({ 'rs:bucket_of_water': 2 });
        await clickInView(player, time, `object:7434@${x},${y + 1}`, 'Open');
        const isOpen = async (): Promise<boolean> => (await player.look(2)).entities.some(({ ref }) => ref === `object:7435@${x},${y + 1}`);
        for (let tick = 0; tick < 6 && !(await isOpen()); tick++) {
            await time.advance(1);
        }
        await clickInView(player, time, `object:7435@${x},${y + 1}`, 'Climb-down');
        await until(() => me().position.y > 6400, 10);
        await time.advance(3);
        await uses('rs:bucket_of_water', 'object:7495@3679,9961');
        await until(() => breweryAt(farmOf(me()), 'rs:object/7495').vat?.step === 'water', 15);
        await clickInView(player, time, 'object:7433@3682,9962', 'Climb-up');
        await until(() => me().position.y < 6400, 15);
        expect(me().position.equals(new Position(x, y, 0))).toBe(true);
    }, 300_000);

    it('is told of by Blandebir, who fills a pot with yeast for 25 coins', async () => {
        const talk = new Conversation(player, time);
        const talksTo = async (choices: string[]): Promise<string> => {
            const { ref } = (await player.look(12)).entities.find(({ type, name }) => type === 'npc' && name === 'Blandebir')!;
            await clickInView(player, time, ref, 'Talk-to');
            return (await talk.through(choices)).join(' ');
        };
        const asks = 'Do you have any spare ale yeast?';
        const enough = "That's all I need to know, thanks.";
        give({ 'rs:pot': 1 });
        expect(await talksTo(['How do I brew cider?', asks, enough])).toContain("I don't have enough money I'm afraid.");

        me().giveItem({ itemId: gameId('rs:coins'), amount: 30 });
        await talksTo([asks, "That's a good deal - please fill my pot with ale yeast for 25GP.", enough]);
        expect([held('rs:ale_yeast'), held('rs:pot'), held('rs:coins')]).toEqual([1, 0, 5]);
        expect(await talksTo([asks, enough])).toContain("I don't have an empty pot, or enough money I'm afraid.");
    }, 300_000);
});
