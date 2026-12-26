import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** The vines in the south-east of Draynor Manor's yard: they whip at whoever walks there every five ticks, and let go of who leaves. */
describe("the vines in Draynor Manor's yard", () => {
    /** Between the trees, north of the vines and among them. */
    const OUTSIDE = [3115, 3347] as const;
    const AMONG_THEM = [3116, 3341] as const;
    const FIRST_ROW = 3343;
    const LINE = 'A vine whips out and attacks you!';
    const VINE_ATTACK = 85;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    /** Walks to a tile and stands there: the ticks, counted from the click, in which something of the vines' came. */
    const walk = async (x: number, y: number, ticks: number) => {
        const whips: number[] = [];
        const sounds: number[] = [];
        const hits: [number, unknown][] = [];
        let near = -1;
        await player.walkTo(x, y);
        for (let i = 0; i < ticks; i++) {
            const { observations } = await time.advance(1);
            if (near < 0 && self().position.y <= FIRST_ROW) {
                near = i;
            }
            for (const seen of observations) {
                if (seen.type === 'message.ReceiveChatboxMessage' && seen.message === LINE) {
                    whips.push(i);
                } else if (seen.type === 'message.PlaySound' && seen.soundId === VINE_ATTACK) {
                    sounds.push(i);
                } else if (seen.type === 'self.hit') {
                    hits.push([i, seen.damage]);
                }
            }
        }
        return { near, whips, sounds, hits };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 74 });
        scene.placePlayer({ at: { x: OUTSIDE[0], y: OUTSIDE[1] }, skills: { hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('whip every five ticks for one hitpoint, from five ticks after walking in', async () => {
        const { near, whips, sounds, hits } = await walk(...AMONG_THEM, 26);
        expect(whips.slice(0, 3)).toEqual([near + 5, near + 10, near + 15]);
        expect(sounds).toEqual(whips);
        expect(hits.slice(0, 3)).toEqual(whips.slice(0, 3).map(tick => [tick + 1, 1]));
    });

    it('leave who walks out alone', async () => {
        await walk(...OUTSIDE, 12);
        expect(self().position).toMatchObject({ x: OUTSIDE[0], y: OUTSIDE[1] });
        expect(await walk(OUTSIDE[0], OUTSIDE[1] + 1, 12)).toMatchObject({ whips: [], hits: [] });
    });
});
