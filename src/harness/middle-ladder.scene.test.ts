import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * A middle floor's ladder (1748) asked to Climb, as 2004scape's [label,ladder_options] has it: "Climb up or down the
 * ladder?" with "Climb Up." and "Climb Down.", then the ladder reach (828) at once, whichever way, and the player on
 * the far floor p_delay(1) later. On the first floor of a tower in East Ardougne (2610,3306), whose ladder goes on up.
 */
const LADDER = { id: 1748, x: 2610, y: 3306 };
const CLIMB_UP = 828;

describe.each([
    ['Climb Up.', 2],
    ['Climb Down.', 0],
])('the middle ladder, choosing %s', (choice, toLevel) => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let asked: string[] = [];
    let animatedOnChoiceTick: number[] = [];
    let ticksToFarFloor = -1;
    let levelAfter = -1;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 61 });
        scene.placePlayer({ at: { x: LADDER.x + 1, y: LADDER.y, level: 1 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        const chat = new Conversation(player, time);
        const ladder = (await player.look(6)).entities.find(
            e => e.type === 'object' && e.id === LADDER.id && e.at.x === LADDER.x && e.at.y === LADDER.y,
        );
        if (!ladder) {
            throw new Error('No middle ladder in view.');
        }
        await player.click(ladder.ref, 'Climb');
        asked = await chat.until('Climb up or down the ladder?');
        await chat.click(choice);
        for (let tick = 1; tick <= 8; tick++) {
            const { observations } = await time.advance(1);
            if (tick === 1) {
                animatedOnChoiceTick = observations.filter(o => o.type === 'self.animation').map(o => (o as { id?: number }).id ?? -1);
            }
            if ((await player.look(0)).self.level !== 1) {
                ticksToFarFloor = tick;
                break;
            }
        }
        levelAfter = (await player.look(0)).self.level;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('asks "Climb up or down the ladder?" with "Climb Up." and "Climb Down."', () => {
        const shown = asked.join(' ');
        expect(shown).toContain('Climb Up.');
        expect(shown).toContain('Climb Down.');
    });

    it('plays the ladder reach either way, in the tick the choice is taken', () => {
        expect(animatedOnChoiceTick).toContain(CLIMB_UP);
    });

    it('has the player on the far floor p_delay(1) after the reach: two ticks on', () => {
        expect(levelAfter).toBe(toLevel);
        // The reach plays in the first tick after the click, so the far floor is the third
        expect(ticksToFarFloor).toBe(3);
    });
});
