import { areaContains } from '@engine/world/map/area';
import { OBSTACLE_RINGS, PLAIN_RINGS } from '@plugins/minigames/duel-arena/arenas';
import { VARROCK, teleportRunes } from './util/cut-short';
import { CLICK_TICKS, CONFIRM_SCREEN, FIGHTER, RULES_SCREEN, duellists, widget } from './util/duellists';

/**
 * A challenge accepted while its challenger is on the way out by a teleport: the duel's screens open for one who is about to be elsewhere. The ring is not to
 * be had from there: it would be a way across the world, with everything healed at its end.
 */
describe('a duel agreed on over a teleport', () => {
    const d = duellists();
    const MAGIC_TAB = 6;
    const VARROCK_TELEPORT = `widget:${(192 << 16) | 12}`;

    afterAll(async () => {
        await d.scene.destroy();
    });

    it('takes neither to a ring', async () => {
        await d.begin(531, { skills: { ...FIGHTER, magic: 50 }, inventory: teleportRunes() }, {});
        const other = await d.seen(d.first, d.scene.secondUsername);
        await d.first.click(other.ref, 'Challenge');
        await d.time.advance(CLICK_TICKS);
        let line = 330;
        while ((await d.second.menuAt(100, line)).menu[0]?.option !== 'Accept challenge') {
            line += 6;
            expect(line).toBeLessThan(480);
        }
        await d.first.openTab(MAGIC_TAB);
        await d.time.advance(1);
        await d.first.click(VARROCK_TELEPORT);
        await d.time.advance(1);
        await d.second.press(100, line);
        await d.time.advance(6);
        const inVarrock = () => {
            const { x, y } = d.one().position;
            return Math.max(Math.abs(x - VARROCK.x), Math.abs(y - VARROCK.y)) <= 4;
        };
        // What it is about: one of them is gone, and the screens are up for both
        expect(inVarrock()).toBe(true);
        expect([await d.screenOf(d.first), await d.screenOf(d.second)]).toEqual([RULES_SCREEN, RULES_SCREEN]);
        const presses = async (screen: number, accept: number): Promise<void> => {
            for (const channel of [d.first, d.second]) {
                if ((await d.screenOf(channel)) === screen) {
                    await channel.click(widget(screen, accept));
                    await d.time.advance(CLICK_TICKS);
                }
            }
        };
        await presses(RULES_SCREEN, 103);
        await presses(CONFIRM_SCREEN, 143);
        expect(inVarrock()).toBe(true);
        for (const player of [d.one(), d.two()]) {
            expect([...PLAIN_RINGS, ...OBSTACLE_RINGS].some(ring => areaContains(ring, player.position))).toBe(false);
        }
        expect([await d.screenOf(d.first), await d.screenOf(d.second)]).toEqual([null, null]);
    }, 240_000);
});
