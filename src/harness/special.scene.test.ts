import type { Npc } from '@engine/world/actor/npc';
import { SPECIAL_REGENERATION_TICKS } from '@plugins/combat/core/specials';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { type Splat, recordSplats } from './splats';
import type { Lockstep } from './time';

/**
 * Special attacks through the client: the dagger tab shows the bar for a dragon dagger, the button arms the
 * special, the next swing is Puncture with its animation, graphic and two stabs landing together, a quarter of
 * the bar goes and the button disarms, and the energy comes back a tenth every fifty ticks.
 */
describe('a dragon dagger special', () => {
    const SEED = 37;
    const PLAYER = { x: 3222, y: 3218 };
    const GOBLIN_TILE = { x: 3223, y: 3218 };
    const DRAGON_DAGGER = 1215;
    const DAGGER_TAB = 89;
    const SPECIAL_BUTTON = 10;
    const SPECIAL_LAYER = 12;
    const PUNCTURE = 1062;
    const PUNCTURE_GRAPHIC = 252;
    const ENERGY_VARP = 300;
    const ARMED_VARP = 301;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let barShown: boolean;
    let armed: number;
    let fight: Observation[] = [];
    let splats: Splat[];
    let energyAfter: number;
    let armedAfter: number;
    let energyLater: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: PLAYER, skills: { attack: 60, strength: 60, hitpoints: 40 }, equipment: { main_hand: DRAGON_DAGGER } });
        splats = recordSplats((await scene.spawnNpc('rs:goblin', GOBLIN_TILE)) as Npc);
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;

        await player.openTab(0);
        await time.advance(2);
        const tab = (await player.interfaces()).widgets.tabArea ?? [];
        barShown = tab.some(widget => widget.ref === `widget:${(DAGGER_TAB << 16) | SPECIAL_LAYER}` && widget.visible);
        await player.click(`widget:${(DAGGER_TAB << 16) | SPECIAL_BUTTON}`);
        await time.advance(2);
        armed = (await player.varp(ARMED_VARP)).value;

        const goblin = (await player.look(2)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin');
        await player.click(goblin!.ref, 'Attack');
        fight = (await time.until({ observation: 'self.animation', where: { id: PUNCTURE }, maxTicks: 10 })).observations;
        fight.push(...(await time.advance(3)).observations);
        energyAfter = (await player.varp(ENERGY_VARP)).value;
        armedAfter = (await player.varp(ARMED_VARP)).value;
        await time.advance(SPECIAL_REGENERATION_TICKS);
        energyLater = (await player.varp(ENERGY_VARP)).value;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('shows the special bar for a weapon that has one, and arms on the button', () => {
        expect(barShown).toBe(true);
        expect(armed).toBe(1);
    });

    it('punctures: the special animation and graphic, and two stabs landing together', () => {
        expect(fight.some(o => o.type === 'self.animation' && o.id === PUNCTURE)).toBe(true);
        expect(fight.some(o => o.type === 'self.graphic' && o.id === PUNCTURE_GRAPHIC)).toBe(true);
        // Both stabs land, and show, on one tick
        expect(splats.length).toBeGreaterThanOrEqual(2);
        expect(splats[1].tick).toBe(splats[0].tick);
    });

    it('spends a quarter of the bar and disarms, then earns a tenth back', () => {
        expect(energyAfter).toBe(750);
        expect(armedAfter).toBe(0);
        expect(energyLater).toBe(850);
    });

    it('has the animation the client knows', async () => {
        expect((await player.animation(PUNCTURE)).exists).toBe(true);
    });
});
