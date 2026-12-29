import { RECRUIT, RECRUIT_SHEET, VETERAN, VETERAN_SHEET } from '@plugins/npcs/falador/guards.characters';
import { EMOTE, GUARD_TOPICS } from '@plugins/npcs/falador/guards.topics';
import type { Observation } from './clock';
import { Scene } from './scene';

/**
 * Two guards as background characters, watched through the client: they salute, talk to each other in lines a
 * writer wrote, hold still for a player who talks to them and carry on after, and do the same again from the
 * same seed.
 */
describe('an afternoon at the gate', () => {
    const SEED = 2468;
    const VETERAN_AT = { x: 3222, y: 3220 };
    const RECRUIT_AT = { x: 3224, y: 3219 };
    const PLAYER_AT = { x: 3223, y: 3213 };
    const VETERAN_ID = 9;
    const RECRUIT_ID = 10;
    // Background characters are slow; twenty minutes of the game day is enough to hear them
    const WATCH_TICKS = 1200;
    const HUMAN_DEATH = 836;
    // Thieving 40 for a guard's pocket
    const FIGHTER = { attack: 50, strength: 50, defence: 50, hitpoints: 50, thieving: 40 };

    const knownLines = (): Set<string> => {
        const known = new Set<string>();
        for (const graph of Object.values(GUARD_TOPICS)) {
            for (const beat of Object.values(graph.beats)) {
                if (beat.say) {
                    known.add(beat.say);
                }
            }
        }
        const fromBeats = (beats: { say?: string }[]) => beats.forEach(beat => beat.say && known.add(beat.say));
        for (const sheet of [VETERAN_SHEET, RECRUIT_SHEET]) {
            sheet.breakOff.forEach(line => known.add(line));
            for (const state of Object.values(sheet.states)) {
                if (state.kind === 'notice') {
                    state.lines.forEach(line => known.add(line));
                    (state.familiar ?? []).forEach(tier => tier.lines.forEach(line => known.add(line)));
                }
                if (state.kind === 'fidget') {
                    state.beats.forEach(way => fromBeats(way.to));
                }
                if (state.kind === 'salute') {
                    fromBeats([state.beat]);
                }
            }
            Object.values(sheet.reactions ?? {}).forEach(ways => ways.forEach(way => fromBeats(way.to)));
        }
        return known;
    };

    const chat = (observations: Observation[]) => observations.filter(o => o.type === 'npc.chat');
    const animations = (observations: Observation[]) => observations.filter(o => o.type === 'npc.animation');
    const transcript = (observations: Observation[]) => chat(observations).map(o => `${o.tick} ${o.id}: ${o.text}`);

    const RECRUIT_ATTACKED_LINES = ['Help! Sir! Help!', 'I am not paid enough for this.', 'Ow! I mean, halt!'];

    describe('watched for twenty minutes', () => {
        let scene: Scene;
        let watched: Observation[];
        let afterTalk: Observation[];
        let caught: Observation[];
        let caughtChat: string[];
        let attacked: Observation[];
        let attackedChat: string[];

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED, hour: 14 });
            await scene.spawnNpc(VETERAN, VETERAN_AT, 'SOUTH');
            await scene.spawnNpc(RECRUIT, RECRUIT_AT, 'SOUTH');
            // Strong enough to beat a level-21 guard bare-handed, since the swing at the recruit is a real fight
            scene.placePlayer({ at: PLAYER_AT, skills: FIGHTER });
            const { player, time } = await scene.begin();

            watched = (await time.advance(WATCH_TICKS)).observations;

            // The guards have moved by now; the veteran is picked by who it is, not by where it stands
            // A hand in a guard's pocket comes out clean about half the time at 40, so the player tries until caught
            caught = [];
            for (let attempt = 0; attempt < 8; attempt++) {
                const veteran = (await player.look()).entities.find(entity => entity.type === 'npc' && entity.id === VETERAN_ID);
                await player.click(veteran!.ref, 'Pickpocket');
                // Walking up takes a few ticks, during which the veteran may notice the player and say so first
                caught.push(...(await time.advance(12)).observations);
                caughtChat = (await player.look(0)).chat.map(line => line.text);
                if (caughtChat.includes("You've been stunned!")) {
                    break;
                }
            }

            // A stunned thief can do nothing until the birds stop
            await time.advance(9);
            const recruit = (await player.look()).entities.find(entity => entity.type === 'npc' && entity.id === RECRUIT_ID);
            await player.click(recruit!.ref, 'Attack');
            // Bare hands take some ten swings on the average, and sixteen by the pack's dice: fifty that don't are a fault
            attacked = (
                await time.until({ observation: 'npc.animation', where: { id: RECRUIT_ID, animation: HUMAN_DEATH }, maxTicks: 200 })
            ).observations;
            attackedChat = (await player.look(0)).chat.map(line => line.text);
            afterTalk = (await time.advance(WATCH_TICKS)).observations;
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('has both guards say something', () => {
            expect(new Set(chat(watched).map(o => o.id))).toEqual(new Set([VETERAN_ID, RECRUIT_ID]));
        });

        it('says only lines a writer wrote', () => {
            const known = knownLines();
            for (const line of chat(watched).map(o => String(o.text))) {
                expect(known.has(line)).toBe(true);
            }
        });

        it('shows only the emotes the sheets use', () => {
            const allowed = new Set<number>([...Object.values(EMOTE), -1]);
            for (const animation of animations(watched).map(o => Number(o.animation))) {
                expect(allowed.has(animation)).toBe(true);
            }
        });

        it('has the recruit salute the veteran', () => {
            expect(animations(watched).some(o => o.id === RECRUIT_ID && o.animation === EMOTE.salute)).toBe(true);
        });

        it("gives a caught pickpocket 2006's reaction, and nothing invented", () => {
            const said = chat(caught)
                .filter(o => o.id === VETERAN_ID)
                .map(o => String(o.text));
            // The operator's ruling (review thieving #2): the one line, the stun, no angry emote
            expect(said).toContain("What do you think you're doing?");
            // Its ambient lines may come as the player walks up; the invented catch lines may not
            const invented = ['Oi! Hands off.', 'Not today, thief.', 'Hey! I saw that!', 'Sir! Sir! A thief!', "Er... please don't."];
            expect(said.filter(line => invented.includes(line))).toEqual([]);
            expect(animations(caught).some(o => o.id === VETERAN_ID && o.animation === EMOTE.angry)).toBe(false);
            expect(caughtChat).toEqual(expect.arrayContaining(["You fail to pick the guard's pocket.", "You've been stunned!"]));
        });

        it('has the recruit cry out when struck, fight back, and fall', () => {
            const said = chat(attacked)
                .filter(o => o.id === RECRUIT_ID)
                .map(o => String(o.text));
            expect(said.some(line => RECRUIT_ATTACKED_LINES.includes(line))).toBe(true);
            expect(attackedChat.some(line => line.includes('think better'))).toBe(false);
            expect(attacked.some(o => o.type === 'self.hit')).toBe(true);
            expect(animations(attacked).some(o => o.id === RECRUIT_ID && o.animation === HUMAN_DEATH)).toBe(true);
        });

        it('carries on with the banter afterwards, once the recruit is back at its post', () => {
            expect(chat(afterTalk).length).toBeGreaterThan(0);
            expect(chat(afterTalk).some(o => o.id === RECRUIT_ID)).toBe(true);
        });
    });

    describe('watched again from the same seed', () => {
        let first: string[];
        let second: string[];

        const watch = async (): Promise<string[]> => {
            const scene = await Scene.create({ seed: SEED, hour: 14 });
            await scene.spawnNpc(VETERAN, VETERAN_AT, 'SOUTH');
            await scene.spawnNpc(RECRUIT, RECRUIT_AT, 'SOUTH');
            scene.placePlayer({ at: PLAYER_AT });
            const { time } = await scene.begin();
            const lines = transcript((await time.advance(900)).observations);
            await scene.destroy();
            return lines;
        };

        beforeAll(async () => {
            first = await watch();
            second = await watch();
        });

        it('says the same lines on the same ticks', () => {
            expect(first.length).toBeGreaterThan(0);
            expect(second).toEqual(first);
        });
    });

    describe('the world clock', () => {
        let scene: Scene;
        let atStart: number;
        let later: number;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED, hour: 23 });
            atStart = scene.hour;
            scene.placePlayer({ at: PLAYER_AT });
            const { time } = await scene.begin();
            await time.advance(100);
            later = scene.hour;
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('starts at the hour the scene asked for', () => {
            expect(Math.floor(atStart)).toBe(23);
        });

        it('passes an hour in a hundred ticks and wraps at midnight', () => {
            expect(later).toBeLessThan(atStart);
            expect(later).toBeGreaterThanOrEqual(0);
        });
    });
});
