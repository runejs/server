import { findItem } from '@engine/config/config-handler';
import { objectIds } from '@engine/world/config/object-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import { MINE_CYCLE_TICKS } from '@plugins/skills/mining/mining.plugin';
import type { Observation, Until } from './clock';
import { type Look, PlayerChannel } from './player';
import { Scene } from './scene';

/**
 * Mining a copper rock as a player meets it: walking up, the pick swinging every three ticks, the ore arriving,
 * the rock mined out, and the player free to walk away.
 */
describe('mining a copper rock', () => {
    const SEED = 4242;
    const PLAYER_AT = { x: 3222, y: 3218 };
    const ROCK_AT = { x: 3222, y: 3220 };
    const COPPER = objectIds.default.copper[0];
    const BRONZE_PICKAXE = 1265;

    const ofType = (observations: Observation[], type: string): Observation[] => observations.filter(o => o.type === type);
    const tickOf = (observation: Observation | undefined): number => Number(observation?.tick);
    const consecutiveDiffs = (ticks: number[]): number[] => ticks.slice(1).map((tick, i) => tick - ticks[i]);

    let scene: Scene;
    let rock: ReturnType<typeof PlayerChannel.find>;
    let ore: Until;
    let afterwards: Look;
    let truth: ReturnType<Scene['truth']>;
    let walkedTo: { x: number; y: number };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.spawnObject({ id: COPPER.default, at: ROCK_AT });
        scene.placePlayer({ at: PLAYER_AT, skills: { mining: 1 }, inventory: [BRONZE_PICKAXE] });
        const { player, time } = await scene.begin();

        rock = PlayerChannel.find(await player.look(), 'Rocks', 'Mine');
        await player.click(rock!.ref, 'Mine');
        // The first swing can bring the ore in the same tick, so everything from the click is watched at once
        ore = await time.until({ observation: 'inventory.gained', where: { id: findItem('rs:copper_ore')!.gameId }, maxTicks: 96 });
        await time.advance(2);
        afterwards = await player.look();
        truth = scene.truth();

        await player.walkTo(PLAYER_AT.x - 2, PLAYER_AT.y);
        await time.advance(3);
        walkedTo = (await player.look(0)).self.position;
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('offers Mine on the rock', () => {
        expect(rock?.options).toContain('Mine');
    });

    it('tells the player they are swinging', () => {
        expect(ofType(ore.observations, 'message.ReceiveChatboxMessage').map(o => o.message)).toContain('You swing your pick at the rock.');
    });

    // Two ticks, not one: the op runs the tick after the last step (scenery waits a tick in 2004Scape's engine) and
    // mining_firstswing queues itself again before the first swing (p_oploc(1)), as woodcutting does
    it('swings the pick two ticks after arriving', () => {
        const arrival = tickOf(ofType(ore.observations, 'self.moved')[0]);
        const firstSwing = tickOf(ofType(ore.observations, 'message.PlaySound').find(o => Number(o.soundId) === soundIds.pickaxeSwing));
        expect(firstSwing).toBe(arrival + 2);
    });

    it('swings every three ticks until the ore comes', () => {
        const oreTick = tickOf(ofType(ore.observations, 'inventory.gained')[0]);
        const swings = ore.observations
            .filter(o => o.type === 'message.PlaySound' && Number(o.soundId) === soundIds.pickaxeSwing && Number(o.tick) <= oreTick)
            .map(tickOf);
        expect(swings.length).toBeGreaterThanOrEqual(1);
        expect(consecutiveDiffs(swings)).toEqual(new Array(swings.length - 1).fill(MINE_CYCLE_TICKS));
    });

    it('gets the ore', () => {
        expect(ore.matched).toBe(true);
    });

    it('says so', () => {
        expect(
            ore.observations.some(o => o.type === 'message.ReceiveChatboxMessage' && o.message === 'You manage to mine some copper.'),
        ).toBe(true);
    });

    it('really holds the ore', () => {
        expect(truth.player.inventory.some(item => item?.itemId === findItem('rs:copper_ore')!.gameId)).toBe(true);
    });

    it('mines the rock out, with the sound of it', () => {
        expect(afterwards.entities.some(entity => entity.id === COPPER.empty)).toBe(true);
        expect(ofType(ore.observations, 'message.PlaySound').map(o => Number(o.soundId))).toContain(soundIds.oreDepeleted);
    });

    it('is free to walk away', () => {
        expect(walkedTo).not.toEqual(PLAYER_AT);
    });
});
