import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { hasConfession, watchedTape } from '@plugins/npcs/draynor/bank-robbery/robbery-state';
import { meetsHim } from '@plugins/npcs/draynor/wise-old-man/acquaintance';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/**
 * The telescope upstairs in the Wise Old Man's house, against the ticks of OSRS recording 3202 (11419 to 11449, and once more 12626 to
 * 12656), and what he is asked about it: by one who knows nothing, by one who has watched the bank's recording, and by that one again.
 */
describe("the Wise Old Man's telescope", () => {
    const UPSTAIRS = new Position(3090, 3253, 1);
    const TELESCOPE = 'object:7092@3089,3251';
    const LOOKS = 2171;
    const LENS = 386;
    const BLACK = 317;
    const CAPTION = 'You look through the telescope...';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const standsAt = (): number[] => [me().position.x, me().position.y, me().position.level];
    /** Where the client has the player: a tick behind the server for what a script does after its own waits. */
    const isShownAt = async (): Promise<number[]> => {
        const { position, level } = (await player.look(0)).self;
        return [position.x, position.y, level];
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 30892 });
        scene.placePlayer({ at: UPSTAIRS });
        await scene.spawnNpc('rs:unnamed_3820', { x: 3088, y: 3254 });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
        meetsHim(me());
        await time.advance(2);
    }, 180_000);

    beforeEach(async () => {
        me().interfaceState.closeAllSlots();
        me().jumpTo(UPSTAIRS.copy());
        await time.advance(2);
    });

    afterAll(async () => {
        await scene?.destroy();
    });

    /** Looks through it. All that comes, by the ticks from the eye put to it. */
    const looksThrough = async (ticks: number): Promise<{ at: (tick: number) => Observation[]; stood: Record<number, number[]> }> => {
        await clickInView(player, time, TELESCOPE, 'Observe');
        const seen: Observation[] = [];
        let begins = -1;
        const stood: Record<number, number[]> = {};
        for (let tick = 0; tick < 15 && begins === -1; tick++) {
            const { observations } = await time.advance(1);
            if (observations.some(o => o.type === 'self.animation' && Number(o.id) === LOOKS)) {
                begins = time.tick;
            }
            seen.push(...observations);
        }
        expect(begins).toBeGreaterThan(0);
        for (let tick = 1; tick <= ticks; tick++) {
            seen.push(...(await time.advance(1)).observations);
            stood[tick] = await isShownAt();
        }
        return { at: tick => seen.filter(o => o.tick - begins === tick), stood };
    };
    const camera = (seen: Observation[]): string[] =>
        seen.filter(o => o.type.startsWith('message.CutsceneCamera')).map(o => [o.height, o.speedBase, o.speedScale].join(' '));
    const pictures = (seen: Observation[]): number[] =>
        seen.filter(o => o.type === 'message.ShowWalkableScreenWidget').map(o => Number(o.widgetId));

    it('shows the tower to the tick, and has the player downstairs beside him', async () => {
        const { at, stood } = await looksThrough(30);
        expect((await player.look(0)).chat.map(({ text }) => text)).not.toContain(CAPTION);
        expect([stood[2], stood[3], stood[28], stood[29]]).toEqual([
            [3089, 3252, 1],
            [3108, 3174, 0],
            [3108, 3174, 0],
            [3089, 3251, 0],
        ]);
        expect(camera(at(4))).toEqual(['1975 232 100', '550 232 100']);
        expect(pictures(at(5))).toContain(LENS);
        expect(camera(at(9))).toEqual(['1100 2 1', '400 1 1']);
        expect(pictures(at(28))).toEqual([BLACK]);
        expect(me().unseen).toBe(false);
        // They speak in the tick the light comes back
        await talk.until("telescope pointing at the Wizards' Tower.", 1);
        // Walking up to him as they do, a tile a tick (3202 t11449 to 11451)
        const walked = [await isShownAt()];
        for (let step = 0; step < 2; step++) {
            await time.advance(1);
            walked.push(await isShownAt());
        }
        expect(walked).toEqual([
            [3088, 3252, 0],
            [3088, 3253, 0],
            [3088, 3254, 0],
        ]);
        const said = (await talk.through([])).join(' ');
        expect(said).toContain("Odd? There's nothing odd about a fascination with the magical arts.");
        expect(said).toContain('Hmmm...');
    }, 300_000);

    it('has the truth out of him who has watched the recording, and once only', async () => {
        watchedTape(me());
        await looksThrough(30);
        expect((await talk.through([])).join(' ')).toContain('What sort of reward is that?');
        expect(hasConfession(me())).toBe(true);
        me().jumpTo(UPSTAIRS.copy());
        await time.advance(2);
        await looksThrough(30);
        const said = (await talk.through([])).join(' ');
        expect(said).toContain("No, no. I'm not planning anything like that again.");
        expect(said).not.toContain('Robbed a bank?');
    }, 300_000);

    it('leaves one who logs out at it where they stood', async () => {
        await looksThrough(12);
        await scene.relog(time);
        await time.advance(2);
        expect(standsAt()).toEqual([3089, 3252, 1]);
        expect(me().unseen).toBe(false);
        expect(me().lock.has('cutscene')).toBe(false);
    }, 200_000);
});
