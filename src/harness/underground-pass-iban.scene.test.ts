import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { ELEMENTS, Item, OFFERINGS, ORBS, QUEST_ID, Stage, isDone, isOnDoll, stageOf } from '@plugins/quests/underground-pass/stages';
import { IBAN } from '@plugins/quests/underground-pass/temple';
import { WHISPERS } from '@plugins/quests/underground-pass/voices';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { questAt } from './util/quest-at';
import { told } from './util/told';
import { Walker } from './util/walker/walker';

/** Underground Pass from the great doors to the King's thanks, by clicks; over the wide ledges of the cavern the player is taken by hand. */
describe('Underground Pass, the great cavern', () => {
    const PLAY = 900_000;
    let scene: Scene;
    let time: Lockstep;
    let walker: Walker;
    let lines: string[];

    const put = async (x: number, y: number, level = 0): Promise<void> => {
        walker.me.interfaceState.closeAllSlots();
        walker.me.teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const give = (...keys: string[]): void => keys.forEach(key => walker.me.giveItem({ itemId: gameId(key), amount: 1 }));
    const heard = (boxes: string[]): string => boxes.join(' / ');
    const stage = (): number => stageOf(walker.me);
    const since = async (act: () => Promise<unknown>): Promise<string[]> => {
        const before = lines.length;
        await act();
        // Whatever Iban whispers meanwhile is by the dice
        return lines.slice(before).filter(line => !WHISPERS.includes(line));
    };
    const at = (x: number, y: number, quiet = 6): { near: { x: number; y: number }; quiet: number } => ({ near: { x, y }, quiet });
    const stands = (): [number, number, number] => [walker.at.x, walker.at.y, walker.at.level];
    const wears = async (key: string, option = 'Wear'): Promise<void> => {
        await walker.item(key, option);
        await walker.step(2);
        expect(walker.me.isItemEquipped(key)).toBe(true);
    };
    const AMULETS = ['rs:amulet_of_othanian', 'rs:amulet_of_doomion', 'rs:amulet_of_holthion'];
    const hale = (): void => walker.me.skills.setLevel('hitpoints', 900);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 163, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 2173, y: 4725, level: 1 },
            skills: { hitpoints: 99, defence: 99, attack: 99, strength: 99, magic: 50 },
        });
        const begun = await scene.begin();
        ({ time } = begun);
        walker = new Walker(scene, begun.player, time);
        questAt(walker.me, 'rs:biohazard', 'complete');
        questAt(walker.me, QUEST_ID, Stage.inCavern, { grid: [1, 1, 1], burnt: [...ORBS], offered: [...OFFERINGS] });
        lines = told(walker.me);
        walker.me.skills.setLevel('agility', 900);
        hale();
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'leaps a gap in the walkway, there and back',
        async () => {
            await walker.go(2162, 4724, 1);
            await walker.go(2161, 4724);
            const crossed = await since(() => walker.use(3254, 'Cross', at(2158, 4724)));
            expect(crossed).toEqual(['You attempt to walk over the remaining bridge...', '... you manage to cross safely.']);
            expect(stands()).toEqual([2157, 4724, 1]);
            await walker.use(3254, 'Cross', at(2158, 4724));
            expect(stands()).toEqual([2161, 4724, 1]);
        },
        PLAY,
    );

    it(
        'finds Koftik out of his mind at the foot of the stairs, and the dwarves in theirs',
        async () => {
            await put(2150, 4547, 1);
            const mad = heard(await walker.use(3222, 'Descend', at(2150, 4545)));
            expect(stands()).toEqual([2336, 9794, 0]);
            expect(mad).toContain('Koftik seems to be in a weak state of mind.');
            expect(heard(await walker.talk('Koftik'))).toContain('Nice job killing those Paladins.');

            await walker.go(2316, 9806, 2);
            const food = await since(async () => {
                expect(heard(await walker.talk('Niloof'))).toContain('Seek out the Witch');
            });
            expect([food, stage(), walker.count('rs:meat_pie:0')]).toEqual([['Niloof gives you some food...'], Stage.metNiloof, 2]);
            expect(heard(await walker.talk('Klank', ['What happened to them?']))).toContain('Eventually they all fall to his control...');
            expect(walker.count(Item.tinderbox)).toBe(1);
            // Into his hut, and the door shut behind: open, its leaf closes off the corner to the west of it, and him in it if he stands there
            await walker.go(2325, 9799);
            await walker.use('Door', 'Close', at(2325, 9800, 2));
            const drunk = await since(async () => {
                expect(heard(await walker.talk('Kamen', ['Okay then.']))).toContain("it's strong stuff.");
            });
            expect(drunk).toContain('It tastes horrific and burns your throat.');
            hale();
        },
        PLAY,
    );

    it(
        'brings the witch her cat, and has the doll and the book out of her chest',
        async () => {
            await put(2160, 4566, 1);
            expect(await since(() => walker.use(3362, 'Search'))).toContain(
                'Inside you see a witch, she appears to be looking for something.',
            );
            const burnt = await since(async () => {
                expect(heard(await walker.use(3270, 'Open'))).toContain('Get away... Far away from here!');
            });
            expect(burnt).toContain('The witch raises her hands above her...');
            expect(await since(() => walker.use(3270, 'Knock'))).toContain('There is no reply.');
            hale();
            await put(2131, 4600, 1);
            await walker.useNpc("Witch's cat", 'Pick-up');
            expect(walker.count(Item.cat)).toBe(1);
            await put(2160, 4566, 1);
            expect(await since(() => walker.useOn(Item.cat, 'Door', 'object', { ...at(2158, 4566), quiet: 9 }))).toEqual([
                '... You place the cat by the door.',
                'You knock on the door and hide around the corner...',
                'The Witch takes the cat inside.',
            ]);
            expect(stands()).toEqual([2157, 4568, 1]);
            expect(await since(() => walker.use(3270, 'Open'))).toContain('The Witch is busy talking to the cat.');
            expect(walker.at.x).toBeLessThan(2158);
            expect(heard(await walker.use(3272, 'Open'))).toContain('Inside you find a book, a wooden doll and two potions.');
            expect([stage(), walker.count(Item.doll), walker.count(Item.history)]).toEqual([Stage.hasDoll, 1, 1]);
            await walker.item(Item.history, 'Read');
            await time.advance(5);
            await walker.hearOut(['The Four Elements.', 'Blood.']);
            await time.advance(2);
            expect((await walker.screen()).join(' ')).toContain('home to the giant spider');
            await walker.closeScreen();
        },
        PLAY,
    );

    it(
        'kills the three demons for their amulets, and pours what they keep over the doll',
        async () => {
            walker.me.inventory.clear();
            give(Item.doll, 'rs:rune_scimitar');
            await wears('rs:rune_scimitar', 'Wield');
            await put(2136, 4576, 1);
            expect(await since(() => walker.use(3274, 'Open'))).toContain("But it's magically sealed.");
            for (const [who, x, y, amulet] of [
                ['Othainian', 2122, 4560, AMULETS[0]],
                ['Doomion', 2134, 4563, AMULETS[1]],
                ['Holthion', 2132, 4552, AMULETS[2]],
            ] as const) {
                await put(x, y, 1);
                await walker.fight(who);
                await walker.take(amulet);
                hale();
            }
            await put(2136, 4576, 1);
            expect(await since(() => walker.use(3274, 'Open'))).toContain('Inside you find a strange dark liquid.');
            expect(AMULETS.map(amulet => walker.count(amulet))).toEqual([0, 0, 0]);
            expect(await since(() => walker.combine(Item.shadow, Item.doll, { quiet: 6 }))).toEqual([
                'You pour the strange liquid over the doll...',
                '...It seeps into the cloth.',
            ]);
            expect(isOnDoll(walker.me, 'shadow')).toBe(true);
        },
        PLAY,
    );

    it(
        "burns Iban's tomb with the dwarves' brew, and has Klank's gauntlets",
        async () => {
            await put(2324, 9803);
            expect(heard(await walker.talk('Klank'))).toContain('give Iban a slap for me!');
            await wears(Item.gauntlets);
            await walker.go(2310, 9801);
            await walker.take(Item.bucket);
            await put(2326, 9800);
            expect(await since(() => walker.useOn(Item.bucket, 'Barrel', 'object'))).toEqual(['You fill the bucket with dwarf brew.']);
            await put(2355, 9801);
            expect(await since(() => walker.use('Tomb', 'Search', { quiet: 6 }))).toContain('Leave me be!');
            expect(await since(() => walker.useOn(Item.tinderbox, 'Tomb', 'object'))).toContain('But it will not light.');
            expect(await since(() => walker.useOn(Item.brew, 'Tomb', 'object'))).toEqual(['You pour the strong alcohol over the tomb.']);
            expect(await since(() => walker.useOn(Item.tinderbox, 'Tomb', 'object', { quiet: 6 }))).toEqual([
                'You try to set light to the tomb.',
                'It bursts into flames.',
                'You search through the remains.',
                "You find the ashes of Iban's corpse.",
            ]);
            expect(await since(() => walker.combine(Item.ashes, Item.doll, { quiet: 10 }))).toEqual(['You rub the ashes into the doll.']);
            hale();
        },
        PLAY,
    );

    it(
        'smears the doll with the blood of Kalrag, and with a dove that lies under one of the Soulless',
        async () => {
            await put(2355, 9908);
            const slain = await since(async () => {
                await walker.fight('Kalrag');
                // Gone before the rest of it is told
                expect(lines.at(-1)).toBe('Kalrag slumps to the floor...');
                await time.advance(8);
            });
            expect(slain).toEqual([
                'Kalrag slumps to the floor...',
                'Poison flows from the corpse over the soil.',
                'You smear the doll of Iban in the poisoned blood...',
                'It smells horrific.',
            ]);
            hale();
            await put(2136, 4701, 1);
            expect(await since(() => walker.use(3351, 'Search', { quiet: 10 }))).toEqual([
                'The man seems to be entranced.',
                'You search through the bottom of the cage...',
                "...and find Iban's dove.",
                'The Soulless being bites into your arm.',
                "Klank's gauntlets protect you.",
            ]);
            await walker.combine(Item.dove, Item.doll, { quiet: 6 });
            expect(ELEMENTS.filter(element => !isOnDoll(walker.me, element))).toEqual([]);
            expect(await since(() => walker.item(Item.doll, 'Search').then(() => time.advance(8)))).toEqual([
                'You carefully search the doll...',
                'Blood has been smeared onto the doll.',
                'Crushed bones have been spread onto the doll.',
                'Burnt ash has been smeared onto the doll.',
                'A dark liquid has been poured over the doll.',
                'The doll is made from old wood and cloth.',
            ]);
        },
        PLAY,
    );

    it(
        'comes before Iban in the robes of his disciples, and throws the doll into the pit',
        async () => {
            await put(2149, 4649, 1);
            await walker.fight('Iban disciple');
            await walker.take(Item.robeTop);
            await walker.take(Item.robeSkirt);
            expect(await since(() => walker.use('Door', 'Open', at(2143, 4648)))).toEqual([
                'The door refuses to open...',
                'Only followers of Zamorak may enter.',
            ]);
            for (const slot of [...walker.me.equipment.items.keys()]) {
                walker.me.equipment.remove(slot);
            }
            await wears(Item.robeTop);
            await wears(Item.robeSkirt);
            hale();
            const sensed = await since(() => walker.use('Door', 'Open', at(2143, 4648)));
            expect(sensed).toEqual(
                expect.arrayContaining([
                    'Iban seems to sense danger.',
                    "Iban: Who dares bring the witch's magic into my temple?",
                    'Iban: Join the damned, mortal!',
                ]),
            );
            expect(stage()).toBe(Stage.facedIban);
            const cries: string[] = [];
            const iban = scene.world.npcList.find(npc => npc?.key === IBAN)!;
            const says = iban.say.bind(iban);
            jest.spyOn(iban, 'say').mockImplementation(line => {
                cries.push(...(walker.count(Item.doll) ? [] : [line]));
                says(line);
            });
            const end = await since(async () => {
                for (let tries = 0; tries < 30 && walker.count(Item.doll) > 0; tries++) {
                    hale();
                    await walker.useOn(Item.doll, 3359, 'object', { quiet: 3 }).catch(() => time.advance(2));
                }
                await time.advance(25);
            });
            expect(end).toEqual(
                expect.arrayContaining([
                    'You throw the doll of Iban into the pit...',
                    'Iban: Noooooooo!',
                    'The infamous Iban has finally gone to rest.',
                    'Amongst Ibans remains you find his staff and some runes.',
                    '...The temple walls begin to collapse in...',
                    "...And you're thrown from the temple platform.",
                ]),
            );
            expect([...stands(), stage()]).toEqual([2482, 9607, 0, Stage.ibanIsDead]);
            expect([Item.staff, 'rs:death_rune', 'rs:fire_rune'].map(key => walker.count(key))).toEqual([1, 15, 30]);
            expect(await since(() => walker.item(Item.staff, 'Check').then(() => time.advance(2)))).toEqual([
                'You have 120 charges left on the staff.',
            ]);
            // Once the doll is thrown he threatens nobody
            expect(cries).toEqual([
                "What's happening? It's dark here...so dark!",
                "I'm falling into the dark, what have you done?",
                'Noooooooo!',
            ]);
            expect(await since(() => wears(Item.staff, 'Wield'))).toEqual(['You equip the staff of Iban.']);
        },
        PLAY,
    );

    it(
        'is led out by Koftik, himself again, and thanked by the King',
        async () => {
            await walker.go(2439, 9607, 3);
            const out = await since(async () => {
                expect(heard(await walker.use(3224, 'Enter'))).toContain("I can't remember a thing!");
            });
            expect(out).toEqual(['Koftik leads you back up through the winding caverns...', '...and back to the cave entrance.']);
            expect(stands()).toEqual([2481, 9717, 0]);
            await put(2578, 3293, 1);
            const attack = walker.me.skills.attack.exp;
            expect(heard(await walker.talk('King Lathas'))).toContain('Incredible, you are a truely awesome warrior.');
            await time.advance(2);
            expect([isDone(walker.me), walker.me.skills.attack.exp - attack]).toEqual([true, 3000]);
            await walker.window();
            expect(heard(await walker.talk('King Lathas'))).toContain('The magi are still resurrecting the Well of Voyage');
        },
        PLAY,
    );
});
