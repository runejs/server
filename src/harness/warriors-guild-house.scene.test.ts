import { widgets } from '@engine/config/config-handler';
import type { SkillName } from '@engine/world/actor/skills';
import { earnKegTokens, earnTokens, kegTokens, tokensEarned } from '@plugins/minigames/warriors-guild/tokens';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { fillPack } from './util/full-pack';
import { oneByOne } from './util/one-by-one';
import { quester } from './util/quester';

/**
 * The Warriors' Guild's house: who the front door lets in (Jagex's manual, article 2626, and film sB2oqPgruaM, 29 December 2006), its
 * other doors and its stairs (recorded, OSRS 2262 and 3276), its people, and the tokens they pay out.
 */
describe("the Warriors' Guild's house", () => {
    const TOKEN = 'rs:warrior_guild_token';
    const OUTSIDE = { x: 2879, y: 3546 };
    const CLAIM = 'May I claim my tokens please?';
    /** Who pays, and where to look for them. */
    const STAFF: [name: string, key: string, at: { x: number; y: number; level?: number }][] = [
        ['Shanomi', 'rs:shanomi', { x: 2856, y: 3542 }],
        ['Ajjat', 'rs:ajjat', { x: 2852, y: 3551 }],
        ['Gamfred', 'rs:gamfred', { x: 2839, y: 3541, level: 1 }],
        ['Sloane', 'rs:sloane', { x: 2852, y: 3550, level: 1 }],
        ['the northern referee', 'rs:ref', { x: 2868, y: 3555, level: 1 }],
        ['the southern referee', 'rs:ref:4300', { x: 2866, y: 3545, level: 1 }],
        ['Kamfreena', 'rs:kamfreena', { x: 2844, y: 3540, level: 2 }],
    ];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;
    const at = (): [number, number, number] => {
        const { x, y, level } = q.me().position;
        return [x, y, level];
    };
    const setTo = (skill: SkillName, level: number): void => {
        const { skills } = q.me();
        skills.setExp(skill, skills.getExpForLevel(level));
        skills.setLevel(skill, level);
    };
    /** Opens a door from where the player stands and gives where that takes them. */
    const opens = async (id: number, door: { x: number; y: number }): Promise<[number, number, number]> => {
        await q.clicks(id, door, 'Open');
        await time.advance(8);
        return at();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2626, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: OUTSIDE, skills: { attack: 65, strength: 64 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    beforeEach(() => {
        q.me().interfaceState.closeAllSlots();
        q.me().inventory.clear();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('turns away a player of 129 levels, as on film, and Ghommal tells them why', async () => {
        await q.clicks(15653, { x: 2877, y: 3546 }, 'Open');
        await time.advance(5);
        const box = (await player.interfaces()).widgets.chatbox ?? [];
        expect(box.map(({ text }) => text ?? '').join(' ')).toContain(
            'You need to have a combined attack and strength level of at least 130.',
        );
        expect(at()[0]).toBeGreaterThanOrEqual(2877);
        q.me().interfaceState.closeAllSlots();
        const said = await q.talksTo('rs:ghommal');
        expect(said).toContain('You not pass. You too weedy.');
        expect(said).toContain('When you a bigger, stronger warrior, you come back.');
    }, 120_000);

    it('lets in one of 130, and out again', async () => {
        setTo('strength', 65);
        expect(await q.talksTo('rs:ghommal')).toContain('Ghommal welcome you to Warrior Guild!');
        await q.goTo(OUTSIDE);
        expect(await opens(15653, { x: 2877, y: 3546 })).toEqual([2876, 3546, 0]);
        expect(await opens(15653, { x: 2877, y: 3546 })).toEqual([2877, 3546, 0]);
    }, 120_000);

    it('has its other doors open for whoever goes through, and shut behind them', async () => {
        const { tries, judged } = oneByOne();
        for (const [name, id, door, from, to] of [
            ['the animation room, left', 15641, { x: 2854, y: 3546 }, { x: 2854, y: 3547 }, [2854, 3545, 0]],
            ['the animation room, right', 15644, { x: 2855, y: 3546 }, { x: 2855, y: 3547 }, [2855, 3545, 0]],
            ['the dummies', 15650, { x: 2853, y: 3554 }, { x: 2852, y: 3554 }, [2854, 3554, 0]],
            ['the target', 15647, { x: 2842, y: 3542 }, { x: 2842, y: 3541, level: 1 }, [2842, 3542, 1]],
        ] as const) {
            await tries(name, async () => {
                await q.goTo(from);
                expect(await opens(id, door)).toEqual(to);
                const back = await opens(id, door);
                expect(Math.max(Math.abs(back[0] - to[0]), Math.abs(back[1] - to[1]))).toBe(1);
            });
        }
        judged();
    }, 300_000);

    it('has two heavy doors that are pushed, on the recorded ticks', async () => {
        for (const [id, y] of [
            [15660, 3551],
            [15658, 3552],
        ]) {
            await q.goTo({ x: 2850, y, level: 1 });
            await q.clicks(id, { x: 2852, y }, 'Open');
            const steps: Record<string, number> = {};
            let tick = 0;
            const strength = q.me().skills.strength.exp;
            for (; tick < 14 && at()[0] < 2853; tick++) {
                const { observations } = await time.advance(1);
                if (at()[0] === 2852) {
                    steps.onTheTile ??= tick;
                }
                if (observations.some(({ type, id }) => type === 'self.animation' && id === 2572)) {
                    steps.pushes ??= tick;
                }
                if (observations.some(({ message }) => String(message).startsWith('The door creaks slowly open'))) {
                    steps.through ??= tick;
                }
            }
            expect(at()).toEqual([2853, y, 1]);
            expect([steps.pushes - steps.onTheTile, steps.through - steps.onTheTile]).toEqual([2, 3]);
            expect(q.me().skills.strength.exp - strength).toBeLessThanOrEqual(id === 15660 ? 1 : 11);
            await time.advance(3);
            expect(await opens(id, { x: 2852, y })).toEqual([2852, y, 1]);
        }
    }, 240_000);

    it('has stairs from floor to floor', async () => {
        await q.goTo({ x: 2842, y: 3539 });
        const flights: [number, { x: number; y: number }, string, [number, number, number]][] = [
            [1738, { x: 2839, y: 3537 }, 'Climb-up', [2840, 3539, 1]],
            [1739, { x: 2839, y: 3537 }, 'Climb-up', [2840, 3539, 2]],
            [15638, { x: 2840, y: 3538 }, 'Climb-down', [2841, 3538, 1]],
            [1739, { x: 2839, y: 3537 }, 'Climb-down', [2841, 3538, 0]],
        ];
        for (const [id, stairs, option, landing] of flights) {
            await q.clicks(id, stairs, option);
            await time.advance(6);
            expect(at()).toEqual(landing);
        }
    }, 240_000);

    it('has its people tell of the guild', async () => {
        const { tries, judged } = oneByOne();
        for (const [key, where, choices, hears] of [
            [
                'rs:harrallak_menarous',
                { x: 2866, y: 3546 },
                ["Quite a place you've got here.", 'Tell me about the defence training area.', 'Tell me about tokens.'],
                ['... and even anvils.', 'If I told you it would spoil the surprise!'],
            ],
            [
                'rs:shanomi',
                { x: 2856, y: 3542 },
                ['What do I do here?', 'Where do the machines come from?', 'Bye!'],
                ['KA-POOF!', 'Make them I did, with magics.', 'Health be with you travelling.'],
            ],
            [
                'rs:ajjat',
                { x: 2852, y: 3551 },
                [
                    'Can you tell me about skillcapes, please?',
                    'Black Knight? Why are you here?',
                    "What's the Dummy Room all about?",
                    'Bye!',
                ],
                ['did not match with my ideals', 'the one holding daggers', 'Stay away from the dark side.'],
            ],
            [
                'rs:sloane',
                { x: 2852, y: 3550, level: 1 },
                ['Can you tell me a bit about skillcapes?', 'What can I do here?', "That's a big axe!", 'Bye!'],
                ['I personally prefer ground ashes', 'I won the axe and let the poor creature go!', 'Be well, warrior'],
            ],
            [
                'rs:ref',
                { x: 2868, y: 3555, level: 1 },
                ['Tell me about the Shot Put area.'],
                ['There are two different weights of shot...', 'The Referee sighs, rolls his eyes and continues....'],
            ],
            ['rs:ref:4300', { x: 2866, y: 3545, level: 1 }, ['Do you have any tips for me?'], ['a fine powder applied to the hands']],
            [
                'rs:kamfreena',
                { x: 2844, y: 3540, level: 2 },
                ['Where are they from?', 'How did they get here?', 'Why are they here?', 'Bye!'],
                ['One cyclops, many cyclopes.', 'the far east lands', "you'll need to earn 100 tokens before I'll let you in!"],
            ],
        ] as [string, { x: number; y: number; level?: number }, string[], string[]][]) {
            await tries(key, async () => {
                await q.goTo(where);
                const said = await q.talksTo(key, choices);
                expect(hears.filter(line => !said.includes(line))).toEqual([]);
            });
        }
        judged();
    }, 900_000);

    it('has Gamfred hand out one shield, by the option and by talk', async () => {
        await q.goTo({ x: 2839, y: 3541, level: 1 });
        const said = await q.talksTo('rs:gamfred', [
            'Yes, beautiful piece of engineering.',
            'No, how do I do that?',
            'May I have a shield please?',
        ]);
        expect(said).toContain('The dwarf hands you a large shield.');
        expect(q.held('rs:defensive_shield')).toBe(1);
        expect(await q.talksTo('rs:gamfred', [], 'Claim-Shield')).toContain('Silly muffin, you have one already!');
        q.me().inventory.clear();
        fillPack(q.me());
        expect(await q.talksTo('rs:gamfred', [], 'Claim-Shield')).toContain("you've no space for it.");
        q.me().inventory.clear();
        await q.talksTo('rs:gamfred', [], 'Claim-Shield');
        expect(q.held('rs:defensive_shield')).toBe(1);
    }, 300_000);

    it.each(STAFF)(
        '%s pays out what is written in the book, by the option',
        async (_name, key, where) => {
            await q.goTo(where);
            expect(tokensEarned(q.me())).toBe(0);
            const none = await q.talksTo(key, [], 'Claim-Tokens');
            expect(none).toContain(CLAIM);
            expect(none).toMatch(/you have not earned any tokens yet|No tokens earned have you/);
            earnTokens(q.me(), 12);
            const paid = await q.talksTo(key, [], 'Claim-Tokens');
            expect(paid).toMatch(/you've earned 12 tokens!|Earned you have 12 tokens!/);
            expect([q.held(TOKEN), tokensEarned(q.me())]).toEqual([12, 0]);
        },
        240_000,
    );

    it('pays by talk too, keeps what a full pack has no room for, and says "token" of one', async () => {
        await q.goTo({ x: 2852, y: 3551 });
        earnTokens(q.me(), 1);
        fillPack(q.me());
        expect(await q.talksTo('rs:ajjat', [CLAIM])).toContain("You don't have space to carry them.");
        expect(tokensEarned(q.me())).toBe(1);
        q.me().inventory.clear();
        expect(await q.talksTo('rs:ajjat', [CLAIM])).toContain("you've earned 1 token!");
        expect(q.held(TOKEN)).toBe(1);
    }, 240_000);

    it("has Jimmy write the kegs' tokens into the book, and pay none himself", async () => {
        await q.goTo({ x: 2868, y: 3540, level: 1 });
        expect(await q.talksTo('rs:jimmy', ['Tell me about this room.', 'Tell me how to balance kegs.', CLAIM])).toContain(
            "You ain't earnt any mate!",
        );
        earnKegTokens(q.me(), 4);
        expect(await q.talksTo('rs:jimmy', [CLAIM])).toContain('The rather drunk Jimmy scribbles the tokens');
        expect([kegTokens(q.me()), tokensEarned(q.me()), q.held(TOKEN)]).toEqual([0, 4, 0]);
    }, 240_000);

    it('has Jade open the bank, by talk and by the option', async () => {
        const isOpen = () => q.me().interfaceState.widgetOpen('screen', widgets.bank.screenWidget.widgetId);
        await q.goTo({ x: 2843, y: 3543 });
        expect(await q.talksTo('rs:jade', ['How long have you worked here?'])).toContain('Oh ever since the Guild opened.');
        q.me().interfaceState.closeAllSlots();
        await q.talksTo('rs:jade', ["I'd like to access my bank account, please."]);
        await q.until(isOpen, 5);
        expect(isOpen()).toBe(true);
        q.me().interfaceState.closeAllSlots();
        await time.advance(1);
        await q.clicks(2213, { x: 2842, y: 3543 }, 'Use-quickly');
        await q.until(isOpen, 10);
        expect(isOpen()).toBe(true);
    }, 240_000);

    it('has Shanomi speak every fifteen ticks, one saying after the other', async () => {
        await q.goTo({ x: 2856, y: 3542 });
        const { observations } = await time.advance(46);
        const said = observations.filter(({ type, index }) => type === 'npc.chat' && index === q.near('rs:shanomi').worldIndex);
        expect(said.length).toBeGreaterThanOrEqual(3);
        expect(new Set(said.slice(1).map(({ tick }, i) => tick - said[i].tick))).toEqual(new Set([15]));
        expect(new Set(said.map(({ text }) => text)).size).toBe(said.length);
    }, 120_000);

    it("sells its skill's cape to a master: Ajjat's and Sloane's", async () => {
        for (const [key, skill, where, choices] of [
            [
                'rs:ajjat',
                'attack',
                { x: 2852, y: 3551 },
                ['May I buy a Skillcape of Attack, please?', 'I would gladly pay such a paltry sum for a splendid cape.'],
            ],
            ['rs:sloane', 'strength', { x: 2852, y: 3550, level: 1 }, ['May I buy a Skillcape of Strength, please?', 'Sure.']],
        ] as const) {
            setTo(skill, 99);
            q.me().inventory.clear();
            q.give({ 'rs:coins': 99_000 });
            await q.goTo(where);
            await q.talksTo(key, [...choices]);
            const cape = skill === 'attack' ? 'rs:attack_cape' : 'rs:strength_cape_t';
            expect([q.held(cape), q.held(`rs:${skill}_hood`), q.held('rs:coins')]).toEqual([1, 1, 0]);
        }
    }, 300_000);
});
