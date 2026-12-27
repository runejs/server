import { gameId } from '@engine/config/item-keys';
import { Stage, isDone, stageOf } from '@plugins/quests/nature-spirit/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Nature Spirit from Drezel's question to his well done, on foot and by the client: the swamp, Filliman without and with the amulet, the way back
 * for the blessing, the bloom, the three stones, the grotto and his change, the sickle, three ghasts by the pouch, and the altar.
 */
describe('Nature Spirit', () => {
    const PLAY = 900_000;
    const DREZEL = /drezel/i;
    const FILLIMAN = /filliman|nature spirit/i;
    const Sound = { appears: 432, change: 1490, branch: 1489, mushroom: 1491, pears: 1492, cast: 1493, stones: 1495, fire: 2340 } as const;
    const CAMP = { x: 3440, y: 3333 };
    const STONE = { nature: { x: 3439, y: 3336 }, spirit: { x: 3441, y: 3336 } };
    const BY_A_LOG = [3428, 3331] as const;
    const BY_BRANCH_AND_BUSH = [3426, 3339] as const;
    const SOUTH_OF_THE_BRIDGE = [3440, 3327] as const;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const stage = (): number => stageOf(walker.me);
    const said = (lines: string[]): string => lines.join(' / ');
    const heard = (line: string): number[] => ticksOf(journal, 'line', line);
    const gives = (...keys: string[]): void => keys.forEach(key => walker.me.giveItem({ itemId: gameId(key), amount: 1 }));
    const varp = async (id: number): Promise<number> => (await player.varp(id)).value >>> 0;
    /** A blow shuts a talk: none of them comes near while one is held. The swamp's others stay. */
    const sendsGhastsFrom = ({ x, y }: { x: number; y: number }, within: number): void => {
        for (const ghast of scene.world.npcList.filter(npc => npc?.key === 'rs:ghast' && npc.position.level === 0)) {
            if (Math.max(Math.abs(ghast.position.x - x), Math.abs(ghast.position.y - y)) <= within) {
                ghast.kill(false);
            }
        }
    };
    /** Over the gap, however often it takes. */
    const jumps = async (isNorth: boolean): Promise<void> => {
        await walker.go(3440, isNorth ? 3328 : 3331, 1);
        for (let tries = 0; tries < 12 && walker.at.y > 3330 !== isNorth; tries++) {
            walker.me.skills.hitpoints.level = 99;
            await walker.use(/bridge/i, 'Jump', { quiet: 6 });
        }
        expect(walker.at.y > 3330).toBe(isNorth);
    };
    const toCamp = async (): Promise<void> => {
        await walker.go(...SOUTH_OF_THE_BRIDGE, 1);
        await jumps(true);
    };
    const entersGrotto = (choices: string[] = []): Promise<string[]> => walker.use('Grotto', 'Enter', { choices });
    /** Held out to Filliman, who is called again if his time was up meanwhile. */
    const showsHim = async (item: string, choices: string[] = []): Promise<string> => {
        if (!(await walker.seen(FILLIMAN, 'npc'))) {
            await walker.go(3440, 3337);
            await entersGrotto(['Ok, thanks.']);
        }
        return said(await walker.useOn(item, FILLIMAN, 'npc', { choices }));
    };
    const searchesWater = (choices: string[] = []): Promise<string[]> => walker.use('Grotto', 'Search', { choices });

    beforeAll(async () => {
        scene = await Scene.create({ seed: 307, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 3440, y: 9893 },
            skills: { attack: 80, strength: 80, defence: 80, hitpoints: 99, prayer: 60, agility: 80, crafting: 18 },
            quests: { 'rs:priest_in_peril': 'complete', 'rs:the_restless_ghost': 'complete' },
            settings: { runEnabled: true, autoRetaliateEnabled: true },
            equipment: { main_hand: { itemId: gameId('rs:wolfbane'), amount: 1 } },
            inventory: ['rs:ghostspeak_amulet'].map(gameId),
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        walker.me.getQuest('rs:priest_in_peril').metadata.warned = true;
        sendsGhastsFrom(CAMP, 25);
        journal = keepJournal(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is asked by Drezel, who wants it said twice, and gives food for Filliman',
        async () => {
            const asked = said(
                await walker.talk(DREZEL, [
                    'Is there anything else interesting to do around here?',
                    'Well, what is it, I may be able to help?',
                    'Who is this Filliman?',
                    "Yes, I'll go and look for him.",
                    "Yes, I'm sure.",
                ]),
            );
            expect(asked).toContain('Filliman Tarlock is his full name');
            expect(asked).toContain('The cleric hands you some food.');
            expect([stage(), await varp(307)]).toEqual([5, 5]);
            expect([walker.count('rs:meat_pie:0'), walker.count('rs:apple_pie:0')]).toEqual([3, 3]);
        },
        PLAY,
    );

    it(
        'goes through the barrier and the gate, down the swamp and over the broken bridge',
        async () => {
            await walker.use(/barrier/i, 'Pass-through');
            expect(walker.at).toEqual({ x: 3423, y: 3485, level: 0 });
            await walker.go(3444, 3459, 1);
            const guard = said(await walker.talk('Ulizius'));
            expect(guard).toContain("But I'm doing a quest for Drezel!");
            await walker.go(3444, 3455, 1);
            expect(heard('You walk into the gloomy atmosphere of Mort Myre.')).toHaveLength(1);
            expect(stage()).toBe(Stage.enteredSwamp);
            await toCamp();
        },
        PLAY,
    );

    it(
        'hears only moans from Filliman, and is told so, until the amulet is on',
        async () => {
            journal.splice(0);
            await walker.go(3440, 3337);
            const moans = said(await entersGrotto());
            expect(heard("You prepare to enter the Druid's grotto.")).toHaveLength(1);
            expect(ticksOf(journal, 'sound', Sound.appears)).toHaveLength(1);
            expect(moans).toContain('A shifting apparition appears in front of you.');
            expect(moans).toContain('I just cannot understand you!');
            expect([stage(), walker.at]).toEqual([Stage.onlyMoans, { x: 3440, y: 3337, level: 0 }]);
            await walker.item('rs:ghostspeak_amulet', 'Wear');
            await walker.step(2);
            const talked = said(await walker.talk(FILLIMAN, ['How long have you been a ghost?', 'Ok, thanks.']));
            expect(talked).toContain('Oh, I understand you!');
            expect(talked).toContain("What you say just doesn't reflect the truth.");
            expect(stage()).toBe(Stage.spokeWithFilliman);
        },
        PLAY,
    );

    it(
        'finds the mirror under the bowl and the journal in the knot, and is given the spell',
        async () => {
            await walker.take('rs:washing_bowl');
            expect(walker.count('rs:washing_bowl')).toBe(1);
            expect(heard('You find a small mirror under the washing bowl.')).toHaveLength(1);
            await walker.take('rs:mirror');
            expect(said(await walker.use('Grotto tree', 'Search'))).toContain("you make out the words 'Tarlock' and 'journal'");
            await walker.use('Grotto tree', 'Search');
            expect(heard('You find nothing interesting.')).toHaveLength(1);
            expect(await showsHim('rs:journal')).toContain('Oh, keep hold of that, I may need it later.');
            expect(await showsHim('rs:mirror')).toContain('Now, where did I put my journal?');
            expect([stage(), walker.count('rs:mirror')]).toEqual([Stage.shownMirror, 1]);
            const plans = await showsHim('rs:journal', ["So, what's your plan?", 'How can I help?']);
            expect(plans).toContain('The druid produces a small sheet of papyrus');
            expect([stage(), walker.count('rs:druidic_spell'), walker.count('rs:journal')]).toEqual([Stage.hasSpell, 1, 0]);
            await walker.item('rs:druidic_spell', 'Cast');
            await walker.step(2);
            expect(heard('You need to be blessed before you can cast this spell.')).toHaveLength(1);
        },
        PLAY,
    );

    it(
        'goes back on foot to be blessed',
        async () => {
            await jumps(false);
            await walker.go(3444, 3459, 1);
            expect(heard('You skip gladly out of murky Mort Myre.')).toHaveLength(1);
            await walker.go(3423, 3485, 1);
            await walker.use('Trapdoor', 'Open').catch(() => undefined);
            await walker.climb('Climb-down', { x: 3422, y: 3485 });
            journal.splice(0);
            const blessed = said(await walker.talk(DREZEL));
            expect(blessed).toContain("But you haven't sneezed!");
            expect(blessed).toContain("There you go my friend, you're now blessed.");
            expect(ticksOf(journal, 'gesture', 645)).toHaveLength(1);
            const [prays] = ticksOf(journal, 'gesture', 645);
            // Three of the script's shortest pauses: a tick each
            expect(ticksOf(journal, 'graphic', 259)).toEqual([prays + 2]);
            expect(stage()).toBe(Stage.blessed);
        },
        PLAY,
    );

    it(
        'makes a log blossom with the scroll, and picks a fungus',
        async () => {
            await walker.use(/barrier/i, 'Pass-through');
            await walker.go(...BY_A_LOG);
            journal.splice(0);
            await walker.item('rs:druidic_spell', 'Cast');
            await walker.step(4);
            const [cast] = heard('You cast the spell in the swamp.');
            expect(ticksOf(journal, 'gesture', 811)).toEqual([cast + 2]);
            expect(ticksOf(journal, 'sound', Sound.cast)).toEqual([cast + 2]);
            expect(ticksOf(journal, 'sound', Sound.mushroom)).toEqual([cast + 2]);
            expect([stage(), walker.count('rs:druidic_spell'), walker.count('rs:a_used_spell')]).toEqual([Stage.castSpell, 0, 1]);
            await walker.use(3509, 'Pick');
            expect(heard('You pick a mushroom from the log.')).toHaveLength(1);
            expect([stage(), walker.count('rs:mort_myre_fungi')]).toEqual([Stage.pickedFungus, 1]);
        },
        PLAY,
    );

    it(
        'lays fungus and spell upon the stones, and is the third thing itself',
        async () => {
            await toCamp();
            await walker.go(3440, 3337);
            expect(said(await entersGrotto(['Ok, thanks.']))).toContain("the mushroom represents 'something from nature'");
            expect([stage(), walker.count('rs:mort_myre_fungi')]).toEqual([Stage.shownFungus, 1]);
            const glad = await walker.useOn('rs:mort_myre_fungi', 3527, 'object', { near: STONE.nature });
            expect(said(glad)).toContain('Aha, yes, that seems right well done!');
            expect(heard('The stone seems to absorb the fungus.')).toHaveLength(1);
            await walker.useOn('rs:a_used_spell', 3529, 'object', { near: STONE.spirit });
            expect(heard('The stone seems to absorb the used spell scroll.')).toHaveLength(1);
            expect([walker.count('rs:mort_myre_fungi'), walker.count('rs:a_used_spell'), await varp(308)]).toEqual([0, 0, 3]);

            // Away from the stone of faith nothing comes of it, and nothing is lost
            await walker.go(3440, 3337);
            const wrong = said(await entersGrotto(["I think I've solved the puzzle!"]));
            expect(wrong).toContain("Hmm, something still doesn't seem right.");
            expect(stage()).toBe(Stage.shownFungus);
            await walker.go(3440, 3335);
            journal.splice(0);
            const right = said(await walker.talk(FILLIMAN, ["I think I've solved the puzzle!"]));
            expect(right).toContain('Aha, everything seems to be in place!');
            const [begins] = ticksOf(journal, 'sound', Sound.stones);
            expect(ticksOf(journal, 'sound', Sound.pears)).toEqual([begins + 2]);
            expect(stage()).toBe(Stage.stonesWorked);
        },
        PLAY,
    );

    it(
        'goes down into the grotto and sees a Filliman of its own changed',
        async () => {
            await walker.go(3440, 3337);
            await entersGrotto();
            expect([walker.at, stage()]).toEqual([{ x: 3442, y: 9734, level: 0 }, Stage.enteredGrotto]);
            journal.splice(0);
            const changed = said(await searchesWater(['Where would I get a silver sickle?', 'Ok, thanks.']));
            expect(changed).toContain('Hmmm, good, the transformation is complete.');
            expect(ticksOf(journal, 'sound', Sound.change)).toHaveLength(1);
            expect(stage()).toBe(Stage.transformed);
            expect(said(await searchesWater(['Ok, thanks.']))).toContain('No sorry, not yet!');
            const spirit = scene.world.npcList.find(npc => npc?.exists && npc.key === 'rs:nature_spirit');
            expect(spirit?.instance).toBe(walker.me.personalInstance);
            gives('rs:silver_sickle');
            const blessed = said(await searchesWater());
            expect(blessed).toContain('Your sickle has been blessed!');
            expect(blessed).toContain('The nature spirit gives you an empty pouch.');
            expect(['rs:silver_sickle', 'rs:silver_sickle_b', 'rs:druid_pouch'].map(key => walker.count(key))).toEqual([0, 1, 1]);
            expect(stage()).toBe(Stage.sickleBlessed);
        },
        PLAY,
    );

    it(
        'makes the swamp blossom with the sickle, and fills the pouch',
        async () => {
            await walker.use('Grotto', 'Exit');
            expect(walker.at).toEqual({ x: 3440, y: 3337, level: 0 });
            await jumps(false);
            await walker.item('rs:druid_pouch', 'Fill');
            expect(said(await walker.outcome([], 2))).toContain("You've not been told how to use this item yet.");
            await walker.go(...BY_BRANCH_AND_BUSH);
            const HARVEST = ['rs:mort_myre_pear', 'rs:mort_myre_stem', 'rs:mort_myre_fungi'];
            const all = (): number => HARVEST.reduce((sum, key) => sum + walker.count(key), 0);
            journal.splice(0);
            for (let casts = 0; casts < 20 && all() < 3; casts++) {
                walker.me.skills.prayer.level = 50;
                await walker.item('rs:silver_sickle_b', 'Cast Bloom');
                await walker.step(3);
                const [cast] = ticksOf(journal, 'gesture', 1100).slice(-1);
                expect(ticksOf(journal, 'graphic', 264).slice(-1)).toEqual([cast]);
                expect(ticksOf(journal, 'sound', Sound.cast).slice(-1)).toEqual([cast]);
                expect(walker.me.skills.prayer.level).toBeLessThan(50);
                expect(walker.me.skills.prayer.level).toBeGreaterThanOrEqual(43);
                await walker.use(3513, 'Pick').catch(() => undefined);
                await walker.use(3511, 'Take-cutting').catch(() => undefined);
                await walker.go(...BY_BRANCH_AND_BUSH);
            }
            expect(stage()).toBe(Stage.pickedWithSickle);
            const [pears, stems] = HARVEST.map(key => walker.count(key));
            expect(pears + stems).toBeGreaterThanOrEqual(3);
            // Each blossoms with a sound of its own, and nothing is picked that has not
            expect(ticksOf(journal, 'sound', Sound.branch).length).toBeGreaterThanOrEqual(stems);
            expect(ticksOf(journal, 'sound', Sound.pears).length).toBeGreaterThanOrEqual(pears);
            const best = [...Array(pears).fill(3), ...Array(stems).fill(2)]
                .slice(0, 3)
                .reduce((sum: number, worth: number) => sum + worth, 0);
            await walker.item('rs:druid_pouch', 'Fill');
            await walker.step(2);
            expect(heard(`You add ${best} natures harvests to your druid pouch.`)).toHaveLength(1);
            expect([walker.count('rs:druid_pouch:2958'), walker.count('rs:druid_pouch'), stage()]).toEqual([best, 0, Stage.filledPouch]);
        },
        PLAY,
    );

    it(
        'draws three ghasts out with the pouch and lets them go',
        async () => {
            const Told = ["That's one Ghast, 2 more to kill.", "That's two Ghasts, 1 more to kill.", "That's all three Ghasts!"];
            for (const [nth, told] of Told.entries()) {
                walker.me.skills.hitpoints.level = 99;
                const held = walker.count('rs:druid_pouch:2958');
                const isDrawn = (): boolean => walker.count('rs:druid_pouch:2958') < held;
                journal.splice(0);
                // To where one of them is, as often as it takes: they come by themselves
                for (let tries = 0; tries < 12 && !isDrawn(); tries++) {
                    const near = (npc: { position: { x: number; y: number } }) =>
                        Math.max(Math.abs(npc.position.x - walker.at.x), Math.abs(npc.position.y - walker.at.y));
                    const [ghast] = scene.world.findNpcsByKey('rs:ghast').sort((one, other) => near(one) - near(other));
                    await walker.go(ghast.position.x, ghast.position.y, 3).catch(() => undefined);
                    for (let n = 0; n < 30 && !isDrawn(); n++) {
                        await walker.step();
                    }
                }
                const [drawn] = heard('The druid pouch makes the Ghast visible.');
                expect(ticksOf(journal, 'sound', Sound.appears)).toEqual([drawn]);
                await walker.step(3);
                const before = walker.me.skills.prayer.exp;
                await walker.fight(/^ghast$/i);
                await walker.step(2);
                expect(walker.me.skills.prayer.exp - before).toBe(30);
                expect(heard(told)).toHaveLength(1);
                expect(stage()).toBe(Stage.killedOne + nth * 5);
            }
        },
        PLAY,
    );

    it(
        'ends it in the grotto, which is an altar from then on',
        async () => {
            sendsGhastsFrom(CAMP, 25);
            await toCamp();
            await walker.go(3440, 3337);
            await entersGrotto();
            const PAID = ['crafting', 'defence', 'hitpoints'] as const;
            const paid = (): number[] => PAID.map(skill => walker.me.skills[skill].exp);
            const before = paid();
            journal.splice(0);
            const ended = said(await searchesWater());
            expect(ended).toContain('And forever will it now be an Altar of Nature!');
            expect(isDone(walker.me)).toBe(true);
            expect(walker.at.level).toBe(1);
            expect(paid().map((exp, nth) => exp - before[nth])).toEqual([3000, 2000, 2000]);
            const scroll = said(await walker.screen());
            expect(scroll).toContain('You have completed the Nature Spirit Quest!');
            await walker.closeScreen();
            expect(said(await walker.outcome([], 4))).toContain('Welcome to my Altar to Nature!');
            walker.me.skills.prayer.level = 60;
            await walker.use(/altar/i, 'Pray-at');
            expect([walker.me.skills.prayer.level, heard('You boost your prayer points.').length]).toEqual([62, 1]);
            await walker.use('Grotto', 'Exit');
            expect(walker.at).toEqual({ x: 3440, y: 3337, level: 0 });
            expect(await varp(307)).toBe(110);
        },
        PLAY,
    );
});
