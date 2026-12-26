import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { unlockAt } from '@plugins/skills/level-up-dialogue.plugin';
import { KITCHEN, Kitchen } from './cooking-kitchen';

const RAW = 'rs:raw_shrimp';
const CONTINUE = /^Click here to continue$/i;

/**
 * A level gained in the middle of a batch, as Lost City 377's cooking has it and two films of 2006 and 2007 bear out: the batch outlives it,
 * waits while the level's box stands and that of what the level opens, and takes its next turn as soon as they are read.
 */
describe('a level gained in the middle of a batch', () => {
    let kitchen: Kitchen;
    // Above 34, where shrimps no longer burn
    const levels = Array.from({ length: 40 }, (_, index) => index + 40);
    const plain = levels.find(level => !unlockAt(Skill.COOKING, level))!;
    const opening = levels.find(level => unlockAt(Skill.COOKING, level))!;

    beforeAll(async () => {
        kitchen = await Kitchen.open(159);
    }, 240_000);
    afterAll(() => kitchen.close());

    /** Four shrimps on the range, the first of which gives this level; back as its box stands. */
    const reach = async (level: number): Promise<void> => {
        await kitchen.carry(RAW, RAW, RAW, RAW);
        kitchen.setLevel(level - 1);
        kitchen.cook.skills.setExp(Skill.COOKING, kitchen.cook.skills.getExpForLevel(level) - 1);
        await kitchen.cookMany(RAW, 'All');
        for (let tick = 0; tick < 10 && !(await kitchen.box()).some(line => line.includes(`Your cooking level is now ${level}.`)); tick++) {
            await kitchen.time.advance(1);
        }
        expect((await kitchen.box()).join(' ')).toContain(`Your cooking level is now ${level}.`);
        expect(cooked()).toBe(1);
    };
    const cooked = (): number => kitchen.held.filter(key => key === 'rs:shrimps').length;
    /** Clicks the box away; how many are cooked after each tick from then on. */
    const readsOn = async (ticks: number): Promise<number[]> => {
        const { widgets } = await kitchen.player.interfaces();
        const line = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].find(
            ({ visible, text }) => visible && CONTINUE.test(text ?? ''),
        )!;
        await kitchen.player.click(line.ref);
        const counts: number[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            await kitchen.time.advance(1);
            counts.push(cooked());
        }
        return counts;
    };

    it('has the batch wait under the box, and go on at once when it is read', async () => {
        await reach(plain);
        await kitchen.time.advance(12);
        expect(cooked()).toBe(1);
        const counts = await readsOn(10);
        // The turn that waited, a tick after the click at the latest, and the rest at the batch's own pace
        const second = counts.indexOf(2);
        expect(second).toBeLessThanOrEqual(1);
        expect(counts.indexOf(3) - second).toBe(4);
        expect(counts.indexOf(4) - second).toBe(8);
    });

    it('has it wait under the second box too, of what the level opens', async () => {
        await reach(opening);
        expect(await readsOn(10)).toEqual(Array(10).fill(1));
        expect((await readsOn(3)).at(-1)).toBe(2);
        await kitchen.time.advance(10);
    });

    it('ends by a step, the box open', async () => {
        await reach(plain);
        await kitchen.player.walkTo(KITCHEN.x, KITCHEN.y - 1);
        await kitchen.time.advance(14);
        expect(cooked()).toBe(1);
        expect(kitchen.asking).toBe(false);
        kitchen.cook.teleport(new Position(KITCHEN.x, KITCHEN.y, 0));
        await kitchen.time.advance(2);
    });
});
