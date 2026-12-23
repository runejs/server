import { findItem, widgets } from '@engine/config/config-handler';
import { Kitchen } from './cooking-kitchen';

const FERMENT_TICKS = 20;
const WINE_XP = 200;

/**
 * Wine ferments 20 ticks after the last jug was filled, all of it at once and in the bank too, with nothing said (OSRS
 * recording cap91: filled at tick 12431, experience at 12451; 2004scape's wine.rs2).
 */
describe('wine', () => {
    let kitchen: Kitchen;
    beforeAll(async () => {
        kitchen = await Kitchen.open(96);
    }, 240_000);
    afterAll(() => kitchen.close());
    beforeEach(() => {
        kitchen.setLevel(99);
        kitchen.cook.bank.clear();
    });

    /** Squeezes grapes into a jug, and stops at the tick it is filled. */
    const squeeze = async (): Promise<void> => {
        const grapes = kitchen.cook.inventory.amount('rs:grapes');
        await kitchen.use('rs:grapes', 'rs:jug_of_water', 0);
        for (let ticks = 0; ticks < 3 && kitchen.cook.inventory.amount('rs:grapes') === grapes; ticks++) {
            await kitchen.wait(1);
        }
        expect(kitchen.cook.inventory.amount('rs:grapes')).toBe(grapes - 1);
        // Filled between two ticks, by the click: the tick it is played in, whose line the player sees, is the next
        await kitchen.wait(1);
    };
    const bank = (key: string, amount: number) => kitchen.cook.bank.addStacking({ itemId: findItem(key)!.gameId, amount });
    const banked = () => kitchen.cook.bank.items.filter(Boolean).map(item => [findItem(item!.itemId)!.key, item!.amount]);
    /** The ticks until nothing held is fermenting. */
    const ferment = async (): Promise<number> => {
        for (let ticks = 0; ticks <= 2 * FERMENT_TICKS; ticks++) {
            if (!kitchen.held.includes('rs:unfermented_wine')) {
                return ticks;
            }
            await kitchen.wait(1);
        }
        throw new Error('It never fermented');
    };

    it('ferments 20 ticks after it is squeezed', async () => {
        await kitchen.carry('rs:grapes', 'rs:jug_of_water');
        const before = kitchen.experience;
        await squeeze();
        expect(kitchen.held).toEqual(['rs:unfermented_wine']);
        expect(kitchen.experience).toBe(before);
        expect(await ferment()).toBe(FERMENT_TICKS);
        expect(kitchen.held).toEqual(['rs:wine']);
        expect(kitchen.experience - before).toBeCloseTo(WINE_XP, 5);
    });

    it('says so when it is squeezed, and nothing when it is done', async () => {
        await kitchen.carry('rs:grapes', 'rs:jug_of_water');
        expect(await kitchen.use('rs:grapes', 'rs:jug_of_water', FERMENT_TICKS + 4)).toEqual([
            'You squeeze the grapes into the jug. The wine begins to ferment.',
        ]);
        expect(kitchen.held).toEqual(['rs:wine']);
    });

    it('starts again with every jug, and takes the bank with it', async () => {
        await kitchen.carry('rs:grapes', 'rs:jug_of_water', 'rs:grapes', 'rs:jug_of_water');
        bank('rs:unfermented_wine', 40);
        const before = kitchen.experience;
        await squeeze();
        await kitchen.wait(12);
        await squeeze();
        expect(await ferment()).toBe(FERMENT_TICKS);
        expect(kitchen.held).toEqual(['rs:wine', 'rs:wine']);
        expect(banked()).toEqual([['rs:wine', 40]]);
        expect(kitchen.experience - before).toBeCloseTo(42 * WINE_XP, 5);
    });

    it('waits while the bank is open', async () => {
        await kitchen.carry('rs:grapes', 'rs:jug_of_water');
        await squeeze();
        kitchen.cook.interfaceState.openWidget(widgets.bank.screenWidget.widgetId, { slot: 'screen', multi: true });
        await kitchen.wait(FERMENT_TICKS + 5);
        expect(kitchen.held).toEqual(['rs:unfermented_wine']);
        kitchen.cook.interfaceState.closeAllSlots();
        await kitchen.wait(1);
        expect(kitchen.held).toEqual(['rs:wine']);
    });

    it('goes bad at times for a lesser cook, for no experience', async () => {
        kitchen.setLevel(35);
        await kitchen.carry('rs:grapes', 'rs:jug_of_water');
        bank('rs:unfermented_wine', 1500);
        const before = kitchen.experience;
        await squeeze();
        await ferment();
        const amounts = Object.fromEntries(banked());
        expect(amounts['rs:wine'] + amounts['rs:jug_of_bad_wine']).toBe(1500);
        expect(amounts['rs:jug_of_bad_wine']).toBeGreaterThan(0);
        const good = amounts['rs:wine'] + (kitchen.held[0] === 'rs:wine' ? 1 : 0);
        expect(kitchen.experience - before).toBeCloseTo(good * WINE_XP, 5);
    });

    it('needs level 35', async () => {
        kitchen.setLevel(34);
        await kitchen.carry('rs:grapes', 'rs:jug_of_water');
        await kitchen.use('rs:grapes', 'rs:jug_of_water');
        expect(await kitchen.box()).toContain('You need a Cooking level of 35 to make Unfermented wine.');
        expect(kitchen.held).toEqual(['rs:grapes', 'rs:jug_of_water']);
    });

    it('is not lost in a bank with no room for good and bad', async () => {
        kitchen.setLevel(35);
        await kitchen.carry('rs:grapes', 'rs:jug_of_water');
        bank('rs:unfermented_wine', 1500);
        const { bank: full } = kitchen.cook;
        full.getOpenSlots().forEach(slot => full.set(slot, { itemId: findItem('rs:bucket')!.gameId, amount: 1 }));
        await squeeze();
        await ferment();
        expect(banked()).toContainEqual(['rs:unfermented_wine', 1500]);
    });

    it('goes on fermenting after a logout', async () => {
        await kitchen.carry('rs:grapes', 'rs:jug_of_water');
        await squeeze();
        await kitchen.relog();
        expect(kitchen.held).toEqual(['rs:unfermented_wine']);
        await ferment();
        expect(kitchen.held).toEqual(['rs:wine']);
    }, 120_000);
});
