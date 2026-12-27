import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { standBeside } from './util/stand-beside';

type Tile = [number, number];

/**
 * The TzHaar's city, on foot from the top of Karamja's volcano: down the rocks, through the cave entrance beside the rope, to
 * the furnace and the shops, and the same way out again. The way out is as recorded (OSRS 1858, 1144).
 */
describe("the TzHaar's city", () => {
    const [ROCKS, ROPE, CAVE_IN, CAVE_OUT] = [492, 1764, 9358, 9359];
    const RIM: Tile = [2856, 3166];
    const [SHOP, BANK] = [300, 12];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = (): Tile => [self().position.x, self().position.y];

    /** Walks there on the client's own path; true once within `tiles` of it. */
    const walk = async ([x, y]: Tile, tiles = 0): Promise<boolean> => {
        const there = () => Math.max(Math.abs(at()[0] - x), Math.abs(at()[1] - y)) <= tiles;
        await player.walkTo(x, y);
        for (let tick = 0; tick < 120 && !there(); tick++) {
            await time.advance(1);
        }
        return there();
    };
    /**
     * Clicks the object where the client offers it: by its middle, or, for a cave's mouth, whose middle is a hole that the
     * mouse goes through, by the first point of the view that does offer it.
     */
    const clickOnScreen = async (ref: string, option: string): Promise<void> => {
        const byItsMiddle = await clickInView(player, time, ref, option).then(
            () => true,
            () => false,
        );
        if (byItsMiddle) {
            return;
        }
        for (let turn = 0; turn < 8; turn++) {
            for (let y = 20; y < 330; y += 22) {
                for (let x = 20; x < 510; x += 22) {
                    if ((await player.menuAt(x, y)).menu.some(row => row.option === option)) {
                        await player.menuPick(x, y, option);
                        return;
                    }
                }
            }
            await player.camera('left', 25);
            await time.advance(1);
        }
        throw new Error(`${option} is nowhere in view from ${at()}`);
    };
    /** Clicks the object and waits for the jump: where to, how many ticks after the last step, and the lines sent. */
    const through = async (id: number, option: string) => {
        const target = (await player.look(20)).entities.find(entity => entity.type === 'object' && entity.id === id);
        if (!target) {
            throw new Error(`no object ${id} in view from ${at()}`);
        }
        await clickOnScreen(target.ref, option);
        const lines: string[] = [];
        let lastStep = 0;
        for (let tick = 1; tick < 30; tick++) {
            const [x, y] = at();
            const { observations } = await time.advance(1);
            lines.push(...observations.filter(seen => seen.type === 'message.ReceiveChatboxMessage').map(seen => String(seen.message)));
            const moved = Math.max(Math.abs(at()[0] - x), Math.abs(at()[1] - y));
            if (moved > 100) {
                return { to: at(), after: lastStep ? tick - lastStep : null, lines };
            }
            lastStep = moved ? tick : lastStep;
        }
        throw new Error(`${option} on ${id} led nowhere; the player stands at ${at()}`);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 9358, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: { x: RIM[0], y: RIM[1] },
            skills: { defence: 99, hitpoints: 99, attack: 99, strength: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('is entered from the dungeon under the volcano', async () => {
        await through(ROCKS, 'Climb-down');
        expect(await walk([2861, 9572])).toBe(true);
        const quiet = await through(CAVE_IN, 'Enter');
        expect([quiet.to, quiet.lines]).toEqual([[2480, 5174], []]);
    }, 300_000);

    it('bursts the rum of whoever comes in with it, a point of damage a bottle, but none with a banana in it', async () => {
        await through(CAVE_OUT, 'Enter');
        const { hitpoints } = self().skills;
        self().skills.setHitpoints(hitpoints.levelForExp);
        for (const key of ['rs:karamjan_rum', 'rs:karamjan_rum', 'rs:karamjan_rum:3165']) {
            self().giveItem(key);
        }
        const { lines } = await through(CAVE_IN, 'Enter');
        expect(lines).toEqual(['Your Karamja Rum explodes in the heat!']);
        await time.advance(1);
        expect([hitpoints.levelForExp - hitpoints.level, self().inventory.has('rs:karamjan_rum')]).toEqual([2, false]);
        expect(self().inventory.has('rs:karamjan_rum:3165')).toBe(true);
        self().inventory.clear();
    }, 300_000);

    it('has its shopkeepers and its people within a walk of the way in', async () => {
        const spots: [string, Tile][] = ['rs:tzhaar_ket_zuh', 'rs:tzhaar_hur_tel', 'rs:tzhaar_hur_lek', 'rs:tzhaar_mej_roh'].map(key => {
            const { x, y } = scene.world.npcList.find(npc => npc?.key === key)!.position;
            return [key, [x, y]];
        });
        const reached: string[] = [];
        for (const [key, spot] of spots) {
            if (await walk(spot, 2)) {
                reached.push(key);
            }
        }
        expect(reached).toEqual(spots.map(([key]) => key));
    }, 300_000);

    it('answers whoever talks to its shopkeepers, its banker and its guards', async () => {
        const talkTo = async (key: string, ...answers: string[]) => {
            const npc = scene.world.npcList.find(other => other?.key === key)!;
            await standBeside(scene, time, npc);
            // Not by the name: the guards who fight have it too, and nothing to say
            await clickInView(player, time, `npc:${npc.worldIndex}`, 'Talk-to');
            return (await new Conversation(player, time).through(answers)).join(' ');
        };
        const screen = async () => {
            await time.advance(2);
            const { screen: shown } = (await player.look(0)).interfaces;
            self().interfaceState.closeAllSlots();
            await time.advance(1);
            return shown;
        };
        const called = `JalYt-Ket-${self().displayName}`;
        const NAME = ['What did you call me?', `What's a 'JalYt-Ket'?`, 'What are you then?'];

        for (const [keeper, caste] of [
            ['rs:tzhaar_hur_tel', 'Silly JalYt, I am TzHaar-Hur, one of the crafters for this city.'],
            ['rs:tzhaar_hur_lek', 'Silly JalYt, I am TzHaar-Hur, one of the crafters for this city.'],
        ]) {
            const said = await talkTo(keeper, ...NAME);
            expect(said).toContain(`Can I help you ${called}?`);
            expect(said).toContain('That what you are... you tough and strong no?');
            expect(said).toContain(caste);
            await talkTo(keeper, 'What do you have to trade?');
            expect(await screen()).toBe(SHOP);
        }
        expect(await talkTo('rs:tzhaar_mej_roh', ...NAME, 'Ah ok then.')).toContain('one of the mystics of this city.');
        expect(await talkTo('rs:tzhaar_ket_zuh', ...NAME)).toContain('Daft JalYt, I am TzHaar-Ket, one of the guardians of our city.');
        await talkTo('rs:tzhaar_ket_zuh', "I'd like to access my bank account please.");
        expect(await screen()).toBe(BANK);
        expect(await talkTo('rs:tzhaar_ket:2624', ...NAME)).toContain(`You need help ${called}?`);
    }, 600_000);

    it('lets the player out as recorded, also one who logged off inside, and up to the rim again', async () => {
        await scene.relog(time);
        expect(await walk([2480, 5168])).toBe(true);
        expect(await through(CAVE_OUT, 'Enter')).toEqual({ to: [2862, 9572], after: 1, lines: [] });
        expect(await walk([2857, 9570])).toBe(true);
        expect((await through(ROPE, 'Climb')).to).toEqual(RIM);
    }, 300_000);
});
