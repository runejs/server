import type { Npc } from '@engine/world/actor/npc';
import { hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The Duel Arena's staff talk as research put their sources right (needs-source NS-46 to NS-48): the nurses and
 * Jaraah heal a fifth of the player's hitpoints plus two, by talk or Heal; Mubariz's stakes are items; Fadli stores
 * items and sells rotten fruit.
 */
describe("the Duel Arena's staff", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    /** A heal of 21 from 50, give or take the one hitpoint the player regenerates on the way to the healer. */
    const expectHealedFrom50 = () => {
        expect(hitpointsOf(self())).toBeGreaterThanOrEqual(71);
        expect(hitpointsOf(self())).toBeLessThanOrEqual(72);
    };

    const use = async (npc: Npc, option: string, choices: string[]): Promise<{ said: string; screen: boolean }> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
        const said = await talkThrough(player, time, choices);
        await time.advance(2);
        return { said, screen: self().interfaceState.screenWidget !== null };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 83 });
        npcs.nurse = await scene.spawnNpc('rs:a_abla', { x: 3219, y: 3220 }, 'EAST');
        npcs.jaraah = await scene.spawnNpc('rs:jaraah', { x: 3225, y: 3220 }, 'WEST');
        npcs.tafani = await scene.spawnNpc('rs:surgeon_general_tafani', { x: 3222, y: 3221 }, 'SOUTH');
        npcs.mubariz = await scene.spawnNpc('rs:mubariz', { x: 3219, y: 3216 }, 'EAST');
        npcs.fadli = await scene.spawnNpc('rs:fadli', { x: 3225, y: 3216 }, 'WEST');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has a nurse heal 21 of 99 hitpoints when asked', async () => {
        setHitpoints(self(), 50);
        const { said } = await use(npcs.nurse, 'Talk-to', ['Can you heal me?']);
        expect(said).toContain('Hi. How can I help?');
        expect(said).toContain('Of course!');
        expectHealedFrom50();
    });

    it("has Jaraah's Heal option heal too, and a nurse find a healthy player healthy", async () => {
        setHitpoints(self(), 50);
        await use(npcs.jaraah, 'Heal', []);
        expectHealedFrom50();
        setHitpoints(self(), 99);
        const { said } = await use(npcs.nurse, 'Talk-to', ['Can you heal me?']);
        expect(said).toContain('You look healthy to me!');
    });

    it('has Surgeon General Tafani heal as the nurses do, by talk or by Heal', async () => {
        setHitpoints(self(), 50);
        const { said } = await use(npcs.tafani, 'Talk-to', ['Can you heal me?']);
        expect(said).toContain('Of course!');
        expectHealedFrom50();
        setHitpoints(self(), 50);
        await use(npcs.tafani, 'Heal', []);
        expectHealedFrom50();
    });

    it('has Mubariz tell of item stakes and the Duel-with option', async () => {
        const { said } = await use(npcs.mubariz, 'Talk-to', ['What kind of options are there?']);
        expect(said).toContain('You and your opponent can offer items as a stake.');
        expect(said).not.toContain('platinum');
    });

    it('has Fadli store items and sell rotten fruit', async () => {
        expect((await use(npcs.fadli, 'Talk-to', ["I'd like to store some items, please."])).screen).toBe(true);
        expect((await use(npcs.fadli, 'Talk-to', ['Do you watch any matches?'])).screen).toBe(true);
    });
});
