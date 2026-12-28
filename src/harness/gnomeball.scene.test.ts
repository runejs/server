import { gameId } from '@engine/config/item-keys';
import { rollAlways, seedRandom } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { gameOf, holdsBall } from '@plugins/minigames/gnomeball/pitch';
import type { Observation } from './clock';
import { FrameRecorder } from './frames';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { onFoot } from './util/on-foot';

/**
 * Gnomeball, on foot from outside its gate: the ref's rules and his ball, a gnome's tackle and one's own, a pass to a winger and
 * back, a miss, and five goals; the fence, whose gate takes the weapon off and gives the ball that was won.
 */
describe('gnomeball', () => {
    const GATE = 2394;
    const GOAL = 2393;
    const GATE_AT: [number, number] = [2383, 3488];
    const GOAL_AT: [number, number] = [2404, 3488];
    const SCORE_PANEL = 139;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let feet: ReturnType<typeof onFoot>;
    let ref: Npc;
    let baller: Npc;
    let winger: Npc;
    let seen: Observation[] = [];
    const frames = new FrameRecorder('gnomeball', 'The pitch with its score, a tackle, the camera behind the goal, and the cheerleaders.');

    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.amount(gameId(key));
    const said = () => seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    const moved = () => seen.filter(o => o.type === 'self.animation').map(o => Number(o.id));
    const heard = () => seen.filter(o => o.type === 'message.PlaySound').map(o => Number(o.soundId));
    const talk = async (choices: string[] = []): Promise<string> => {
        await player.click(`npc:${ref.worldIndex}`, 'Talk-to');
        return talkThrough(player, time, choices, 60);
    };
    const waitFor = async (what: string, done: () => boolean, most: number) => {
        for (let ticks = 0; ticks < most; ticks++) {
            if (done()) {
                return;
            }
            await time.advance(1);
        }
        throw new Error(`${what}: not within ${most} ticks`);
    };
    const newBall = async () => {
        await feet.walk([2385, 3488]);
        await talk();
        await waitFor('the ball', () => holdsBall(self()), 10);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 751 });
        scene.placePlayer({
            at: { x: 2380, y: 3488 },
            skills: { agility: 40, ranged: 40 },
            settings: { autoRetaliateEnabled: false },
            inventory: [gameId('rs:bronze_sword')],
        });
        ref = await scene.spawnNpc('rs:gnome_ball_referee', { x: 2384, y: 3488 });
        baller = await scene.spawnNpc('rs:gnome_baller:625', { x: 2391, y: 3490 });
        winger = await scene.spawnNpc('rs:gnome_winger', { x: 2393, y: 3485 });
        await scene.spawnNpc('rs:cheerleader', { x: 2395, y: 3495 });
        await scene.spawnNpc('rs:cheerleader', { x: 2397, y: 3495 });
        ({ player, time } = await scene.begin());
        const advance = time.advance.bind(time);
        time.advance = async (ticks?: number) => {
            const result = await advance(ticks);
            seen.push(...result.observations);
            return result;
        };
        feet = onFoot(scene, player, time);
        await time.advance(2);
        await player.openTab(3);
        await player.click('item:0', 'Wield');
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        seedRandom(1);
        frames.finish();
        await scene?.destroy();
    });

    beforeEach(() => {
        seen = [];
    });

    it('is entered by its gate with nothing in hand, under a score of its own', async () => {
        await feet.use(GATE, GATE_AT, 'Open');
        expect(feet.where()).toEqual([2383, 3488, 0]);
        expect([held('rs:bronze_sword'), self().getEquippedItem('main_hand')]).toEqual([1, null]);
        expect(Object.values((await player.look(0)).interfaces)).toContain(SCORE_PANEL);
        await frames.capture(player, 0, '"Gnomeball Score 0" at the top right.');
        await player.click('item:0', 'Wield');
        await time.advance(2);
        expect(said()).toContain('You feel it would be cheating to hold anything other than a gnomeball on the');
        expect(self().lock.logoutRefusal()).toBe(`You can't log out on a gnomeball pitch.`);
    }, 200_000);

    it('begins with the ref, who tells the rules once and throws the ball in', async () => {
        await feet.walk([2385, 3488]);
        expect(await talk([`Okay then, I'll have a go.`])).toContain('Great stuff! There are few rules to Gnomeball');
        await waitFor('the ball', () => holdsBall(self()), 10);
        expect(said()).toEqual(expect.arrayContaining(['The ref throws the ball into the air.', 'You jump up and catch it.']));
        expect([moved().includes(782), heard().includes(1569), heard().includes(1570)]).toEqual([true, true, true]);
        expect(await talk(['No thanks.'])).toContain('You have a ball in play.');
    }, 200_000);

    it('has the gnomes go for whoever has the ball, and be gone for in turn', async () => {
        // On the highest roll the player fails at whatever they try, on the lowest they never do
        rollAlways(0.999);
        const hitpoints = self().skills.hitpoints.level;
        baller.haltRandomMovement();
        await feet.walk([baller.position.x - 1, baller.position.y]);
        await waitFor('the tackle', () => !holdsBall(self()), 20);
        expect(baller.key).toBe('rs:gnome_baller:626');
        await time.advance(2);
        expect([moved().includes(779), heard().includes(1574)]).toEqual([true, true]);
        expect(self().skills.hitpoints.level).toBeLessThan(hitpoints);

        rollAlways(0);
        await time.advance(4);
        await player.click(`npc:${baller.worldIndex}`, 'Tackle');
        await waitFor('the ball back', () => holdsBall(self()), 8);
        expect([moved().includes(778), heard().includes(1571), baller.key]).toEqual([true, true, 'rs:gnome_baller:627']);
        await frames.capture(player, 0, 'The gnome lies flat.');
        await waitFor('the gnome up again', () => baller.key === 'rs:gnome_baller:625', 13);
    }, 300_000);

    it('has a winger throw back what is thrown to them', async () => {
        winger.haltRandomMovement();
        await feet.walk([2391, 3486]);
        await player.click(`npc:${winger.worldIndex}`, 'Pass-to');
        await waitFor('the pass', () => winger.key === 'rs:gnome_winger:634', 6);
        expect([said().includes('You throw the ball.'), holdsBall(self())]).toEqual([true, false]);
        await waitFor('the pass back', () => holdsBall(self()), 20);
        expect([said().includes('The gnome passes the ball back.'), winger.key]).toEqual([true, 'rs:gnome_winger']);
    }, 200_000);

    it('misses from afar with a poor eye', async () => {
        rollAlways(0.999);
        await feet.walk([2397, 3488]);
        await feet.use(GOAL, GOAL_AT, 'Shoot');
        expect(said()).toEqual(['You throw the ball at the goal...', '... and miss.']);
        expect([moved().includes(783), holdsBall(self()), gameOf(self()).score ?? 0]).toEqual([true, false, 0]);
    }, 200_000);

    it('is won with five goals, each cheered, and the ball given at the gate', async () => {
        rollAlways(0);
        const jingles = jest.spyOn(self().music, 'jingle');
        const before = self().skills.ranged.exp;
        for (let goals = 1; goals <= 5; goals++) {
            await newBall();
            await feet.walk([2397, 3488]);
            seen = [];
            await player.click((await player.look(16)).entities.find(e => e.type === 'object' && e.id === GOAL)!.ref, 'Shoot');
            await time.advance(2);
            if (goals === 1) {
                await frames.capture(player, 0, 'From behind the goal, the ball on its way.');
            }
            await waitFor('the goal', () => said().includes('... and score!'), 6);
            if (goals === 1) {
                await time.advance(1);
                await frames.capture(player, 0, 'The two cheerleaders, "GOAL" over each.');
            }
            await time.advance(6);
            expect(gameOf(self()).score).toBe(goals % 5);
        }
        expect(jingles.mock.calls.filter(([jingle]) => jingle === 'rs:jingle_3')).toHaveLength(5);
        jingles.mockRestore();
        expect(said()).toContain('You win!');
        expect(self().skills.ranged.exp - before).toBe(4 + 5 + 6 + 7 + 30);
        await feet.walk([2384, 3489]);
        await feet.use(GATE, GATE_AT, 'Open');
        expect(feet.where()).toEqual([2382, 3488, 0]);
        expect([held('rs:gnomeball'), self().lock.has('encounter'), gameOf(self()).playing]).toEqual([1, false, false]);
    }, 900_000);

    it('keeps a ball of one’s own till one leaves', async () => {
        await player.click(`item:${self().inventory.findIndex(gameId('rs:gnomeball'))}`, 'Hold');
        await time.advance(2);
        expect(holdsBall(self())).toBe(true);
        await feet.use(GATE, GATE_AT, 'Open');
        expect(said()).toContain('The ref takes your ball for safe keeping. You will get it back when you leave.');
        expect([held('rs:gnomeball'), holdsBall(self())]).toEqual([0, false]);
        await feet.use(GATE, GATE_AT, 'Open');
        expect(held('rs:gnomeball')).toBe(1);
    }, 200_000);
});
