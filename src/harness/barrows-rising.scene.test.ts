import { random } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { data, showRun, useRandom } from '@plugins/minigames/barrows/barrows';
import { BROTHERS, type BarrowsRun, type Brother } from '@plugins/minigames/barrows/barrows-run';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * What comes up beside a player in the Barrows: a brother as his sarcophagus is searched, a skeleton as a door of the tunnels is opened. On some
 * tile within two of them, another each time, and with its first blow three ticks later (1,414 brothers recorded in OSRS;
 * plans/server/review/barrows-early-and-late.md).
 */
const BESIDE: Record<Brother, [x: number, y: number]> = {
    ahrim: [3556, 9701],
    dharok: [3556, 9716],
    guthan: [3537, 9704],
    karil: [3548, 9683],
    torag: [3569, 9684],
    verac: [3575, 9706],
};
const SOUTH_DOOR = 'object:6728@3568,9684';
const BEFORE_THE_DOOR = new Position(3568, 9682, 0);
/** Of 128: no brother any more, and the first of the monsters. */
const A_SKELETON = 20 / 128;
const SKELETON = 'rs:skeleton:2036';
const BOLT = 27;

describe('what comes up beside a player in the Barrows', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const me = () => scene.world.findPlayer(scene.username)!;
    const theirs = (key: string): Npc | undefined =>
        scene.world.npcList.find(npc => npc?.exists && npc.key === key && npc.instanceId === me().personalInstance.instanceId) ?? undefined;

    /** Clicks, and gives how far from the player it came up, after how many ticks it struck, and what was seen till then. */
    const comesUp = async (key: string, click: () => Promise<unknown>) => {
        await click();
        const seen: Observation[] = [];
        let came: { npc: Npc; tick: number; east: number; north: number } | undefined;
        for (let waited = 0; waited < 16; waited++) {
            const { tick, observations } = await time.advance(1);
            seen.push(...observations);
            const npc = theirs(key);
            if (!came && npc) {
                came = { npc, tick, east: npc.position.x - me().position.x, north: npc.position.y - me().position.y };
            }
            const blow = came && observations.some(({ type, index }) => type === 'npc.animation' && index === came!.npc.worldIndex);
            if (came && blow) {
                const { east, north } = came;
                came.npc.despawn();
                await time.advance(1);
                return { east, north, away: Math.max(Math.abs(east), Math.abs(north)), struckAfter: tick - came.tick, seen };
            }
        }
        throw new Error(`${key} ${came ? 'never struck' : 'never came'}`);
    };
    /** A run just begun, with the tunnel under another crypt than the one searched, and the way to the south door open. */
    const hidesTheTunnel = (tunnelCrypt: Brother): void => {
        const run: BarrowsRun = {
            killed: [],
            tunnelCrypt,
            ladder: 3,
            open: ['m', 'j'],
            chestOpen: false,
            looted: false,
            puzzleSolved: false,
            killCount: 0,
            levelSum: 0,
        };
        me().savedMetadata.barrows = run;
        showRun(me());
    };
    const searches = async (brother: Brother) => {
        const [x, y] = BESIDE[brother];
        hidesTheTunnel(brother === 'karil' ? 'ahrim' : 'karil');
        me().teleport(new Position(x, y, data.region.cryptLevel));
        await time.advance(2);
        const { ref } = (await player.look(10)).entities.find(
            ({ type, id }) => type === 'object' && id === data.brothers[brother].sarcophagus,
        )!;
        return comesUp(data.brothers[brother].npc, () => player.click(ref, 'Search'));
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 96 });
        const [x, y] = BESIDE.verac;
        scene.placePlayer({
            at: { x, y, level: data.region.cryptLevel },
            skills: { hitpoints: 99, defence: 99, prayer: 1 },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        me().skills.setLevel('hitpoints', 5000);
    }, 240_000);

    afterAll(async () => {
        useRandom(random);
        await scene?.destroy();
    });

    it.each(BROTHERS.map(brother => [brother]))(
        '%s: beside them, and strikes three ticks later',
        async brother => {
            const { away, struckAfter, seen } = await searches(brother);
            expect([1, 2]).toContain(away);
            expect(struckAfter).toBe(3);
            if (brother === 'karil') {
                // As every bolt recorded in OSRS up to May 2025, 13,493: 38 and 36, of which the client makes four times as much
                expect(seen.find(({ type, gfxId }) => type === 'message.CreateProjectile' && gfxId === BOLT)).toMatchObject({
                    startHeight: 152,
                    endHeight: 144,
                });
            }
        },
        60_000,
    );

    it('comes up now here, now there', async () => {
        const places = new Set<string>();
        for (let time = 0; time < 6; time++) {
            const { east, north } = await searches('verac');
            places.add(`${east},${north}`);
        }
        expect(places.size).toBeGreaterThan(2);
    }, 120_000);

    it('has what a door lets out come up beside them too, and strike as late', async () => {
        me().teleport(BEFORE_THE_DOOR.copy());
        await time.advance(3);
        useRandom(() => A_SKELETON);
        const { away, struckAfter } = await comesUp(SKELETON, () => player.click(SOUTH_DOOR, 'Open'));
        expect([1, 2]).toContain(away);
        expect(struckAfter).toBe(3);
    }, 60_000);
});
