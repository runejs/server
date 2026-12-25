import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Falador Park's mole hills (world/mole-hole/mole-hills.plugin.ts; recording 1638): a spade dug on any of the six drops the
 * player into the mole tunnels a tick later, and beside one does nothing; the rope at the south end climbs out by the well.
 */
const SPADE = 952;
const LIT_TORCH = 594;
const HILL = 12202;
const HILLS = [
    { x: 2984, y: 3387 },
    { x: 2987, y: 3387 },
    { x: 2989, y: 3378 },
    { x: 2996, y: 3377 },
    { x: 2999, y: 3375 },
    { x: 3005, y: 3376 },
];
const DROPPED = 'You seem to have dropped down into a network of mole tunnels.';
const NOTHING = 'Nothing interesting happens.';

describe("Falador Park's mole hills", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const me = () => scene.world.findPlayer(scene.username)!;
    const at = () => ({ x: me().position.x, y: me().position.y });
    const dig = async (from: { x: number; y: number }): Promise<Observation[]> => {
        me().teleport(new Position(from.x, from.y));
        await time.advance(4);
        await player.click('item:0', 'Dig');
        return (await time.advance(4)).observations;
    };
    const lines = (seen: Observation[]) => seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 691 });
        scene.placePlayer({ at: { x: 2996, y: 3376 }, inventory: [SPADE, LIT_TORCH] });
        ({ player, time } = await scene.begin());
        await player.openTab(3);
        await time.advance(1);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('do nothing for a spade dug beside them, and offer nothing themselves', async () => {
        expect(lines(await dig({ x: 2996, y: 3376 }))).toEqual([NOTHING]);
        expect(at()).toEqual({ x: 2996, y: 3376 });
        const hill = (await player.look(4)).entities.find(entity => entity.type === 'object' && entity.id === HILL);
        expect(hill?.options ?? []).toEqual([]);
    });

    it.each(HILLS)('drop a player who digs on $x,$y into the tunnels, a tick after the dig', async hill => {
        const seen = await dig(hill);
        const dug = seen.find(o => o.type === 'self.animation' && o.id === 830)!.tick;
        const sound = (id: number) => seen.find(o => o.type === 'message.PlaySound' && o.soundId === id)?.tick;
        expect(sound(1470)).toBe(dug);
        expect(seen.find(o => o.type === 'message.ReceiveChatboxMessage' && o.message === DROPPED)?.tick).toBe(dug + 1);
        expect(sound(1384)).toBe(dug + 1);
        expect(at()).toEqual({ x: 1752, y: 5237 });
    });

    it('are left by the rope at the south end, up to the well', async () => {
        me().teleport(new Position(1752, 5141));
        await time.advance(4);
        const rope = (await player.look(8)).entities.find(entity => entity.type === 'object' && entity.name === 'Rope')!;
        await clickInView(player, time, rope.ref, 'Climb');
        await time.advance(10);
        expect(at()).toEqual({ x: 2985, y: 3316 });
        expect((await player.look(4)).entities.some(entity => entity.type === 'object' && entity.name === 'Well')).toBe(true);
    });
});
