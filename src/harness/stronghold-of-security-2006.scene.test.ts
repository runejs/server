import { findNpc, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { currentSeed, rollAlways, seedRandom } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, isDying, underAttackBy } from '@plugins/combat/core/combat-state';
import { QUESTIONS } from '@plugins/world/stronghold/questions';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { standBeside } from './util/stand-beside';

/**
 * The Stronghold of Security against the list of what must be so there in 2006 (research/SHOULD-BE-SO-2006.md, section 1), row by row: the
 * words and numbers here are the list's, off Jagex's guide, tip.it's and films of 2006, and none is taken from the plugin. One player goes
 * through as a newcomer of combat level 3, and only then grows strong for the fights.
 */
const START_OF = { war: '1859,5243', famine: '2042,5245', pestilence: '2123,5252', death: '2358,5215' };
const SURFACE = '3081,3421';
const CONTINUE = 'Click here to continue';
const EMOTES_TAB = 12;
const INVENTORY_TAB = 3;

type Tile = [x: number, y: number];

describe('the Stronghold of Security, as it was in 2006', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    /** What the chatbox was sent, a line at a time, since it was last emptied. */
    const said: string[] = [];

    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => `${self().position.x},${self().position.y}`;
    /** Puts the player on a tile, hale: a newcomer among monsters is only there to look at the place. */
    const goTo = async ([x, y]: Tile) => {
        self().skills.setLevel('hitpoints', 99);
        self().teleport(new Position(x, y));
        await time.advance(3);
        said.length = 0;
    };
    const amount = (key: string) => self().inventory.amount(gameId(key));
    const seen = async (name: string) => (await player.look(16)).entities.filter(entity => entity.name === name);
    const goOn = async () => {
        await time.advance(1);
        await chat.click(CONTINUE);
    };
    const use = async (from: Tile, ref: string, option: string, ticks = 5) => {
        await goTo(from);
        await player.click(ref, option);
        await time.advance(ticks);
    };
    /**
     * Opens the second door of the first pair, which asks this question and no other, and takes its first box away. Not for the first two
     * of the list: the roll that picks them is one at which a door asks nothing.
     */
    const askedAtTheDoor = async (ask: string): Promise<void> => {
        const which = QUESTIONS.findIndex(question => question.ask === ask);
        expect(which).not.toBe(-1);
        const seed = currentSeed()!;
        rollAlways((which + 0.5) / QUESTIONS.length);
        try {
            await goTo([1858, 5236]);
            await player.click('object:16123@1858,5235', 'Open');
            await chat.until(`To pass you must answer me this: ${ask}`);
        } finally {
            seedRandom(seed);
        }
        await goOn();
        await chat.until('Select an Option');
        await time.advance(1);
    };
    const doesEmote = async (button: number, animation: number) => {
        await player.openTab(EMOTES_TAB);
        await time.advance(1);
        const ref = `widget:${(widgets.emotesTab << 16) | button}`;
        await player.scroll(ref);
        await time.advance(1);
        const plays = jest.spyOn(self(), 'playAnimation');
        await player.click(ref);
        await time.advance(2);
        const played = plays.mock.calls.map(([what]) => what);
        plays.mockRestore();
        expect(played).toContain(animation);
        await time.advance(6);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2006 });
        scene.placePlayer({ at: { x: 3082, y: 3422 } });
        ({ player, time } = await scene.begin());
        const { advance } = time;
        time.advance = async ticks => {
            const passed = await advance.call(time, ticks);
            for (const { type, message } of passed.observations) {
                if (type === 'message.ReceiveChatboxMessage') {
                    said.push(String(message));
                }
            }
            return passed;
        };
        self().inventory.clear();
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('1: is gone down to by a hole in the middle of the mining patch, where Litara waits', async () => {
        const { entities } = await player.look(16);
        const hole = entities.find(({ type, id }) => type === 'object' && id === 16154)!;
        expect(hole.at).toMatchObject({ x: 3081, y: 3420 });
        const rocks = entities.filter(({ type, name }) => type === 'object' && name === 'Rocks');
        const sides = [
            rocks.some(rock => rock.at.x < hole.at.x),
            rocks.some(rock => rock.at.x > hole.at.x),
            rocks.some(rock => rock.at.y < hole.at.y),
            rocks.some(rock => rock.at.y > hole.at.y),
        ];
        expect(sides).toEqual([true, true, true, true]);
        const litara = entities.find(({ type, name }) => type === 'npc' && name === 'Litara')!;
        expect(Math.max(Math.abs(litara.at.x - hole.at.x), Math.abs(litara.at.y - hole.at.y))).toBeLessThanOrEqual(4);
        await player.click(hole.ref, 'Climb-down');
        await chat.until('You squeeze through the hole');
        await goOn();
        expect(at()).toBe(START_OF.war);
    });

    it('2: greets at the very first door, in two boxes spoken by the door', async () => {
        await goTo([1859, 5239]);
        await player.click('object:16123@1858,5238', 'Open');
        const first = await chat.until(
            'Greetings Adventurer. This place is kept safe by the spirits within the doors. As you pass through you will be asked questions about security. Hopefully you will learn much from us.',
        );
        expect(first).toContain('Gate of War');
        // Still on the near side of it
        expect(self().position.y).toBe(5239);
        await goOn();
        const second = await chat.until('Please pass through and begin your adventure, beware of the various monsters that dwell within.');
        expect(second).toContain('Gate of War');
        await goOn();
        await time.advance(3);
        expect(at()).toBe('1858,5238');
    });

    it('3: has the doors in pairs, of which the first opens freely and the second asks', async () => {
        // From the room south of the pair: into the gap without a word, out of it with a question
        await goTo([1858, 5235]);
        await player.click('object:16123@1858,5235', 'Open');
        await time.advance(5);
        expect(at()).toBe('1858,5236');
        expect(await chat.text()).toEqual([]);
        await askedAtTheDoor('Who is it ok to share my account with?');
        expect(at()).toBe('1858,5236');
    });

    it('4 and 5: lets through who would ignore a stranger, with "Quite good."', async () => {
        await askedAtTheDoor('What do you do if someone asks you for your password or recoveries to make you a player moderator?');
        await chat.click("Don't tell them anything and ignore them.");
        await chat.until('Quite good. But we should try to stop scammers.');
        await goOn();
        await time.advance(4);
        expect(at()).toBe('1858,5235');
    });

    it('6: calls it right not to stay logged in while out of the room', async () => {
        await askedAtTheDoor("Can I leave my account logged in while I'm out of the room?");
        await chat.click('No');
        await chat.until(
            'Correct! This is the safest, both in terms of security and keeping your items! Leaving your character logged in can also allow someone to steal your items or entire account!',
        );
        await goOn();
        await time.advance(4);
        expect(at()).toBe('1858,5235');
    });

    describe.each([
        {
            row: 9,
            floor: 'war',
            what: 'Gift of Peace',
            from: [1907, 5223],
            ref: 'object:16135@1907,5222',
            option: 'Open',
            coins: 2000,
            emote: 'Flap',
            button: 31,
            animation: 4280,
        },
        {
            row: 10,
            floor: 'famine',
            what: 'Grain of Plenty',
            from: [2021, 5217],
            ref: 'object:16077@2021,5215',
            option: 'Search',
            coins: 3000,
            emote: 'Slap Head',
            button: 29,
            animation: 4275,
        },
        {
            row: 11,
            floor: 'pestilence',
            what: 'Box of Health',
            from: [2144, 5281],
            ref: 'object:16118@2144,5280',
            option: 'Open',
            coins: 5000,
            emote: 'Idea',
            button: 32,
            animation: 4276,
        },
    ] as {
        row: number;
        floor: string;
        what: string;
        from: Tile;
        ref: string;
        option: string;
        coins: number;
        emote: string;
        button: number;
        animation: number;
    }[])('the $what', ({ row, from, ref, option, coins, emote, button, animation, floor }) => {
        it(`${row}: gives ${coins} coins and ${emote}`, async () => {
            expect(self().skills.getCombatLevel()).toBe(3);
            await goTo(from);
            const had = amount('rs:coins');
            if (floor === 'pestilence') {
                self().skills.setLevel('hitpoints', 2);
                self().skills.setLevel('strength', 0);
                self().skills.setLevel('attack', 0);
            }
            await player.click(ref, option);
            expect(await talkThrough(player, time)).toContain(`You have also unlocked the ${emote} emote!`);
            expect(amount('rs:coins') - had).toBe(coins);
            if (floor === 'pestilence') {
                expect(self().skills.getLevel('hitpoints')).toBe(10);
                expect(self().skills.getLevel('strength')).toBe(1);
                expect(self().skills.getLevel('attack')).toBe(1);
            }
            await doesEmote(button, animation);
        });

        it('12: gives nothing twice', async () => {
            await goTo(from);
            const had = amount('rs:coins');
            await player.click(ref, option);
            expect(await talkThrough(player, time)).toContain('You have already claimed your reward from this level.');
            expect(amount('rs:coins')).toBe(had);
        });
    });

    it.each([
        ['Gate of War', [1903, 5222], 'object:16149@1902,5222', START_OF.famine, 'Rickety door'],
        ['Rickety door', [2026, 5217], 'object:16081@2026,5218', START_OF.pestilence, 'Oozing barrier'],
        ['Oozing barrier', [2148, 5283], 'object:16115@2148,5284', START_OF.death, 'Portal of Death'],
    ] as [string, Tile, string, string, string][])(
        '7 and 8: asks before the way down from the level of the %s',
        async (door, from, ref, to, below) => {
            await goTo(from);
            expect((await seen(door)).length).toBeGreaterThan(0);
            await player.click(ref, 'Climb-down');
            await chat.until('Are you sure you want to climb down?');
            await time.advance(1);
            await chat.click("No thanks, I don't want to die!");
            await time.advance(3);
            expect(at()).toBe(String(from));
            await player.click(ref, 'Climb-down');
            await chat.until('Are you sure you want to climb down?');
            await time.advance(1);
            said.length = 0;
            await chat.click('Yes, I know that it may be dangerous down there!');
            await time.advance(3);
            expect(at()).toBe(to);
            expect(said).toContain('You climb down the ladder to the next level.');
            expect((await seen(below)).length).toBeGreaterThan(0);
        },
    );

    describe('the Cradle of Life', () => {
        const FROM: Tile = [2344, 5215];
        const search = async (choices: string[]) => {
            await goTo(FROM);
            await player.click('object:16047@2344,5214', 'Search');
            return talkThrough(player, time, choices);
        };

        it('13: lets a newcomer choose, with both pairs in the picture', async () => {
            await goTo(FROM);
            const pictures = jest.spyOn(self().outgoingPackets, 'setItemOnWidget');
            await player.click('object:16047@2344,5214', 'Search');
            await chat.until('As your hand touches the cradle, you hear a voice in your head of a million dead adventurers...');
            await goOn();
            await chat.until('....welcome adventurer... you have a choice....');
            await goOn();
            await chat.until('You can choose between these two pairs of boots.');
            expect(pictures.mock.calls.map(([, , item]) => item).sort()).toEqual(
                [gameId('rs:fancy_boots'), gameId('rs:fighting_boots')].sort(),
            );
            pictures.mockRestore();
            await goOn();
            await chat.until('or even swap them for the other style!');
            await goOn();
            const choices = await chat.until('Choose your style of boots');
            expect(choices).toContain("I'll take the fighting ones!");
            await time.advance(1);
            await chat.click("I'll take the colourful ones!");
            expect(await talkThrough(player, time)).toContain("You have unlocked the 'Stamp Foot' emote.");
            expect(amount('rs:fancy_boots')).toBe(1);
            await doesEmote(30, 4278);
        });

        it('14: swaps the pair on the feet, or leaves it', async () => {
            await player.openTab(INVENTORY_TAB);
            await time.advance(1);
            await player.click(`item:${self().inventory.findIndex(gameId('rs:fancy_boots'))}`, 'Wear');
            await time.advance(2);
            expect(self().equipment.has(gameId('rs:fancy_boots'))).toBe(true);
            const asked = await search(["No thanks, I'll keep these!"]);
            expect(asked).toContain('Would you like to swap your boots to the other style?');
            expect(self().equipment.has(gameId('rs:fancy_boots'))).toBe(true);
            await search(["Yes, I'd like the other pair instead please!"]);
            expect(self().equipment.has(gameId('rs:fancy_boots'))).toBe(false);
            expect(self().equipment.has(gameId('rs:fighting_boots')) || self().inventory.has(gameId('rs:fighting_boots'))).toBe(true);
        });

        it('15: gives another pair for nothing to who lost theirs', async () => {
            self().equipment.clear();
            self().inventory.clear();
            self().giveItem({ itemId: gameId('rs:coins'), amount: 100 });
            expect(await search(["I'll take the colourful ones!"])).toContain('You appear to have lost your boots!');
            expect(amount('rs:fancy_boots')).toBe(1);
            expect(amount('rs:coins')).toBe(100);
        });
    });

    it.each([
        ['Vault of War', [1864, 5238], 'object:16150@1863,5238', 16135],
        ['Catacomb of Famine', [2040, 5240], 'object:16082@2039,5240', 16077],
        ['Pit of Pestilence', [2121, 5258], 'object:16116@2120,5258', 16118],
        ['Sepulchre of Death', [2364, 5212], 'object:16050@2365,5212', 16047],
    ] as [string, Tile, string, number][])(
        '16: whisks who has finished the %s to its treasure room, whatever their level',
        async (_level, from, portal, reward) => {
            expect(self().skills.getCombatLevel()).toBe(3);
            await use(from, portal, 'Use');
            expect(said).toContain('You enter the portal to be whisked through to the treasure room.');
            const there = (await player.look(10)).entities.some(({ type, id }) => type === 'object' && id === reward);
            expect(there).toBe(true);
        },
    );

    it('17: is climbed out of by the four ladders at the levels’ starts', async () => {
        await goTo([2358, 5215]);
        for (const [ref, to] of [
            ['object:16049@2358,5216', START_OF.pestilence],
            ['object:16114@2123,5251', START_OF.famine],
            ['object:16080@2042,5246', START_OF.war],
            ['object:16148@1859,5244', SURFACE],
        ]) {
            await player.click(ref, 'Climb-up');
            await time.advance(5);
            expect(at()).toBe(to);
        }
        expect(said.filter(line => line.startsWith('You climb'))).toEqual([
            'You climb up the ladder to the level above.',
            'You climb up the ladder to the level above.',
            'You climb up the ladder to the level above.',
            'You climb up the ladder to the surface.',
        ]);
    });

    describe('its monsters', () => {
        const ofKind = (key: string): Npc[] =>
            scene.world.npcList.filter((npc): npc is Npc => npc?.key === key && npc.exists && !isDying(npc));
        const apart = (one: Npc, other: Npc) =>
            Math.max(Math.abs(one.position.x - other.position.x), Math.abs(one.position.y - other.position.y));
        const hold = (npc: Npc) => {
            npc.haltRandomMovement();
            npc.walkingQueue.clear();
        };
        /** The two of a kind that stand nearest to each other, and stay there. */
        const twoOf = (key: string): [Npc, Npc] => {
            const all = ofKind(key);
            const pairs = all
                .flatMap((one, i) => all.slice(i + 1).map((other): [Npc, Npc] => [one, other]))
                .filter(([one, other]) => apart(one, other) > 0)
                .sort((a, b) => apart(...a) - apart(...b));
            pairs[0].forEach(hold);
            return pairs[0];
        };
        const strike = async (npc: Npc) => {
            await player.click(`npc:${npc.worldIndex}`, 'Attack');
            await time.advance(1);
        };
        const grow = (levels: Record<string, number>) => {
            for (const [skill, level] of Object.entries(levels)) {
                self().skills.setExp(skill as 'attack', self().skills.getExpForLevel(level));
                self().skills.setLevel(skill as 'attack', level);
            }
        };

        beforeAll(() => {
            // Hard to kill, and unable to kill: the fights go on for as long as they are looked at
            grow({ hitpoints: 99, defence: 99 });
        });

        beforeEach(async () => {
            // Out of the last fight, for as long as a player counts as in it
            self().teleport(new Position(3222, 3218));
            await time.advance(20);
        });

        it('18: fight several against one on the first level', async () => {
            const [one, other] = twoOf('rs:goblin:4408');
            await standBeside(scene, time, one);
            said.length = 0;
            await strike(one);
            for (let tick = 0; tick < 20 && !underAttackBy(self()).includes(one); tick++) {
                await time.advance(1);
            }
            await strike(other);
            for (let tick = 0; tick < 20 && !(underAttackBy(self()).includes(one) && underAttackBy(self()).includes(other)); tick++) {
                await time.advance(1);
            }
            expect(underAttackBy(self())).toEqual(expect.arrayContaining([one, other]));
            expect(said).not.toContain("I'm already under attack.");
        });

        it.each([
            ['second', 'rs:zombie:4393'],
            ['third', 'rs:giant_spider:4400'],
            ['fourth', 'rs:ghost:4387'],
        ])('18: fight one against one on the %s', async (_level, key) => {
            const [one, other] = twoOf(key);
            await standBeside(scene, time, one);
            await strike(one);
            for (let tick = 0; tick < 20 && !underAttackBy(self()).length; tick++) {
                await time.advance(1);
            }
            const [attacker] = underAttackBy(self());
            expect(attacker).toBeDefined();
            said.length = 0;
            await strike(attacker === other ? one : other);
            await time.advance(6);
            expect(said).toContain("I'm already under attack.");
            expect(underAttackBy(self())).toEqual([attacker]);
        });

        it.each(['rs:minotaur', 'rs:minotaur:4406'])('19: %s never begins, not even with a newcomer', async key => {
            grow({ hitpoints: 10, defence: 1 });
            const [minotaur] = ofKind(key);
            await standBeside(scene, time, minotaur);
            for (let tick = 0; tick < 40; tick++) {
                self().skills.setLevel('hitpoints', 99);
                await time.advance(1);
                expect(combatStateOf(minotaur).target).not.toBe(self());
            }
        });

        it('19: a flesh crawler begins with the strongest', async () => {
            grow({ attack: 99, strength: 99, defence: 99, hitpoints: 99, prayer: 99, ranged: 99, magic: 99 });
            expect(self().skills.getCombatLevel()).toBe(126);
            const [crawler] = ofKind('rs:flesh_crawler');
            await standBeside(scene, time, crawler);
            for (let tick = 0; tick < 40 && combatStateOf(crawler).target !== self(); tick++) {
                await time.advance(1);
            }
            expect(combatStateOf(crawler).target).toBe(self());
        });
    });

    it('20: has a skull sceptre in four parts, one from the monsters of each level, for five teleports', async () => {
        const PARTS = ['rs:right_skull_half', 'rs:left_skull_half', 'rs:bottom_of_sceptre', 'rs:top_of_sceptre'];
        const dropped = ['rs:minotaur', 'rs:flesh_crawler', 'rs:catablepon', 'rs:ankou'].map(
            key => PARTS.filter(part => findNpc(key).dropTable?.some(({ itemKey }) => itemKey === part)).length,
        );
        expect(dropped).toEqual([1, 1, 1, 1]);
        self().inventory.clear();
        PARTS.forEach(part => self().giveItem(part));
        const useOn = async (used: string, on: string) => {
            await player.openTab(INVENTORY_TAB);
            await time.advance(1);
            await player.click(`item:${self().inventory.findIndex(gameId(used))}`, 'Use');
            await player.click(`item:${self().inventory.findIndex(gameId(on))}`, 'Use');
            await talkThrough(player, time);
        };
        await useOn('rs:left_skull_half', 'rs:right_skull_half');
        await useOn('rs:top_of_sceptre', 'rs:bottom_of_sceptre');
        await useOn('rs:strange_skull', 'rs:runed_sceptre');
        let teleports = 0;
        while (self().inventory.has(gameId('rs:skull_sceptre')) && teleports < 10) {
            await goTo([3222, 3218]);
            await player.openTab(INVENTORY_TAB);
            await time.advance(1);
            await player.click(`item:${self().inventory.findIndex(gameId('rs:skull_sceptre'))}`, 'Invoke');
            await time.advance(6);
            expect(at()).toBe(SURFACE);
            teleports++;
        }
        expect(teleports).toBe(5);
    });
});
