import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Observation } from './clock';
import { FrameRecorder } from './frames';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { leftOnPurpose } from './util/window-faults';

/**
 * The bank guard in Draynor and the recording of the robbery he shows: the whole of it the first time, free, checked against
 * the ticks of OSRS recording 321; the second time for 50 coins, and left in the middle by logging out.
 */
describe("the recording of Draynor's bank robbery", () => {
    const GUARD = 'rs:bank_guard';
    const OLD_MAN = 'rs:wise_old_man:2566';
    const CAPTION = 'You close your eyes and watch the recording...';
    const STARTED = { x: 3088, y: 3248 };
    const CRACKED_ORB = 385;
    const BLACK = 317;
    const FADE = 120;
    const KEPT_TABS = [8, 9, 10, 13];
    const CAST = [
        OLD_MAN,
        'rs:banker:2568',
        'rs:banker:2569',
        'rs:banker:2570',
        'rs:purepker895',
        'rs:qutiedoll',
        'rs:1337sp34kr',
        'rs:elfinlocks',
        'rs:cool_mom227',
        'rs:market_guard:2571',
        'rs:olivia:2572',
        'rs:watchman:2573',
    ];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    /** Where the player stood by the guard as they closed their eyes. */
    let watchedFrom = { x: 0, y: 0 };
    const frames = new FrameRecorder('draynor-bank-robbery', "The bank's recording of its robbery by the Wise Old Man.");

    const server = () => scene.world.findPlayer(scene.username)!;
    const onStage = (key: string): Npc | undefined => activeWorld.npcList.find((npc): npc is Npc => !!npc && npc.exists && npc.key === key);
    const cast = (): string[] => CAST.filter(key => onStage(key) !== undefined);
    const chatbox = async (): Promise<string[]> => {
        const { widgets } = await player.interfaces();
        return [...(widgets.chatbox ?? []), ...(widgets.dialogue ?? [])].filter(each => each.visible && each.text).map(each => each.text!);
    };
    /** Talks to the guard until his chatbox gives way to the tape's, or closes; returns all that was said. */
    const talkToGuard = async (choices: string[]): Promise<string> => {
        const guard = onStage(GUARD)!;
        await player.click(`npc:${guard.worldIndex}`, 'Talk-to');
        const wanted = [...choices];
        const said: string[] = [];
        let previous = '';
        for (let tick = 0; tick < 120; tick++) {
            await time.advance(1);
            const { widgets, interfaces } = await player.interfaces();
            const lines = [...(widgets.chatbox ?? []), ...(widgets.dialogue ?? [])].filter(each => each.visible && each.text);
            said.push(...lines.sort((a, b) => a.y - b.y).map(each => each.text!));
            const { x, y } = server().position;
            watchedFrom = { x, y };
            if (
                lines.some(each => each.text === CAPTION) ||
                (said.length > 0 && interfaces.chatbox === null && interfaces.dialogue === null)
            ) {
                return said.join(' ');
            }
            const current = JSON.stringify(lines.map(each => each.text));
            const next = lines.find(each => each.text === wanted[0]) ?? lines.find(each => each.text === 'Click here to continue');
            if (current === previous && next) {
                await player.click(next.ref);
                if (next.text === wanted[0]) {
                    wanted.shift();
                }
                previous = '';
                continue;
            }
            previous = current;
        }
        throw new Error(`the talk never ended: ${said.join(' ')}`);
    };
    /** Goes on to the tick the stage is set on, the tape's 0. */
    const untilOnStage = async (): Promise<void> => {
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            if (onStage(OLD_MAN)) {
                return;
            }
        }
        throw new Error('the tape never began');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 23805 });
        // The tape's last line stays until the next takes its place, as filmed (cutscene/runner.ts)
        leftOnPurpose('215 in chatbox');
        scene.placePlayer({ at: STARTED });
        await scene.spawnNpc(GUARD, { x: 3087, y: 3247 });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    describe('shown whole, the first time', () => {
        const heard: Observation[] = [];
        const stood: Record<string, (string | null)[]> = {};
        const captions = new Set<string>();
        const overlays: Record<number, number | null> = {};
        /** Where the camera is and looks, while the dark lifts. */
        const views: Record<number, string> = {};
        let said = '';
        let closed = 0;
        let begins = 0;
        let after = '';
        const during: Record<string, unknown> = {};

        const at = (type: string, matches: (o: Observation) => boolean): number[] =>
            heard.filter(o => o.type === type && matches(o)).map(o => o.tick - begins);

        beforeAll(async () => {
            said = await talkToGuard([
                `That wall doesn't look very good.`,
                'Are you going to tell me what happened?',
                'Can I see the recording?',
                `That's ok, show me the recording.`,
            ]);
            closed = time.tick;
            await untilOnStage();
            begins = time.tick;
            for (let tick = 0; server().lock.has('cutscene') && tick < 185; tick++) {
                for (const key of CAST) {
                    const actor = onStage(key);
                    (stood[key] ??= [])[tick] = actor ? `${actor.position.x},${actor.position.y}` : null;
                }
                const look = await player.look(0);
                overlays[tick] = look.interfaces.walkable;
                if (tick < 12) {
                    const { position, yaw, pitch } = (await player.cutsceneCamera())!;
                    views[tick] = JSON.stringify([position, yaw, pitch]);
                }
                (await chatbox()).forEach(line => captions.add(line));
                if (tick === 60) {
                    during.tabs = look.interfaces.tabs;
                    during.look = server().savedMetadata.npcTransformation;
                    // The first and the last tile of it, one beyond, the upper floor and the roof
                    const { cutOut } = server().instance;
                    during.stage = [
                        [2112, 4896, 0],
                        [2143, 4919, 0],
                        [2144, 4919, 0],
                        [2128, 4910, 1],
                        [2128, 4910, 2],
                    ].map(([x, y, level]) => cutOut!.pieceAt({ x, y, level }) !== null);
                    during.camera = (await player.cutsceneCamera())?.active;
                }
                await frames.capture(player, tick, `tick ${tick} of the tape`);
                heard.push(...(await time.advance(1)).observations);
            }
            frames.finish();
            await time.advance(1);
            after = (await chatbox()).join(' ');
            await player.click((await player.interfaces()).widgets.chatbox!.find(each => each.text === 'Click here to continue')!.ref);
            await time.advance(2);
        }, 400_000);

        it('is told of first', () => {
            for (const line of [
                `No, it doesn't.`,
                'Someone smashed the wall when they were robbing the bank.',
                `No-one's expecting me to be nice.`,
                'Our insurers insisted that we install a magical scrying orb.',
                `I suppose so. But it's quite long.`,
                'Just shut your eyes.',
            ]) {
                expect(said).toContain(line);
            }
        });

        it('has everyone where they were, tick by tick', () => {
            const where = (key: string, tick: number) => [tick - 1, tick, tick + 1].map(each => stood[key][each]);
            expect(where('rs:market_guard:2571', 14)).toContain('2120,4915');
            expect(where(OLD_MAN, 40)).toContain('2128,4915');
            expect(where('rs:purepker895', 42)).toContain('2128,4913');
            expect(where(OLD_MAN, 68)).toContain('2129,4910');
            expect(where('rs:qutiedoll', 111)).toContain('2133,4908');
            expect(where('rs:banker:2570', 93)).toContain('2128,4904');
            expect(stood[OLD_MAN][100]).toBe('2129,4910');
            expect(where('rs:watchman:2573', 142)).toContain('2130,4907');
            expect(stood['rs:watchman:2573'][137]).toBeNull();
            expect(stood['rs:purepker895'][50]).toBeNull();
            expect(stood['rs:olivia:2572'][20]).toBeNull();
            expect(stood['rs:olivia:2572'][36]).not.toBeNull();
            expect(stood['rs:olivia:2572'][57]).toBeNull();
        });

        it('has the words, blows and spells on their ticks', () => {
            const spoken = (text: string) => at('npc.chat', o => o.text === text);
            const ticks = (found: number[], wanted: number) => {
                expect(found).toHaveLength(1);
                expect(Math.abs(found[0] - wanted)).toBeLessThanOrEqual(1);
            };
            ticks(spoken('Hey! Get your hands off there!'), 8);
            ticks(spoken(`Please don't block my line of fire!`), 45);
            ticks(spoken('Could everyone please not move?'), 69);
            ticks(spoken('My sincerest regrets, dear lady...'), 97);
            ticks(spoken(`Old man, you're under arrest!`), 139);
            ticks(spoken('And YOU can stop spying on me!'), 158);
            const missiles = at('message.CreateProjectile', o => Number(o.gfxId) === 434);
            expect(missiles).toHaveLength(6);
            [42, 62, 99, 105, 116, 160].forEach((wanted, index) => expect(Math.abs(missiles[index] - wanted)).toBeLessThanOrEqual(1));
            expect(at('message.CreateProjectile', o => Number(o.gfxId) === 143)).toHaveLength(1);
            const blows = heard.filter(o => o.type === 'npc.hit').map(o => Number(o.damage));
            expect(blows).toEqual(expect.arrayContaining([15, 11, 12, 44]));
            expect(at('message.PlaySoundAtPosition', o => Number(o.soundId) === 906)).toHaveLength(4);
            expect(at('message.PlaySound', o => Number(o.soundId) === 1651)).toHaveLength(1);
            expect(at('message.CreateObject', o => Number(o.id) === 9151)).toHaveLength(1);
        });

        it('leaves nothing on the screen but the picture, its caption and four tabs', () => {
            expect([...captions]).toEqual([CAPTION]);
            const tabs = during.tabs as number[];
            expect(tabs.map((widget, index) => (widget > 0 ? index : -1)).filter(index => index !== -1)).toEqual(KEPT_TABS);
            expect(during.look).toBe(1957);
            expect(during.camera).toBe(true);
            expect(overlays[20]).toBeNull();
            expect(overlays[164]).toBe(CRACKED_ORB);
        });

        it('is dark and light when the films are', () => {
            const first = (cover: number | null, from: number) => {
                for (let tick = from; tick in overlays; tick++) {
                    if (overlays[tick] === cover) {
                        return tick;
                    }
                }
                return NaN;
            };
            const whole = first(null, 0);
            const dark = first(BLACK, whole);
            // Er2y_i9yTYw, in ticks from the first words, at 60.3 seconds: the eyes close at 52.4, the light starts at 59.2 and is back
            // at 160.7. The dark at the end is recording 321's: on the film the client is busy loading as it comes
            expect({
                eyesClose: closed - begins - whole,
                lightStarts: first(FADE, 0) - whole,
                dark: dark - whole,
                lightAgain: first(FADE, dark) - whole,
            }).toEqual({ eyesClose: -13, lightStarts: -2, dark: 157, lightAgain: 164 });
        });

        it('has its view standing still from the first light on, over a stage without roofs', () => {
            const light = Object.keys(overlays)
                .map(Number)
                .find(tick => overlays[tick] === FADE)!;
            expect(new Set([0, 1, 2, 3, 4].map(after => views[light + after])).size).toBe(1);
            expect(JSON.parse(views[light])[0]).toMatchObject({ x: 2139, y: 4910, heightAboveFloor: 900 });
            expect(during.stage).toEqual([true, true, false, true, false]);
        });

        it('ends where the player stood, their own again', async () => {
            expect(after).toBe('End of recording. Click here to continue');
            expect({ x: server().position.x, y: server().position.y }).toEqual(watchedFrom);
            expect(server().savedMetadata.npcTransformation).toBeUndefined();
            expect(cast()).toEqual([]);
            const { interfaces } = await player.look(0);
            expect(interfaces.walkable).toBeNull();
            expect(interfaces.tabs.filter(widget => widget > 0).length).toBeGreaterThan(KEPT_TABS.length);
            expect((await player.cutsceneCamera())?.active ?? false).toBe(false);
        }, 60_000);
    });

    describe('shown again, and left in the middle', () => {
        it('costs 50 coins, which one without them does not see', async () => {
            await player.click(`npc:${onStage(GUARD)!.worldIndex}`, 'Talk-to');
            const said = await talkThrough(player, time, ['Can I see that recording again, please?']);
            expect(said).toContain(`I'd like you to pay me 50 gp first.`);
            expect(said).toContain(`I'm not carrying that much.`);
            expect(said).toContain('Oh well, maybe another day.');
            expect(server().lock.has('cutscene')).toBe(false);
        }, 120_000);

        it('lets a player log out, back where they stood, with their own look, and 50 coins poorer', async () => {
            server().giveItem({ itemId: 995, amount: 120 });
            await time.advance(1);
            const said = await talkToGuard(['Can I see that recording again, please?', `Ok, here's 50 gp.`]);
            expect(said).toContain('Pay 50 gp to see the recording again?');
            await untilOnStage();
            await time.advance(75);
            expect(cast()).toContain(OLD_MAN);
            expect(server().position.y).toBeGreaterThan(4900);
            expect(watchedFrom.y).toBeLessThan(4900);

            await scene.relog(time);
            expect(cast()).toEqual([]);
            expect({ x: server().position.x, y: server().position.y }).toEqual(watchedFrom);
            expect(server().savedMetadata.npcTransformation).toBeUndefined();
            expect(server().lock.locked).toBe(false);
            expect(server().inventory.amount(995)).toBe(70);
            const { interfaces } = await player.look(0);
            expect(interfaces.walkable).toBeNull();
            await player.walkTo(watchedFrom.x + 2, watchedFrom.y);
            await time.advance(4);
            expect(server().position.x).toBe(watchedFrom.x + 2);
        }, 240_000);
    });
});
