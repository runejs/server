import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Entry, keepJournal, ticksOf } from './util/journal';
import { Walker } from './util/walker/walker';

/**
 * Family Crest by clicks, on foot within each place, from Dimintheis in Varrock to his gauntlets, and to what his sons make of them. The levers
 * go in the order of tip.it's guide of 7 August 2006. What must be so is plans/server/review/family-crest-should-be-so.md, made from the
 * sources before the quest was built.
 */
describe('Family Crest', () => {
    const VARP = 148;
    const PLAY = 1_200_000;
    const LEVER_SOUND = 2400;
    /** By its number: an empty one is "Rocks" to be mined as well. */
    const GOLD_ROCK = 2099;
    const PULLS = 834;
    const JEWELLERY = 446;
    const SPELLBOOK = 192;
    const MAGIC_TAB = 6;
    const BLASTS = { wind: 20, water: 23, earth: 25, fire: 29 } as const;
    /** The link that makes one, of the ruby's place in each row. */
    const MAKE_ONE = { ring: 72 + 3 * 6 + 3, necklace: 119 + 3 * 6 + 3 } as const;

    /** Where each part of the way begins; from there on it is walked. */
    const Town = {
        varrock: { x: 3253, y: 3421, level: 0 },
        catherby: { x: 2809, y: 3438, level: 0 },
        alKharid: { x: 3276, y: 3170, level: 0 },
        overDwarvenMine: { x: 3020, y: 3445, level: 0 },
        eastOfArdougne: { x: 2690, y: 3290, level: 0 },
        jollyBoar: { x: 3275, y: 3485, level: 0 },
        edgeville: { x: 3094, y: 3475, level: 0 },
    } as const;
    const LEVER = { north: { x: 2722, y: 9710 }, south: { x: 2724, y: 9669 }, northRoom: { x: 2722, y: 9718 } } as const;
    const DOOR = {
        north: { x: 2723, y: 9711 },
        southEast: { x: 2722, y: 9671 },
        southWest: { x: 2719, y: 9671 },
        gold: { x: 2727, y: 9690 },
    } as const;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let journal: Entry[];

    const stage = async () => (await player.varp(VARP)).value;
    const heard = (line: string): number => ticksOf(journal, 'line', line).length;
    const goesTo = async (place: keyof typeof Town) => {
        const { x, y, level } = Town[place];
        walker.me.teleport(new Position(x, y, level));
        await walker.step(4);
    };
    const lever = async (which: keyof typeof LEVER, up: boolean) => {
        journal.splice(0);
        await walker.use('Lever', 'Pull', { near: LEVER[which] });
        const [pulled] = ticksOf(journal, 'line', `The lever is now ${up ? 'up' : 'down'}.`);
        expect(pulled).toBeDefined();
        expect(ticksOf(journal, 'gesture', PULLS)).toEqual([pulled]);
        expect(ticksOf(journal, 'sound', LEVER_SOUND)).toEqual([pulled]);
    };
    const isLocked = async (which: keyof typeof DOOR) => {
        journal.splice(0);
        await walker.use('Door', 'Open', { near: DOOR[which] });
        expect(heard('This door is locked.')).toBe(1);
    };
    const chronozon = () => scene.world.npcList.find(npc => npc?.exists && npc.key === 'rs:chronozon');
    const whole = () => walker.me.skills.setHitpoints(99);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 148, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: Town.varrock,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99, magic: 99, mining: 40, crafting: 40, smithing: 40, prayer: 70 },
            settings: { runEnabled: true, autoRetaliateEnabled: false },
            equipment: { main_hand: gameId('rs:rune_scimitar') },
            inventory: ['rs:swordfish', 'rs:bass', 'rs:tuna', 'rs:salmon'].map(gameId),
        });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        journal = keepJournal(walker.me);
        // The hounds and ogres of the mine, and Chronozon, are not what is tried here: nobody dies of them
        scene.world.tickComplete.subscribe(whole);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(
        'begins with Dimintheis in the slums of Varrock',
        async () => {
            await walker.go(3279, 3403, 2);
            const said = await walker.talk('Dimintheis', [
                'Why would a nobleman live in a dump like this?',
                'So where is this crest?',
                'Ok, I will help you.',
            ]);
            expect(said).toContain(
                'Dimintheis I thank you greatly adventurer! Also... if you find Caleb... please... let him know his father still loves him....',
            );
            expect(await stage()).toBe(1);
        },
        PLAY,
    );

    it(
        'has Caleb give his piece for five fish, and tell of Avan after it',
        async () => {
            await goesTo('catherby');
            await walker.go(2819, 3451, 2);
            await walker.talk('Caleb', ['Are you Caleb Fitzharmon?', 'So can I have your bit?', 'Ok, I will get those.']);
            expect(await stage()).toBe(2);
            expect(await walker.talk('Caleb')).toContain("Harness I didn't manage to get them all yet...");
            walker.me.giveItem('rs:shrimps');
            const said = await walker.talk('Caleb', ['Uh... what happened to the rest of it?']);
            expect(said).toContain("You exchange the fish for Caleb's piece of the crest.");
            expect([walker.count('rs:crest_part:780'), walker.count('rs:crest_part')]).toEqual([1, 0]);
            expect(['rs:swordfish', 'rs:bass', 'rs:tuna', 'rs:salmon', 'rs:shrimps'].map(fish => walker.count(fish))).toEqual([
                0, 0, 0, 0, 0,
            ]);
            expect(await stage()).toBe(4);
        },
        PLAY,
    );

    it(
        'has the traders of Al Kharid asked after Avan, of whom one has seen him',
        async () => {
            const QUESTION = "I'm in search of a man named Avan Fitzharmon.";
            const HAS_NOT =
                "Can't say as I've seen him... I'm sure if he's been to Al Kharid recently someone around here will have though.";
            await goesTo('alKharid');
            await walker.go(3288, 3190, 2);
            expect(await walker.talk('Zeke', [QUESTION])).toContain(`Zeke ${HAS_NOT}`);
            await walker.go(3299, 3204, 2);
            expect(await walker.talk('Silk trader', [QUESTION])).toContain(`Silk trader ${HAS_NOT}`);
            expect(await stage()).toBe(4);
            await walker.go(3288, 3212, 2);
            await walker.talk('Gem trader', [QUESTION]);
            expect(await stage()).toBe(5);

            await walker.go(3295, 3284, 2);
            await walker.talk('Man', ["I'm looking for a man named Avan Fitzharmon."]);
            expect(await stage()).toBe(6);
        },
        PLAY,
    );

    it(
        'has Boot know where the best gold is',
        async () => {
            await goesTo('overDwarvenMine');
            await walker.climb('Climb-down', { x: 3019, y: 3450 });
            await walker.go(2985, 9812, 2);
            await walker.talk('Boot', ["Hello. I'm in search of very high quality gold."]);
            expect(await stage()).toBe(7);
        },
        PLAY,
    );

    it(
        'opens the mine by its levers, in the order of the guide of August 2006',
        async () => {
            ['rs:adamant_pickaxe', 'rs:ring_mould', 'rs:necklace_mould', 'rs:ruby', 'rs:ruby'].forEach(item => walker.me.giveItem(item));
            await goesTo('eastOfArdougne');
            await walker.use('Old ruin entrance', 'Climb-down');
            await walker.go(2728, 9690, 3);
            await isLocked('gold');
            await walker.go(2722, 9709, 1);
            await isLocked('north');
            await lever('north', true);
            await walker.go(2722, 9672, 2);
            await walker.use('Door', 'Open', { near: DOOR.southEast });
            await walker.go(2724, 9670, 1);
            await lever('south', true);
            // Up as well: this door is shut again, and the other lets out
            await isLocked('southEast');
            await walker.use('Door', 'Open', { near: DOOR.southWest });
            await walker.go(2722, 9709, 1);
            await lever('north', false);
            await walker.use('Door', 'Open', { near: DOOR.north });
            await walker.go(2722, 9717, 1);
            await lever('northRoom', true);
            await walker.use('Door', 'Open', { near: DOOR.north });
            await walker.go(2722, 9709, 1);
            await lever('north', true);
            await walker.go(2719, 9672, 1);
            await walker.use('Door', 'Open', { near: DOOR.southWest });
            await walker.go(2724, 9670, 1);
            await lever('south', false);
            await walker.use('Door', 'Open', { near: DOOR.southEast });
            await walker.go(2726, 9690, 1);
            await walker.use('Door', 'Open', { near: DOOR.gold });
            await walker.go(2737, 9688, 1);
            for (let mined = 0; mined < 2; mined++) {
                for (let tries = 0; tries < 10 && walker.count('rs:perfect_gold_ore') <= mined; tries++) {
                    whole();
                    await walker.use(GOLD_ROCK, 'Mine');
                    await walker.step(12);
                }
                expect(walker.count('rs:perfect_gold_ore')).toBe(mined + 1);
            }
            await walker.use('Door', 'Open', { near: DOOR.gold });
            expect(walker.at.x).toBeLessThanOrEqual(2728);
        },
        PLAY,
    );

    it(
        'makes the ring and the necklace of it, and has Avan give his piece for them',
        async () => {
            await goesTo('alKharid');
            await walker.go(3275, 3186, 1);
            for (let bars = 0; bars < 2; bars++) {
                await walker.useOn('rs:perfect_gold_ore', 'Furnace', 'object', { near: { x: 3272, y: 3185 } });
                await walker.step(6);
            }
            expect(walker.count('rs:perfect_gold_bar')).toBe(2);
            walker.me.giveItem('rs:gold_bar');
            for (const [piece, link] of [
                ['rs:perfect_ring', MAKE_ONE.ring],
                ['rs:perfect_necklace', MAKE_ONE.necklace],
            ] as const) {
                journal.splice(0);
                // Whatever bar is used, the perfect one goes first, and nothing is said of what it makes
                await walker.useOn('rs:gold_bar', 'Furnace', 'object', { near: { x: 3272, y: 3185 } });
                await walker.press(JEWELLERY, link);
                await walker.step(6);
                expect([piece, walker.count(piece)]).toEqual([piece, 1]);
                expect(journal.filter(({ what, detail }) => what === 'line' && String(detail).startsWith('You make'))).toEqual([]);
            }
            expect([walker.count('rs:gold_bar'), walker.count('rs:perfect_gold_bar'), walker.count('rs:ruby')]).toEqual([1, 0, 0]);

            await walker.go(3295, 3284, 2);
            const said = await walker.talk('Man');
            expect(said).toContain('You hand Avan the perfect gold ring and necklace.');
            expect([walker.count('rs:crest_part'), walker.count('rs:perfect_ring'), walker.count('rs:perfect_necklace')]).toEqual([
                1, 0, 0,
            ]);
            expect(await stage()).toBe(8);
        },
        PLAY,
    );

    it(
        'has Johnathon speak once he is rid of the poison',
        async () => {
            await goesTo('jollyBoar');
            await walker.climb('Climb-up', { x: 3285, y: 3493 });
            await walker.go(3279, 3502, 2);
            walker.me.giveItem('rs:antipoison_1');
            expect(await walker.useOn('rs:antipoison_1', 'Johnathon', 'npc')).toContain('Harness Why would I do that?');
            await walker.talk('Johnathon');
            expect(await stage()).toBe(9);
            const said = await walker.useOn('rs:antipoison_1', 'Johnathon', 'npc', {
                choices: ['Where can I find Chronozon?', 'I will be on my way now.'],
            });
            expect(said).toContain("Johnathon Ooooh... thank you... Wow! That's completely cured me!");
            expect(walker.count('rs:antipoison_1')).toBe(0);
            expect(await stage()).toBe(10);
        },
        PLAY,
    );

    it(
        'has Chronozon come to himself again until each of the four blasts has hurt him',
        async () => {
            await goesTo('edgeville');
            await walker.use('Trapdoor', 'Open', { near: { x: 3097, y: 3468 } });
            await walker.climb('Climb-down', { x: 3097, y: 3468 });
            // The spiders by his lair would take the fight for themselves: nobody fights two there
            for (const spider of scene.world.npcList.filter(npc => npc?.exists && npc.key === 'rs:poison_spider')) {
                spider.despawn();
            }
            whole();
            await walker.go(3087, 9935, 4);
            const demon = chronozon()!;
            const strikes = async (until: () => boolean) => {
                for (let turn = 0; turn < 120 && !until(); turn++) {
                    whole();
                    if (demon.exists && demon.skills.hitpoints.level > 1) {
                        setHitpoints(demon, 1);
                    }
                    if (!walker.me.interaction.active) {
                        const seen = await walker.seen('Chronozon', 'npc', { option: 'Attack' });
                        await clickInView(player, time, seen!.ref, 'Attack').catch(() => null);
                    }
                    await walker.step();
                }
                expect(until()).toBe(true);
            };
            await strikes(() => heard('Chronozon regenerates...') === 1);
            expect(demon.skills.hitpoints.level).toBe(maxHitpointsOf(demon));

            ['rs:air_rune', 'rs:water_rune', 'rs:earth_rune', 'rs:fire_rune', 'rs:death_rune'].forEach(rune =>
                walker.me.giveItem({ itemId: gameId(rune), amount: 1000 }),
            );
            for (const [blast, button] of Object.entries(BLASTS)) {
                const hasHurt = () => ((walker.me.getQuest('rs:family_crest').metadata.blasts ?? []) as string[]).includes(blast);
                for (let casts = 0; casts < 60 && !hasHurt(); casts++) {
                    setHitpoints(demon, maxHitpointsOf(demon));
                    const said = heard('Chronozon weakens...');
                    const seen = await walker.seen('Chronozon', 'npc');
                    await player.openTab(MAGIC_TAB);
                    await walker.step();
                    await player.click(`widget:${(SPELLBOOK << 16) | button}`);
                    await clickInView(player, time, seen!.ref, 'Cast');
                    // It flies, and he may shrug it off
                    await walker.step(7);
                    expect(heard('Chronozon weakens...') > said).toBe(hasHurt());
                }
                expect([blast, hasHurt()]).toEqual([blast, true]);
            }
            await strikes(() => !demon.exists || demon.skills.hitpoints.level === 0);
            expect(heard('Chronozon regenerates...')).toBe(1);
            await walker.step(8);
            await walker.take('rs:crest_part:781');
        },
        PLAY,
    );

    it(
        'has the crest whole, and Dimintheis give his gauntlets for it',
        async () => {
            await walker.combine('rs:crest_part', 'rs:crest_part:781');
            expect(heard('You have restored the Family Crest.')).toBe(1);
            expect(walker.count('rs:family_crest')).toBe(1);
            await goesTo('varrock');
            await walker.go(3279, 3403, 2);
            journal.splice(0);
            const said = await walker.talk('Dimintheis');
            expect(said[0]).toBe('Harness I have retrieved your crest.');
            expect(heard('You hand the crest over to Dimintheis.')).toBe(1);
            expect(await stage()).toBe(11);
            expect(await walker.screen()).toEqual(
                expect.arrayContaining(['1 Quest Point', 'Steel Gauntlets', 'A skill imbue for the gauntlets']),
            );
            await walker.closeScreen();
            expect([walker.count('rs:family_crest'), walker.count('rs:steel_gauntlets')]).toEqual([0, 1]);
        },
        PLAY,
    );

    it(
        'has each brother make the gauntlets his own, the first for nothing and the next for a fee, and their father keep them',
        async () => {
            await goesTo('catherby');
            await walker.go(2819, 3451, 2);
            await walker.talk('Caleb', ['Yes, please do that for me.']);
            expect([walker.count('rs:steel_gauntlets'), walker.count('rs:cooking_gauntlets')]).toEqual([0, 1]);

            await goesTo('alKharid');
            await walker.go(3295, 3284, 2);
            expect(await walker.talk('Man', ['Can you change my gauntlets for me?'])).toContain('Harness Oh, right.');
            walker.me.giveItem({ itemId: gameId('rs:coins'), amount: 25_000 });
            await walker.talk('Man', ['Can you change my gauntlets for me?', 'Great thanks!']);
            expect(['rs:cooking_gauntlets', 'rs:goldsmith_gauntlet', 'rs:coins'].map(item => walker.count(item))).toEqual([0, 1, 0]);

            walker.me.inventory.clear();
            await goesTo('varrock');
            await walker.go(3279, 3403, 2);
            await walker.talk('Dimintheis', ['Yes please.']);
            expect(walker.count('rs:goldsmith_gauntlet')).toBe(1);
        },
        PLAY,
    );
});
