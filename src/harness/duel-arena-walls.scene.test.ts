import { gameId } from '@engine/config/item-keys';
import type { Observation } from './clock';
import { FrameRecorder } from './frames';
import type { CameraTile, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { onFoot } from './util/on-foot';

/**
 * The walls over the rings of the Duel Arena: "Lean against the wall to get a better view!" One leans, the camera hangs over the ring until
 * one walks off, by a wall, by a slanting piece in a corner, and from the tile behind; and a spell out of there takes the camera along.
 */
describe('the walls of the Duel Arena', () => {
    const WALL = 3077;
    const LEANS = 915;
    const LEANING = 916;
    const SPELLBOOK = 192;
    const VARROCK_TELEPORT = 12;
    const MAGIC_TAB = 6;
    /** On the east side of the ring in the north-west, whose middle is 3345, 3251. */
    const EAST_SIDE = { wall: [3360, 3250] as [number, number], from: [3360, 3246] as [number, number] };
    const CORNER = { wall: [3356, 3243] as [number, number], from: [3358, 3242] as [number, number] };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let feet: ReturnType<typeof onFoot>;
    let seen: Observation[] = [];
    const frames = new FrameRecorder('duel-arena-walls', 'Leaning on a wall over a ring, with the camera above it, and walking off.');

    const self = () => scene.world.findPlayer(scene.username)!;
    const moved = () => seen.filter(o => o.type === 'self.animation').map(o => Number(o.id));
    const camera = async () => {
        const view = await player.cutsceneCamera();
        const tile = ({ x, y, heightAboveFloor }: CameraTile) => [x, y, heightAboveFloor];
        return view?.active ? { over: tile(view.moveTo), at: tile(view.lookAt) } : null;
    };
    /** Clicks a wall as it is offered, and waits until the player leans on it. */
    const leanOn = async (wall: [number, number]): Promise<void> => {
        await feet.use(WALL, wall, 'Lean against');
        for (let ticks = 0; ticks < 12 && !self().stanceOverride; ticks++) {
            await time.advance(1);
        }
        await time.advance(1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1077 });
        const [x, y] = EAST_SIDE.from;
        scene.placePlayer({
            at: { x, y },
            skills: { magic: 40 },
            inventory: [gameId('rs:law_rune'), { itemId: gameId('rs:air_rune'), amount: 3 }, gameId('rs:fire_rune')],
        });
        ({ player, time } = await scene.begin());
        const advance = time.advance.bind(time);
        time.advance = async (ticks?: number) => {
            const result = await advance(ticks);
            seen.push(...result.observations);
            return result;
        };
        feet = onFoot(scene, player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        frames.finish();
        await scene?.destroy();
    });

    beforeEach(() => {
        seen = [];
    });

    it('are leaned on, and the ring is seen from above', async () => {
        await leanOn(EAST_SIDE.wall);
        expect(feet.where().slice(0, 2)).toEqual(EAST_SIDE.wall);
        expect(moved()).toContain(LEANS);
        expect(self().stanceOverride?.[0]).toBe(LEANING);
        expect(await camera()).toEqual({ over: [3368, 3251, 1926], at: [3363, 3251, 1276] });
        await frames.capture(player, 0, 'The ring in the north-west from above its east side, the player leaning on the wall.');
    }, 200_000);

    it('let one go who walks, and give the camera back', async () => {
        await feet.walk(EAST_SIDE.from);
        expect(self().stanceOverride).toBeNull();
        expect(await camera()).toBeNull();
        await frames.capture(player, 0, 'The camera behind the player again.');
    }, 200_000);

    it('are leaned on in a corner too, where they slant', async () => {
        await feet.walk(CORNER.from);
        await leanOn(CORNER.wall);
        expect(self().stanceOverride?.[0]).toBe(LEANING);
        expect(await camera()).toEqual({ over: [3366, 3240, 1980], at: [3360, 3243, 1155] });
        await frames.capture(player, 0, 'The ring from its south-east corner, seen slantwise.');
    }, 200_000);

    it('do not hold on to one whom a spell takes away', async () => {
        await player.openTab(MAGIC_TAB);
        await time.advance(1);
        await player.click(`widget:${(SPELLBOOK << 16) | VARROCK_TELEPORT}`);
        for (let ticks = 0; ticks < 12 && feet.where()[1] < 3400; ticks++) {
            await time.advance(1);
        }
        await time.advance(1);
        expect(feet.where()[1]).toBeGreaterThan(3400);
        expect(self().stanceOverride).toBeNull();
        expect(await camera()).toBeNull();
    }, 200_000);
});
