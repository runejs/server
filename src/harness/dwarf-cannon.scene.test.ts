import { soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { WINDOW } from '@plugins/quests/dwarf-cannon/repair';
import { MOULD, NOTES, QUEST_ID, RAILING, REMAINS, Stage, TOOLKIT, stageOf } from '@plugins/quests/dwarf-cannon/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal } from './talk';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Dwarf Cannon from beginning to end, on foot and by the client: in by the outpost's gate, the six railings, the watch tower and back, the goblins'
 * cave and Lollk, the works of the cannon in their window, Nulodion behind his door, and the scroll.
 */
describe('Dwarf Cannon', () => {
    const PLAY = 1_200_000;
    const LAWGOF = 'Captain Lawgof';
    const SOUTH_OF_GATE = { x: 2567, y: 3448 };
    const BY_LAWGOF = [2570, 3461] as const;
    const RAILINGS = [
        [2563, 3457],
        [2573, 3457],
        [2577, 3457],
        [2559, 3458],
        [2557, 3468],
        [2555, 3479],
    ] as const;
    const TOWER = { first: { x: 2570, y: 3441 }, second: { x: 2570, y: 3443 } };
    const LOLLKS_CRATE = { x: 2571, y: 9850 };
    const CAVE = { mouth: { x: 2622, y: 3392 }, mud: { x: 2621, y: 9796 } };
    /** Where the way to Nulodion begins, on the hill over the Dwarven Mine. */
    const BY_DWARVES_CAMP = new Position(3020, 3445, 0);
    const NULODIONS_DOOR = { x: 3015, y: 3453 };
    const HAMMERS = 4190;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const said = (lines: string[]): string => lines.join(' / ');
    const varp = async (id: number): Promise<number> => (await player.varp(id)).value >>> 0;
    /** The quest's stage, varp 0, and how many of the six railings are whole, out of varp 1. */
    const at = async () => [stageOf(walker.me), await varp(0), (((await varp(1)) >>> 5) & 63).toString(2).replace(/0/g, '').length];
    const heard = (line: string): number => ticksOf(journal, 'line', line).length;
    const page = async (): Promise<string> => {
        const { text, clipped } = await readJournal(player, time, 'Dwarf Cannon');
        expect(clipped).toEqual([]);
        await walker.closeScreen();
        return text;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 122, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const worn = (key: string) => ({ itemId: gameId(key), amount: 1 });
        scene.placePlayer({
            at: SOUTH_OF_GATE,
            skills: { attack: 90, strength: 90, defence: 90, hitpoints: 90, crafting: 60 },
            settings: { runEnabled: true, autoRetaliateEnabled: true },
            equipment: { main_hand: worn('rs:rune_scimitar'), torso: worn('rs:rune_platebody'), legs: worn('rs:rune_platelegs') },
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'joins the Black Guard, and is given six railings and a hammer',
        async () => {
            expect(await page()).toContain('Captain of the Black Watch');
            await walker.go(...BY_LAWGOF, 2);
            const asked = said(await walker.talk(LAWGOF, ["Sure, I'd be honoured to join."]));
            expect(asked).toContain('Guthix be praised, the cavalry has arrived!');
            expect(asked).toContain('The Dwarf Captain gives you six railings.');
            expect(asked).toContain("You'll need this hammer too.");
            expect(asked).toContain('Yes Sir, Captain!');
            expect([walker.count(RAILING), walker.count('rs:hammer'), ...(await at())]).toEqual([6, 1, Stage.fixesRailings, 1, 0]);
            expect(await page()).toContain('fix the broken railings');
        },
        PLAY,
    );

    it(
        'mends the six railings, each as often as it takes',
        async () => {
            for (const [nth, [x, y]] of RAILINGS.entries()) {
                await walker.go(x, y, 2);
                journal.splice(0);
                let last: string[] = [];
                for (let tries = 0; tries < 40 && heard('This railing is now fixed.') === 0; tries++) {
                    last = await walker.use('Railing', 'Inspect', { near: { x, y }, quiet: 7 });
                    expect(last[0]).toBe('This railing is broken and needs to be replaced.');
                }
                const [mended] = ticksOf(journal, 'line', 'This railing is now fixed.');
                // The hammer's five ticks
                expect(mended - ticksOf(journal, 'gesture', HAMMERS).at(-1)!).toBe(5);
                expect([walker.count(RAILING), (await at())[2]]).toEqual([5 - nth, nth + 1]);
                expect(said(last).includes("I've fixed all these railings now.")).toBe(nth === RAILINGS.length - 1);
                if (nth === 0) {
                    expect(said(await walker.use('Railing', 'Inspect', { near: { x, y } }))).toContain(
                        "I think I've already fixed this one.",
                    );
                }
            }
            expect(await page()).toContain('I should report back to Captain Lawgof.');
            await walker.go(...BY_LAWGOF, 2);
            expect(said(await walker.talk(LAWGOF))).toContain('the dwarf-in-charge is called Gilob');
            expect(await at()).toEqual([Stage.checksTower, 2, 6]);
        },
        PLAY,
    );

    it(
        'climbs the watch tower, and brings back what is left of Gilob',
        async () => {
            await walker.go(TOWER.first.x, TOWER.first.y, 2);
            await walker.climb('Climb-up', TOWER.first);
            await walker.climb('Climb-up', TOWER.second);
            expect(walker.at.level).toBe(2);
            expect(await at()).toEqual([Stage.hasBeenUp, 3, 6]);
            expect(said(await walker.use('Dwarf remains', 'Take'))).toContain('I had better take these remains.');
            expect(walker.count(REMAINS)).toBe(1);
            expect(said(await walker.use('Dwarf remains', 'Take'))).toContain('Carrying one set of Dwarf remains is enough...');
            expect(walker.count(REMAINS)).toBe(1);
            expect(await page()).toContain('Gilob.');
            await walker.climb('Climb-down', TOWER.second);
            await walker.climb('Climb-down', TOWER.first);
            await walker.go(...BY_LAWGOF, 2);
            const mourned = said(await walker.talk(LAWGOF));
            expect(mourned).toContain("You give the Dwarf Captain his subordinate's remains...");
            expect(mourned).toContain('His son, Lollk, was with him.');
            expect([walker.count(REMAINS), ...(await at())]).toEqual([0, Stage.seeksBase, 4, 6]);
            expect(await page()).toContain('Goblin base,');
            expect(said(await walker.talk(LAWGOF))).toContain("Not yet I'm afraid, but I'll keep looking...");
        },
        PLAY,
    );

    it(
        "finds the goblins' cave, and Lollk in a crate at the end of it",
        async () => {
            await walker.go(CAVE.mouth.x + 1, CAVE.mouth.y - 1, 3);
            await walker.use('Cave Entrance', 'Enter', { near: CAVE.mouth, quiet: 6 });
            expect(walker.at.y).toBeGreaterThan(9000);
            expect(await at()).toEqual([Stage.seeksLollk, 5, 6]);
            expect(await page()).toContain('Dwarf child, Lollk.');
            await walker.go(LOLLKS_CRATE.x, LOLLKS_CRATE.y, 2);
            journal.splice(0);
            await walker.use('Boxes', 'Search', { near: { x: 2567, y: 9851 }, quiet: 6 });
            const lines = journal.filter(({ what }) => what === 'line').map(({ detail }) => detail);
            expect(lines).toEqual(['You search the crate...', 'You search the crate but find nothing.']);

            journal.splice(0);
            const freed = said(await walker.use('Crate', 'Search', { near: LOLLKS_CRATE, quiet: 10 }));
            expect(freed).toContain("Thank the heavens, you saved me! I thought I'd be goblin lunch for sure!");
            expect(freed).toContain("I think so, I'd better run off home.");
            const [searched, tied, untied] = [
                'You search the crate...',
                'Inside you see a dwarf child, tied up!',
                'You untie the child.',
            ].map(line => ticksOf(journal, 'line', line)[0]);
            expect([tied - searched, untied - tied]).toEqual([1, 1]);
            expect(heard('The dwarf child runs off into the caverns.')).toBe(1);
            await walker.step(8);
            expect(scene.world.findNpcsByKey('rs:lollk').filter(({ exists }) => exists)).toEqual([]);
            expect(await at()).toEqual([Stage.freedLollk, 6, 6]);
            journal.splice(0);
            await walker.use('Crate', 'Search', { near: LOLLKS_CRATE });
            expect(heard('You search the crate but find nothing.')).toBe(1);

            await walker.go(CAVE.mud.x - 1, CAVE.mud.y + 1, 2);
            await walker.use('Mud pile', 'Climb-over', { near: CAVE.mud, quiet: 5 });
            expect(walker.at.y).toBeLessThan(4000);
        },
        PLAY,
    );

    it(
        'mends the cannon with the three tools, each on its own part',
        async () => {
            await walker.go(...BY_LAWGOF, 2);
            expect(said(await walker.talk(LAWGOF, ["Okay, I'll see what I can do."]))).toContain('Thank you, take this toolkit');
            expect([walker.count(TOOLKIT), ...(await at())]).toEqual([1, Stage.hasToolkit, 7, 6]);
            await walker.go(2563, 3459, 2);
            expect(said(await walker.use('Broken multicannon', 'Inspect'))).toContain(
                "I guess I'd better fix it with the toolkit I was given.",
            );
            await walker.useOn(TOOLKIT, 'Broken multicannon', 'object');
            expect(await walker.screen()).toContain('Choose a tool to use on each of the moving parts.');
            await player.screenshot('.harness/dwarf-cannon-window.png');
            const [wrench, pliers, hook] = WINDOW.tools;
            const { safety, spring, gear } = WINDOW.parts;
            // The client has them a tick after the press
            const works = async () => {
                await walker.step();
                return (await varp(1)) & 31;
            };
            journal.splice(0);
            await walker.press(WINDOW.widgetId, gear);
            expect(heard('You need to select a tool first.')).toBe(1);
            await walker.press(WINDOW.widgetId, wrench);
            expect(await works()).toBe(0b00001);
            await walker.press(WINDOW.widgetId, safety);
            expect(heard('This is the wrong tool to fix this part.')).toBe(1);
            await walker.press(WINDOW.widgetId, pliers);
            await walker.press(WINDOW.widgetId, safety);
            expect(await works()).toBe(0b01010);
            await walker.step(3);
            await player.screenshot('.harness/dwarf-cannon-switch.png');
            await walker.press(WINDOW.widgetId, hook);
            await walker.press(WINDOW.widgetId, spring);
            expect(await works()).toBe(0b11100);
            await walker.step(3);
            await player.screenshot('.harness/dwarf-cannon-spring.png');
            await walker.press(WINDOW.widgetId, wrench);
            await walker.press(WINDOW.widgetId, gear);
            expect(heard("Well done! You've fixed the cannon! Better go and tell Captain Lawgof.")).toBe(1);
            await player.screenshot('.harness/dwarf-cannon-gear.png');
            expect(await walker.screen()).toContain('Choose a tool to use on each of the moving parts.');
            await walker.step(6);
            expect(await walker.screen()).toEqual([]);
            expect(await at()).toEqual([Stage.mendedCannon, 8, 6]);

            expect(said(await walker.use('Dwarf multicannon', 'Fire'))).toContain("This should work nicely now that I've fixed it.");
            expect(said(await walker.use('Dwarf multicannon', 'Pick-up'))).toContain('Did I give you orders to move that cannon?');
            await walker.go(...BY_LAWGOF, 2);
            const sent = said(await walker.talk(LAWGOF, ['Okay then, just for you!']));
            expect(sent).toContain("You'll need to speak to Nulodion, the Dwarf Cannon engineer.");
            expect([walker.count(TOOLKIT), ...(await at())]).toEqual([0, Stage.seeksNulodion, 9, 6]);
            expect(await page()).toContain('ammunition the multicannon');
        },
        PLAY,
    );

    it(
        'has the mould and the notes of Nulodion, and brings them to the Captain',
        async () => {
            walker.me.teleport(BY_DWARVES_CAMP.copy());
            await walker.step(4);
            expect(said(await walker.talk('Guard'))).toContain("Alright, I'll leave you alone now.");
            await walker.go(NULODIONS_DOOR.x + 1, NULODIONS_DOOR.y, 1);
            await walker.use('Door', 'Open', { near: NULODIONS_DOOR });
            expect(walker.at.x).toBeLessThan(NULODIONS_DOOR.x);
            expect(said(await walker.talk('Nulodion'))).toContain('Of course, we forgot to send the ammo mould!');
            expect([walker.count(MOULD), walker.count(NOTES), ...(await at())]).toEqual([1, 1, Stage.hasNotes, 10, 6]);
            expect(said(await walker.talk('Nulodion'))).toContain('So has the Captain figured out how to work the cannon yet?');
            await walker.use('Door', 'Open', { near: NULODIONS_DOOR });
            expect(walker.at.x).toBeGreaterThanOrEqual(NULODIONS_DOOR.x);

            walker.me.teleport(new Position(SOUTH_OF_GATE.x, SOUTH_OF_GATE.y, 0));
            await walker.step(4);
            await walker.go(...BY_LAWGOF, 2);
            const before = walker.me.skills.crafting.exp;
            journal.splice(0);
            expect(said(await walker.talk(LAWGOF))).toContain('Hmmm... sounds interesting, I might take you up on that.');
            await player.screenshot('.harness/dwarf-cannon-scroll.png');
            expect(await walker.screen()).toEqual(
                expect.arrayContaining([
                    'You have completed the Dwarf Cannon Quest!',
                    '1 Quest Point',
                    '750 Crafting XP',
                    'Permission to purchase and',
                    'use the Dwarf Multicannon',
                ]),
            );
            await walker.closeScreen();
            expect([walker.me.skills.crafting.exp - before, walker.count(MOULD), walker.count(NOTES), await varp(0)]).toEqual([
                750, 0, 0, 11,
            ]);
            expect(walker.me.getQuest(QUEST_ID).complete).toBe(true);
            expect(await page()).toContain('QUEST COMPLETE!');
            expect(said(await walker.talk(LAWGOF))).toContain("those goblins can't get close with this cannon blasting at them!");
            expect(ticksOf(journal, 'sound', soundId('rs:sound/locked'))).toEqual([]);
        },
        PLAY,
    );

    it(
        'may buy a cannon of Nulodion from now on',
        async () => {
            walker.me.teleport(BY_DWARVES_CAMP.copy());
            await walker.step(4);
            expect(said(await walker.talk('Guard'))).toContain('Yes, I heard. Now please let me get on with my guard duties.');
            await walker.go(NULODIONS_DOOR.x + 1, NULODIONS_DOOR.y, 1);
            await walker.use('Door', 'Open', { near: NULODIONS_DOOR });
            const sale = said(
                await walker.talk('Nulodion', ['I was hoping you might sell me a cannon?', "Sorry, that's too much for me."]),
            );
            expect(sale).toContain('For the full setup, 750,000 coins.');
        },
        PLAY,
    );
});
