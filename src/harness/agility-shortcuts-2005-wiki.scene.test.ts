import * as obstacles from '@plugins/skills/agility/obstacles';
import { Scene } from './scene';
import { shortcutUser } from './util/use-shortcut';

/**
 * The agility shortcuts of 2005 and 2006 nobody was recorded using, but three, built from OSRS's ends and the OSRS wiki: each from
 * one end to the other, and what it pays. Where the wiki gives a slip rate even a 99 can slip, so either pay will do.
 */
describe('the unrecorded 2005 and 2006 agility shortcuts', () => {
    let scene: Scene;
    let user: ReturnType<typeof shortcutUser>;
    let advance: (ticks: number) => Promise<void>;
    const paid = (xp: number) => Math.round(xp * 10) / 10;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 96 });
        scene.placePlayer({
            at: { x: 2878, y: 3664 },
            skills: { agility: 99, hitpoints: 99 },
        });
        const { player, time } = await scene.begin();
        user = shortcutUser(scene, player, time);
        advance = async ticks => {
            await time.advance(ticks);
        };
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("scrambles up Trollheim's medium rocks", async () => {
        expect([8, 0]).toContain(paid(await user.shortcut([2878, 3665], 9304, [2878, 3666], 'Climb', [2878, 3668])));
    });

    it("scrambles over Trollheim's advanced rocks", async () => {
        expect([8, 0]).toContain(paid(await user.shortcut([2907, 3682], 9305, [2908, 3682], 'Climb', [2909, 3684])));
    });

    it("scrambles over Trollheim's hard rocks", async () => {
        expect([8, 0]).toContain(paid(await user.shortcut([2900, 3680], 9306, [2901, 3680], 'Climb', [2903, 3680])));
    });

    it('climbs down the first of the rocks from Trollheim into the Wilderness, no quest asked', async () => {
        expect(await user.shortcut([2915, 3672], 9327, [2916, 3672], 'Climb', [2918, 3672])).toBe(0);
    });

    it('has no way up the last of them out of the Wilderness', async () => {
        await user.put([2950, 3681]);
        user.seen.messages.length = 0;
        await user.use(9327, [2949, 3680], 'Climb');
        await advance(8);
        expect(user.where()).toBe('2950,3681,0');
        // The game's line for anything out of reach, and no other
        expect(user.seen.messages).toEqual(["I can't reach that!"]);
    });

    it("climbs out of Al Kharid's mining pit", async () => {
        expect(await user.shortcut([3302, 3315], 9332, [3303, 3315], 'Climb', [3306, 3315])).toBe(0);
    });

    it("squeezes through the Dwarven Mine's narrow crevice", async () => {
        expect(await user.shortcut([3028, 9806], 9325, [3029, 9806], 'Squeeze-through', [3035, 9806])).toBe(0);
    });

    it("jumps Taverley Dungeon's strange floor", async () => {
        expect([12.5, 0]).toContain(paid(await user.shortcut([2877, 9813], 9294, [2879, 9813], 'Jump-over', [2881, 9813])));
    });

    it.each([
        ['north', [2400, 4402], [2400, 4404], 3277],
        ['south', [2400, 4404], [2400, 4402], 3276],
    ] as const)('squeezes past the jutting wall south of Zanaris, going %s, as recorded', async (_way, from, to, passes) => {
        const footing = jest.spyOn(obstacles, 'keepsFooting').mockReturnValue(true);
        try {
            expect(paid(await user.shortcut([...from], 12127, [2400, 4403], 'Squeeze-past', [...to]))).toBe(9.9);
        } finally {
            footing.mockRestore();
        }
        expect(user.seen).toMatchObject({ animations: [passes], sounds: [2489, 2490], messages: ['You try to squeeze past.'] });
    });

    it('scrambles over the Arandar pass, no quest asked', async () => {
        expect(await user.shortcut([2346, 3300], 9296, [2346, 3299], 'Climb', [2344, 3294])).toBe(0);
    });

    it("squeezes through the pipe at Brimhaven Dungeon's entrance", async () => {
        expect(await user.shortcut([2655, 9566], 5100, [2655, 9567], 'Squeeze-through', [2655, 9573])).toBeCloseTo(10);
    });
});
