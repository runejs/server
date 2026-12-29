import { equipmentIndex } from '@engine/config/item-config';
import { gameId as id } from '@engine/config/item-keys';
import * as rng from '@engine/util/rng';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { trainedTo } from './util/trained-to';
import { shortcutUser } from './util/use-shortcut';

/**
 * The crossbow grapple walls, as OSRS records them (research/MOVEMENT.md, "Crossbow grapple shortcuts, recorded"):
 * the fire-and-climb with its spot anim and crossbow_grappling three ticks after the player reaches the spot, the
 * player on the wall top ten ticks after that, no XP; the jump down; the refusals without a crossbow, without the
 * grapple and without the levels.
 */
describe('the crossbow grapple walls', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let user: ReturnType<typeof shortcutUser>;
    /** Every observation, with the server tick it came on, since it was last emptied. */
    let seen: Observation[] = [];
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 69 });
        scene.placePlayer({
            at: { x: 3032, y: 3388 },
            skills: { agility: 40, ranged: 40, strength: 40 },
            equipment: { main_hand: id('rs:crossbow'), quiver: id('rs:mith_grapple:9419') },
        });
        ({ player, time } = await scene.begin());
        const advance = time.advance.bind(time);
        // A tick at a time, so that each observation carries the tick it came on
        time.advance = async (ticks = 1) => {
            const observations: Observation[] = [];
            let tick = scene.world.currentTick;
            for (let i = 0; i < ticks; i++) {
                const step = await advance(1);
                tick = step.tick;
                observations.push(...step.observations);
                seen.push(...step.observations.map(o => ({ ...o, tick })));
            }
            return { tick, observations };
        };
        user = shortcutUser(scene, player, time);
        // The grapple holds throughout: it breaks one use in 25
        jest.spyOn(rng, 'random').mockReturnValue(0.5);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        jest.restoreAllMocks();
        await scene.destroy();
    });

    const firstTick = (type: string, match: (o: Observation) => boolean): number | undefined =>
        seen.find(o => o.type === type && match(o))?.tick;

    it("climbs Falador's wall: the fire three ticks on, the wall top ten after, no XP", async () => {
        await user.put([3032, 3388]);
        const before = self().skills.agility.exp;
        seen = [];
        const wall = (await player.look(4)).entities.find(e => e.type === 'object' && e.id === 17050)!;
        await player.click(wall.ref, 'Grapple');
        // The server takes the click on the next tick, the recordings' "+0"
        const clicked = scene.world.currentTick + 1;
        for (let tick = 0; tick < 20 && user.where() !== '3032,3389,1'; tick++) {
            await time.advance(1);
        }
        expect(user.where()).toBe('3032,3389,1');
        await time.advance(3);
        const xp = self().skills.agility.exp - before;
        const fired = firstTick('self.animation', o => o.id === 4455);
        const landed = firstTick('self.moved', o => {
            const to = o.to as { x: number; y: number };
            return to.x === 3032 && to.y === 3389;
        });
        expect(xp).toBe(0);
        expect(fired).toBeDefined();
        expect(firstTick('message.PlaySound', o => o.soundId === 2928)).toBe(fired);
        expect(seen.some(o => o.type === 'self.graphic' && o.id === 760)).toBe(true);
        // Clicked on the spot itself, so arrival is the click
        expect(fired! - clicked).toBe(3);
        expect(landed! - fired!).toBe(10);
    });

    it('jumps down off the wall top beyond it', async () => {
        seen = [];
        await user.use(17052, [3032, 3388], 'Jump');
        for (let tick = 0; tick < 8 && user.where() !== '3032,3387,0'; tick++) {
            await time.advance(1);
        }
        expect(user.where()).toBe('3032,3387,0');
        expect(seen.some(o => o.type === 'self.animation' && o.id === 2586)).toBe(true);
        expect(seen.some(o => o.type === 'message.PlaySound' && o.soundId === 2462)).toBe(true);
    });

    it("lands on Yanille's far wall-top tile", async () => {
        const xp = await user.shortcut([2556, 3075], 17047, [2556, 3075], 'Grapple', [2556, 3073, 1]);
        expect(xp).toBe(0);
    });

    it('jumps down the walls not recorded, to ground the wall can be climbed from again', async () => {
        for (const [jump, wall, top, ground] of [
            [17051, 17049, [3033, 3389], [3033, 3391]],
            [17048, 17047, [2556, 3074], [2556, 3076]],
            [17048, 17047, [2556, 3073], [2556, 3071]],
        ] as [number, number, [number, number], [number, number]][]) {
            const face: [number, number] = [top[0], (top[1] + ground[1]) / 2];
            await user.shortcut([...top, 1], jump, face, 'Jump', ground);
            const landing: [number, number] = wall === 17049 ? top : [2556, face[1] === 3075 ? 3073 : 3074];
            await user.shortcut(ground, wall, face, 'Grapple', [...landing, 1]);
        }
    });

    it('refuses without the levels, without the grapple and without a crossbow', async () => {
        const messages = () => seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => o.message);
        await user.put([3032, 3388]);

        for (const [skill, level] of [
            ['agility', 10],
            ['ranged', 18],
            ['strength', 36],
        ] as const) {
            trainedTo(self(), skill, level);
            await user.use(17050, [3032, 3389], 'Grapple');
            const said = await new Conversation(player, time).through([]);
            expect(said.join(' ')).toContain('You need at least 11 Agility, 19 Ranged,');
            expect(user.where()).toBe('3032,3388,0');
            trainedTo(self(), skill, 40);
        }

        self().equipment.remove(equipmentIndex('quiver'));
        seen = [];
        await user.use(17050, [3032, 3389], 'Grapple');
        await time.advance(3);
        expect(messages()).toContain('You need a mithril grapple tipped bolt with a rope to do that.');

        self().equipment.remove(equipmentIndex('main_hand'));
        seen = [];
        await user.use(17050, [3032, 3389], 'Grapple');
        await time.advance(3);
        expect(messages()).toContain('You need a crossbow equipped to do that.');
        expect(user.where()).toBe('3032,3388,0');
    });
});
