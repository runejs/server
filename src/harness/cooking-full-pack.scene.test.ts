import { KITCHEN, Kitchen } from './cooking-kitchen';

const CHURN = 10093;
/** "What would you like to make?" with three items; the first's Make 1 is cream. */
const THREE = 304;
const CREAM = 8;

/**
 * Nothing is lost for want of room: what a step gives back beyond what it took is put on the ground for the player (Lost
 * City engine-377's INV_ADD), and of a stack one is taken.
 */
describe('cooking with a full pack', () => {
    let kitchen: Kitchen;
    beforeAll(async () => {
        kitchen = await Kitchen.open(106, 99, CHURN);
    }, 240_000);
    afterAll(() => kitchen.close());

    const fill = (count: number): string[] => Array(count).fill('rs:pot');
    const onTheGround = async () => (await kitchen.player.look(1)).groundItems.map(item => item.name);

    it("drops a cake's tin", async () => {
        await kitchen.carry('rs:uncooked_cake', ...fill(27));
        await kitchen.use('rs:uncooked_cake', 'range', 6);
        expect(kitchen.held.filter(key => key !== 'rs:pot')).toEqual(['rs:cake:0']);
        expect(await onTheGround()).toContain('Cake tin');
    });

    it("drops the churn's product, and keeps the bucket", async () => {
        await kitchen.carry('rs:bucket_of_milk', ...fill(27));
        await kitchen.useAndBeAsked('rs:bucket_of_milk', `object:${CHURN}@${KITCHEN.x - 1},${KITCHEN.y}`);
        await kitchen.player.click(`widget:${(THREE << 16) | CREAM}`, 'Make 1');
        await kitchen.wait(14);
        expect(kitchen.held.filter(key => key !== 'rs:pot')).toEqual(['rs:bucket']);
        expect(await onTheGround()).toContain('Pot of cream');
    });

    it('cooks one raw swamp paste of a stack at a time, and all of them when asked', async () => {
        await kitchen.carry(...Array(5).fill('rs:raw_swamp_paste'));
        const amount = (key: string) => kitchen.cook.inventory.amount(key);
        expect(amount('rs:raw_swamp_paste')).toBe(5);
        await kitchen.cookMany('rs:raw_swamp_paste', 'All', 1, 'fire');
        await kitchen.wait(3);
        expect([amount('rs:raw_swamp_paste'), amount('rs:swamp_paste')]).toEqual([4, 1]);
        await kitchen.wait(18);
        expect([amount('rs:raw_swamp_paste'), amount('rs:swamp_paste')]).toEqual([0, 5]);
    });
});
