import { KITCHEN, Kitchen } from './cooking-kitchen';

const CHURN = 10093;
const CHURN_AT = `object:${CHURN}@${KITCHEN.x - 1},${KITCHEN.y}`;
const CHURNING = 2794;
const CHURN_SOUND = 2574;
/** "What would you like to make?" with three items and with two; "How many would you like to make?". */
const THREE = 304;
const TWO = 303;
const ONE = 309;

/**
 * The dairy churn, as OSRS recording cap90 has milk churned to butter (8640 to 8685): the animation on the choice, the line
 * and the experience when it is done, 18 ticks on for the first and 19 for the next. The other waits are the wiki's.
 */
describe('the dairy churn', () => {
    let kitchen: Kitchen;
    beforeAll(async () => {
        kitchen = await Kitchen.open(101, 99, CHURN);
    }, 240_000);
    afterAll(() => kitchen.close());
    beforeEach(() => kitchen.setLevel(99));

    const choose = (widget: number, child: number, line: string) => kitchen.player.click(`widget:${(widget << 16) | child}`, line);
    /** The ticks of the animation, the experience and the lines, from the tick after the choice's click. */
    const watch = async (ticks: number) => {
        const at = { animated: [] as number[], done: [] as number[], said: [] as string[], strokes: [] as number[] };
        let { experience } = kitchen;
        for (let tick = 0; tick < ticks; tick++) {
            const { observations } = await kitchen.time.advance(1);
            if (kitchen.experience !== experience) {
                at.done.push(tick);
                ({ experience } = kitchen);
            }
            for (const seen of observations) {
                if (seen.type === 'self.animation' && seen.id === CHURNING) {
                    at.animated.push(tick);
                } else if (seen.type === 'message.ReceiveChatboxMessage') {
                    at.said.push(String(seen.message));
                } else if (seen.type === 'message.PlaySound' && Number(seen.soundId) === CHURN_SOUND) {
                    // In client cycles from the animation's tick
                    at.strokes.push((tick - at.animated[0]) * 30 + Number(seen.delay));
                }
            }
        }
        return at;
    };

    it('asks what to make of milk, and makes five of what there is', async () => {
        await kitchen.carry('rs:bucket_of_milk', 'rs:bucket_of_milk');
        const before = kitchen.experience;
        await kitchen.player.click(CHURN_AT, 'Churn');
        await kitchen.wait(1);
        for (let tick = 0; tick < 5 && (await kitchen.box()).length === 0; tick++) {
            await kitchen.wait(1);
        }
        expect(await kitchen.box()).toEqual(expect.arrayContaining(['What would you like to make?']));
        // Make 5 of the second, butter
        await choose(THREE, 11, 'Make 5');
        const { animated, done, said } = await watch(45);
        expect(done.map(tick => tick - animated[0])).toEqual([18, 37]);
        expect(animated).toEqual([done[0] - 18, done[0]]);
        expect(said).toEqual(Array(2).fill('You churn your milk to make butter.'));
        expect([...kitchen.held].sort()).toEqual(['rs:bucket', 'rs:bucket', 'rs:butter', 'rs:butter']);
        expect(kitchen.experience - before).toBeCloseTo(81, 5);
    });

    it.each([
        ['rs:bucket_of_milk', THREE, 8, 9, 18, ['rs:bucket', 'rs:pot_of_cream']],
        ['rs:bucket_of_milk', THREE, 16, 25, 64, ['rs:bucket', 'rs:cheese']],
        ['rs:pot_of_cream', TWO, 7, 9, 22.5, ['rs:butter']],
        ['rs:pot_of_cream', TWO, 11, 18, 46, ['rs:cheese']],
        ['rs:butter', ONE, 6, 9, 23.5, ['rs:cheese']],
    ])('churns %s in box %i, line %i, in %i ticks', async (dairy, widget, child, ticks, experience, made) => {
        await kitchen.carry(dairy);
        const before = kitchen.experience;
        await kitchen.use(dairy, CHURN_AT, 3);
        await choose(widget, child, 'Make 1');
        const { animated, done, strokes } = await watch(30);
        // One to each turn of the movement, and none once it is done
        const turns = Math.ceil((ticks * 30 - 35) / 25);
        expect(strokes).toEqual(Array.from({ length: turns }, (_, turn) => 35 + 25 * turn));
        expect(done.map(tick => tick - animated[0])).toEqual([ticks]);
        expect([...kitchen.held].sort()).toEqual(made);
        expect(kitchen.experience - before).toBeCloseTo(experience, 5);
    });

    it('needs its level', async () => {
        kitchen.setLevel(37);
        await kitchen.carry('rs:bucket_of_milk');
        await kitchen.use('rs:bucket_of_milk', CHURN_AT, 3);
        await choose(THREE, 12, 'Make 1');
        await kitchen.wait(2);
        expect(await kitchen.box()).toContain('You need a Cooking level of 38 to make butter.');
        expect(kitchen.held).toEqual(['rs:bucket_of_milk']);
    });

    it('drops the product by a cook with no room', async () => {
        await kitchen.carry('rs:bucket_of_milk', ...Array(27).fill('rs:pot'));
        await kitchen.use('rs:bucket_of_milk', CHURN_AT, 3);
        await choose(THREE, 8, 'Make 1');
        await watch(14);
        expect(kitchen.held.filter(key => key !== 'rs:pot')).toEqual(['rs:bucket']);
        expect((await kitchen.player.look(1)).groundItems.map(item => item.name)).toContain('Pot of cream');
    });
});
