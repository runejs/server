import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { inMultiwayArea } from '@plugins/combat/core/areas';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { doorOpenOffset } from '@plugins/objects/doors/walk-through-door';
import { WAR, betweenDoors } from '@plugins/world/stronghold/doors';
import { filestore } from '@server/game/game-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { answer, asked, whereDoorsAsk } from './util/door-questions';

/**
 * The Stronghold of Security's way in and its first floor, walked as a player does: Litara, the hole, the door that greets and the one
 * that asks, the dead explorer and his notes, the portal, the Gift of Peace, and the ladder and the chain out.
 */
describe('the Stronghold of Security, Vault of War', () => {
    const INVENTORY_TAB = 3;
    const START = '1859,5243';
    const SURFACE = '3081,3421';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;

    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => `${self().position.x},${self().position.y}`;
    const goTo = async (x: number, y: number) => {
        self().teleport(new Position(x, y));
        await time.advance(3);
    };
    const lines = async () => (await player.look()).chat.map(({ text }) => text);
    const amount = (key: string) => self().inventory.amount(gameId(key));
    /** Each tick from here on: where the player stands and what they were told to play. */
    const watch = async (ticks: number): Promise<string[]> => {
        const seen: string[] = [];
        const animation = jest.spyOn(self(), 'playAnimation');
        const sound = jest.spyOn(self(), 'playSound');
        for (let tick = 0; tick < ticks; tick++) {
            await time.advance(1);
            const played = [...animation.mock.calls, ...sound.mock.calls].map(([what]) => String(what));
            if (played.length || !seen.length || !seen[seen.length - 1].startsWith(at())) {
                seen.push([at(), ...played].join(' '));
            }
            animation.mockClear();
            sound.mockClear();
        }
        animation.mockRestore();
        sound.mockRestore();
        return seen;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 105 });
        scene.placePlayer({ at: { x: 3082, y: 3423 } });
        ({ player, time } = await scene.begin());
        self().inventory.clear();
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has every door of the floor between a room and a passage', () => {
        const doors = filestore.regionStore
            .getLandscapeFile(29, 81)!
            .landscapeObjects.filter(({ objectId }) => WAR.doors.includes(objectId));
        expect(doors).toHaveLength(72);
        for (const door of doors) {
            const [dx, dy] = doorOpenOffset(door);
            const sides = [betweenDoors(WAR, door.x, door.y), betweenDoors(WAR, door.x + dx, door.y + dy)];
            expect([door.x, door.y, ...sides.sort()]).toEqual([door.x, door.y, false, true]);
        }
    });

    it('fights many against one', () => {
        expect(inMultiwayArea(new Position(1870, 5230))).toBe(true);
    });

    it('is pointed out by Litara, whose brother went in', async () => {
        const litara = scene.world.npcList.find(npc => npc?.key === 'rs:litara')!;
        await player.click(`npc:${litara.worldIndex}`, 'Talk-to');
        const said = await talkThrough(player, time, ["I'm looking for a stronghold or something..."]);
        expect(said).toContain('You look lost, are you okay?');
        expect(said).toContain('Litara points at the hole in the ground that looks like you could squeeze through.');
        expect(said).toContain("I'll certainly keep my eyes open.");
    });

    it('is entered by the hole', async () => {
        await goTo(3082, 3422);
        await player.click('object:16154@3081,3420', 'Climb-down');
        await chat.until('You squeeze through the hole');
        expect(at()).toBe(START);
        await time.advance(1);
        await chat.click('Click here to continue');
    });

    it('greets at the first door, and takes the player through it', async () => {
        await goTo(1859, 5239);
        await player.click('object:16123@1858,5238', 'Open');
        await chat.until('Greetings Adventurer.');
        await time.advance(1);
        await chat.click('Click here to continue');
        await chat.until('beware of the various monsters that dwell within.');
        await time.advance(1);
        await player.click((await chat.widgets()).find(({ text }) => text === 'Click here to continue')!.ref);
        expect(await watch(4)).toEqual(['1858,5239 4282 rs:sound/sos_through_door', '1858,5238 4283']);
        // Nothing more is said on films before November 2007
        expect(await chat.text()).not.toContain('Oh my! I just got sucked through that door... what a');
    });

    describe('lets go of who breaks off', () => {
        const stops: [stop: string, goThere: () => Promise<void>][] = [
            ['at the question', async () => void (await asked(chat))],
            [
                'at the choices',
                async () => {
                    const { choices } = await asked(chat);
                    await time.advance(1);
                    await chat.click('Click here to continue');
                    await chat.until(choices[0].say);
                },
            ],
            ['in the middle of the reply', async () => answer(chat, time, await asked(chat), false)],
        ];
        const letsGo = async () => {
            await time.advance(6);
            expect(at()).toBe('1858,5238');
            expect(await chat.text()).toEqual([]);
        };

        beforeEach(() => goTo(1858, 5236));

        it.each(stops)(
            'by walking away %s',
            whereDoorsAsk(async (_: string, goThere: () => Promise<void>) => {
                await player.click('object:16123@1858,5235', 'Open');
                await goThere();
                await player.walkTo(1858, 5238);
                await letsGo();
            }),
        );

        it(
            'by logging out in the middle of the reply',
            whereDoorsAsk(async () => {
                await player.click('object:16123@1858,5235', 'Open');
                await stops[2][1]();
                await scene.relog(time);
                await time.advance(3);
                expect(at()).toBe('1858,5236');
                expect(await chat.text()).toEqual([]);
            }),
        );
    });

    it(
        'asks at the second, asks again after a wrong answer, and lets a right one through',
        whereDoorsAsk(async () => {
            await goTo(1858, 5236);
            await player.click('object:16123@1858,5235', 'Open');
            await answer(chat, time, await asked(chat), false);
            expect(at()).toBe('1858,5236');
            await chat.click('Click here to continue');
            await answer(chat, time, await asked(chat), true);
            await chat.click('Click here to continue');
            await time.advance(3);
            expect(at()).toBe('1858,5235');
        }),
    );

    it('lets the player back out of a room without a word, coming out a tick after the step', async () => {
        await player.click('object:16124@1859,5235', 'Open');
        const passed = await watch(7);
        expect(passed.slice(-3)).toEqual([
            expect.stringMatching(/ 4282 rs:sound\/sos_through_door$/),
            expect.stringMatching(/^185[89],5236$/),
            expect.stringMatching(/^185[89],5236 4283$/),
        ]);
        expect(await chat.text()).not.toContain('Gate of War');
    });

    it('has the notes in the dead explorer’s bag, once, and they can be read', async () => {
        await goTo(1860, 5241);
        await player.click('object:16152@1860,5240', 'Search');
        await talkThrough(player, time);
        expect(amount('rs:stronghold_notes')).toBe(1);
        await player.click('object:16152@1860,5240', 'Search');
        await time.advance(4);
        expect(await lines()).toContain("You don't find anything.");
        expect(amount('rs:stronghold_notes')).toBe(1);
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click('item:0', 'Read');
        await time.advance(2);
        const page = ((await player.interfaces()).widgets.screen ?? [])
            .filter(({ visible, text }) => visible && text)
            .map(({ text }) => text);
        expect(page.join(' ')).toContain('Stronghold of Security - Notes');
        self().interfaceState.closeAllSlots();
        await time.advance(1);
    });

    it('keeps its portal from the inexperienced', async () => {
        await goTo(1864, 5238);
        await player.click('object:16150@1863,5238', 'Use');
        await time.advance(4);
        expect(await lines()).toContain('You are not of sufficient experience to take the shortcut through this level.');
        expect(at()).toBe('1864,5238');
    });

    it('rewards who opens the Gift of Peace, once', async () => {
        await goTo(1907, 5223);
        const coins = amount('rs:coins');
        await player.click('object:16135@1907,5222', 'Open');
        expect(await talkThrough(player, time)).toContain('You have also unlocked the Flap emote!');
        expect(amount('rs:coins') - coins).toBe(2000);
        expect(self().savedMetadata.unlockedEmotes).toContain('FLAP');
        await player.click('object:16135@1907,5222', 'Open');
        expect(await talkThrough(player, time)).toContain('You have already claimed your reward from this level.');
        expect(amount('rs:coins') - coins).toBe(2000);
    });

    it('opens its portal to who has finished the floor', async () => {
        await goTo(1864, 5238);
        await player.click('object:16150@1863,5238', 'Use');
        await time.advance(4);
        expect(at()).toBe('1914,5222');
        expect(await lines()).toContain('You enter the portal to be whisked through to the treasure room.');
    });

    it.each([
        ['the ladder of the last room', [1912, 5226], 'object:16148@1913,5226', SURFACE, 'You climb up the ladder to the surface.'],
        ['the ladder of the first', [1859, 5243], 'object:16148@1859,5244', SURFACE, 'You climb up the ladder to the surface.'],
        [
            'the chain',
            [1880, 5232],
            'object:16146@1881,5232',
            START,
            'You climb up the ladder which seems to twist and wind in all directions.',
        ],
    ] as const)('is left by %s', async (_, [x, y], ref, to, line) => {
        await goTo(x, y);
        await player.click(ref, 'Climb-up');
        await time.advance(5);
        expect(at()).toBe(to);
        expect(await lines()).toContain(line);
    });

    describe('among its monsters', () => {
        /** The nearest creature of a kind, in the player's reach. */
        const nearest = (key: string): Npc =>
            scene.world.npcList
                .filter((npc): npc is Npc => npc?.key === key && npc.exists && !isDying(npc))
                .sort((one, other) => self().position.distanceBetween(one.position) - self().position.distanceBetween(other.position))[0];
        const beside = async (key: string): Promise<Npc> => {
            const npc = nearest(key);
            await goTo(npc.position.x, npc.position.y);
            return npc;
        };

        const turnsOnPlayer = async (npc: Npc, within: number): Promise<void> => {
            for (let tick = 0; tick < within && combatStateOf(npc).target !== self(); tick++) {
                await time.advance(1);
            }
            expect(combatStateOf(npc).target).toBe(self());
        };

        beforeAll(() => {
            self().skills.setExp('hitpoints', self().skills.getExpForLevel(40));
            self().skills.setLevel('hitpoints', 40);
        });

        it('has a minotaur that fights back, and does not begin', async () => {
            await goTo(1880, 5218);
            const minotaur = await beside('rs:minotaur');
            await time.advance(10);
            expect(combatStateOf(minotaur).target).not.toBe(self());
            // He strolls about, out of the view too: he is walked up to and struck where he stands by now
            await goTo(minotaur.position.x, minotaur.position.y);
            await player.click(`npc:${minotaur.worldIndex}`, 'Attack');
            await turnsOnPlayer(minotaur, 20);
        });

        it('has wolves that go for an adventurer of low level', async () => {
            await goTo(1889, 5215);
            const wolf = await beside('rs:wolf:4414');
            await turnsOnPlayer(wolf, 40);
        });
    });
});
