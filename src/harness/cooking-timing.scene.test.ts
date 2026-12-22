import { Kitchen } from './cooking-kitchen';

const RAW = 'rs:raw_shrimp';
const COOKED = 'You successfully cook some shrimps.';
const RANGE_COOKING = 896;

/**
 * A batch's rhythm, as OSRS recordings cap559 and cap1102 have it: the animation, the result's line and the experience on
 * one tick (605 of 605), the first two ticks after the choice, the second three after it (38 of 39) and the rest four
 * apart (510 of 510). Running out is said only when more was asked for (cap1102 at 8822; none of the full batches).
 */
describe('a batch of cooking', () => {
    let kitchen: Kitchen;
    beforeAll(async () => {
        kitchen = await Kitchen.open(97);
    }, 240_000);
    afterAll(() => kitchen.close());

    /** What happens on each tick after the choice, by the kind of thing. */
    const watch = async (ticks: number) => {
        const at = { cooked: [] as number[], said: [] as [number, string][], animated: [] as number[], closed: 0 };
        let { experience } = kitchen;
        for (let tick = 1; tick <= ticks; tick++) {
            const { observations } = await kitchen.time.advance(1);
            if (at.closed === 0 && !kitchen.cook.interfaceState.widgetOpen('chatbox')) {
                at.closed = tick;
            }
            if (kitchen.experience !== experience) {
                at.cooked.push(tick);
                ({ experience } = kitchen);
            }
            for (const seen of observations) {
                if (seen.type === 'message.ReceiveChatboxMessage') {
                    at.said.push([tick, String(seen.message)]);
                } else if (seen.type === 'self.animation' && seen.id === RANGE_COOKING) {
                    at.animated.push(tick);
                }
            }
        }
        return at;
    };

    it('comes off as it goes on, at 2, 3, 4 and 4 ticks, and All ends with nothing said', async () => {
        await kitchen.carry(RAW, RAW, RAW, RAW);
        await kitchen.cookMany(RAW, 'All');
        const { cooked, said, animated, closed } = await watch(24);
        const [first] = cooked;
        expect(cooked.map(tick => tick - first)).toEqual([0, 3, 7, 11]);
        expect(said).toEqual(animated.map(tick => [tick, COOKED]));
        expect(animated).toHaveLength(4);
        expect(kitchen.held).toEqual(Array(4).fill('rs:shrimps'));
        // From the tick the choice closes the box
        expect(first - closed).toBe(2);
    });

    it('says so when it runs out before the number asked for', async () => {
        await kitchen.carry(RAW, RAW);
        await kitchen.cookMany(RAW, '5');
        const { cooked, said } = await watch(16);
        expect(cooked).toHaveLength(2);
        expect(said.map(([, line]) => line)).toEqual([COOKED, COOKED, "You don't have any more shrimps to cook."]);
        // On the turn the next would have been cooked
        expect(said[2][0] - said[1][0]).toBe(4);
    });

    it('stops when the cook walks away', async () => {
        await kitchen.carry(RAW, RAW, RAW, RAW);
        await kitchen.cookMany(RAW, 'All');
        await kitchen.wait(4);
        const { x, y } = kitchen.cook.position;
        await kitchen.player.walkTo(x + 2, y);
        await kitchen.wait(12);
        expect(kitchen.held.filter(key => key === RAW)).toHaveLength(3);
    });
});
