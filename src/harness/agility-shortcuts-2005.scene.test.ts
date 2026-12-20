import { Scene } from './scene';
import { shortcutUser } from './util/use-shortcut';

/**
 * The agility shortcuts of 2005 and 2006 that OSRS was recorded using, each from where a player comes to it: where it
 * lands them and what it pays.
 */
describe('the 2005 and 2006 agility shortcuts', () => {
    let scene: Scene;
    let shortcut: ReturnType<typeof shortcutUser>['shortcut'];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 95 });
        scene.placePlayer({ at: { x: 3240, y: 3337 }, skills: { agility: 99, hitpoints: 99 } });
        const { player, time } = await scene.begin();
        ({ shortcut } = shortcutUser(scene, player, time));
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("crawls through Yanille's underwall tunnel", async () => {
        expect(await shortcut([2575, 3112], 9302, [2575, 3111], 'Climb-into', [2575, 3107])).toBe(0);
    });

    it("jumps Varrock's south fence", async () => {
        expect(await shortcut([3240, 3336], 9300, [3240, 3335], 'Jump-over', [3240, 3333])).toBe(0);
    });

    it("jumps Burgh de Rott's low fence", async () => {
        expect(await shortcut([3475, 3221], 12776, [3474, 3221], 'Jump-over', [3472, 3221])).toBe(0);
    });

    it("squeezes through Edgeville dungeon's pipe", async () => {
        expect(await shortcut([3149, 9906], 9295, [3150, 9906], 'Squeeze-through', [3155, 9906])).toBeCloseTo(10);
    });

    it("climbs the Gnome Stronghold's rocks", async () => {
        expect(await shortcut([2487, 3515], 9316, [2487, 3515], 'Climb', [2489, 3521])).toBe(0);
    });

    it("scrambles over Trollheim's easy rocks", async () => {
        expect(await shortcut([2872, 3671], 9303, [2871, 3671], 'Climb', [2869, 3671])).toBe(0);
    });

    it("crosses Brimhaven dungeon's stepping stones", async () => {
        expect(await shortcut([2649, 9562], 5110, [2649, 9561], 'Jump-from', [2647, 9557])).toBeCloseTo(7.5);
    });

    it("walks East Ardougne's log", async () => {
        expect(await shortcut([2598, 3336], 9328, [2599, 3336], 'Walk-across', [2602, 3336])).toBeCloseTo(4);
    });

    it("climbs the Slayer Tower's spiked chain", async () => {
        expect(await shortcut([3422, 3551], 9319, [3422, 3550], 'Climb-up', [3422, 3551, 1])).toBe(0);
    });

    it("climbs over Cairn Isle's rock slide", async () => {
        expect(await shortcut([2795, 2979], 2231, [2794, 2979], 'Climb', [2791, 2979])).toBe(0);
    });

    it("squeezes through the Salve's north railing", async () => {
        expect(await shortcut([3425, 3483], 9337, [3425, 3484], 'Squeeze-through', [3425, 3484])).toBe(0);
    });

    it("climbs up the Salve's rocks", async () => {
        expect(await shortcut([3424, 3476], 9335, [3425, 3476], 'Climb', [3427, 3477])).toBe(0);
    });

    it("climbs back down the Salve's rocks", async () => {
        expect(await shortcut([3427, 3477], 9336, [3426, 3477], 'Climb', [3424, 3476])).toBe(0);
    });

    it("squeezes out through the Salve's south railing", async () => {
        expect(await shortcut([3424, 3476], 9334, [3424, 3476], 'Squeeze-through', [3423, 3476])).toBe(0);
    });

    it("jumps down Port Phasmatys' weathered wall", async () => {
        expect(await shortcut([3670, 9888, 3], 9308, [3670, 9888], 'Jump-down', [3671, 9888, 2])).toBe(0);
    });
});
