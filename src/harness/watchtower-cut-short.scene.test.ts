import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import * as rng from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { standDown, turnOn } from '@plugins/combat/core/turn-on';
import { showStage } from '@plugins/objects/staged-object';
import { foeOf, vanishes } from '@plugins/quests/own-foe';
import { LUCKY_CHEST, SPIDER_CHEST } from '@plugins/quests/watchtower/city-chests';
import {
    ALL_SHAMANS,
    Asked,
    Bit,
    QUEST_ID,
    Stage,
    type WatchState,
    countOf,
    isDone,
    stageOf,
    stateOf,
} from '@plugins/quests/watchtower/stages';
import {
    ARMOUR,
    Crystal,
    DAGGER,
    DEATH_RUNE,
    EYE_PATCH,
    MAGIC_POTION,
    NAILS,
    NIGHTSHADE,
    OGRE_POTION,
    Part,
    RELIC,
    ROBE,
    SKAVID_MAP,
    SPELL_SCROLL,
    TOOTH,
} from '@plugins/quests/watchtower/things';
import type { EntityView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { questAt } from './util/quest-at';
import { told } from './util/told';

/**
 * Watch Tower cut short: things lost at every stage, the riddle answered too early, the caves without map or light, the potion mixed wrongly or lost, two at one
 * shaman, a pack without room, and gone in the wizard's last words. plans/server/review/quest-watchtower.md, part 3.
 */
describe('Watch Tower, cut short', () => {
    const PLAY = 900_000;
    const CONTINUE = 'Click here to continue';
    const AT_TOP = new Position(2547, 3115, 2);
    const BY_LEVER = new Position(2543, 3114, 2);
    const BY_SHAMAN = new Position(2591, 9436, 0);
    const bits = (...set: (keyof typeof Bit)[]) => set.reduce((sum, name) => sum | (1 << Bit[name]), 0);
    const GREW = (asked: number) => asked << 3;
    const SHAMANS = (gone: number) => gone << 17;

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;
    let other: Player;

    const held = (key: string, who: Player = hero.player) => who.inventory.amount(gameId(key));
    const set = (progress: QuestKey, state: WatchState = {}, who: Player = hero.player) => questAt(who, QUEST_ID, progress, { ...state });
    const carries = (...keys: string[]) => {
        hero.player.inventory.clear();
        keys.forEach(key => hero.player.giveItem({ itemId: gameId(key), amount: 1 }));
    };
    const put = async (at: Position) => {
        hero.player.interfaceState.closeAllSlots();
        hero.heal();
        hero.player.teleport(at.copy());
        await time.advance(2);
    };
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
    };
    const isObject =
        (id: number) =>
        (entity: EntityView): boolean =>
            entity.type === 'object' && entity.id === id;
    const talk = () => new Conversation(hero.channel, time);
    const box = async () => (await talk().text()).join(' ');
    const nearest = (key: string) => scene.world.findNpcsByKey(key).filter(npc => npc.exists)[0];
    const by = async (key: string) => {
        const npc = nearest(key);
        await put(npc.position);
        return ({ ref }: EntityView) => ref === `npc:${npc.worldIndex}`;
    };
    const hears = async (key: string, choices: string[] = []) => {
        await hero.clicks('Talk-to', await by(key));
        return (await talk().through(choices)).join(' ');
    };
    const readsUntil = async (last: string) => {
        for (let step = 0; step < 60 && !(await box()).includes(last); step++) {
            await talk()
                .click(CONTINUE)
                .catch(() => time.advance(1));
        }
        expect(await box()).toContain(last);
    };
    const uses = async (key: string, wanted: (entity: EntityView) => boolean) => {
        await time.advance(1);
        const thing = (await hero.channel.look(1)).inventory.find(({ id }) => id === gameId(key))!;
        await hero.channel.click(thing.ref, 'Use');
        await time.advance(1);
        await hero.clicks('Use', wanted);
        await time.advance(1);
        // Whoever strolls off meanwhile is walked after
        for (let wait = 0; wait < 15 && hero.player.interaction.active; wait++) {
            await time.advance(1);
        }
        await time.advance(3);
    };
    const shows = async (key: string, to: string) => {
        await uses(key, await by(to));
        return (await talk().through([])).join(' ');
    };
    const mixes = async (one: string, onto: string) => {
        carries(one, onto);
        hero.heal();
        await time.advance(1);
        const { inventory } = await hero.channel.look(1);
        const ref = (key: string) => inventory.find(({ id }) => id === gameId(key))!.ref;
        await hero.channel.click(ref(one), 'Use');
        await time.advance(1);
        await hero.channel.click(ref(onto), 'Use');
        await time.advance(2);
    };
    const useObject = async (id: number, option: string, from: Position) => {
        await put(from);
        await hero.clicks(option, isObject(id));
        await time.advance(5);
    };
    const reads = async (key: string, option: string) => {
        await time.advance(1);
        const thing = (await hero.channel.look(1)).inventory.find(({ id }) => id === gameId(key))!;
        await hero.channel.click(thing.ref, option);
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 262, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: AT_TOP.x, y: AT_TOP.y, level: 2 };
        const skills = { hitpoints: 99, defence: 99, attack: 99, strength: 99, magic: 60, herblore: 40, mining: 60, agility: 40 };
        scene.placePlayer({ at, skills });
        scene.placeSecondPlayer({ at, skills });
        const begun = await scene.begin();
        ({ time } = begun);
        hero = new Fighter(scene, time, begun.second!);
        other = scene.world.playerList.find(player => player && player.username !== scene.secondUsername)!;
        await hero.channel.openTab(3);
        // They break into every talk in the market and the enclave, as in the game: not what is looked at here
        for (const key of ['rs:ogre', 'rs:ogre:115', 'rs:ogre_chieftain', 'rs:blue_dragon', 'rs:greater_demon']) {
            scene.world.findNpcsByKey(key).forEach(npc => npc.despawn());
        }
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'keeps all of it through a logout: the stage, what each ogre has had, the gold and the scroll',
        async () => {
            const state = { bits: bits('metOg', 'partOfGrew', 'nod') | SHAMANS(4), gold: Asked.given };
            set(Stage.hasPotion, state);
            await leavesAndComesBack();
            expect([stageOf(hero.player), stateOf(hero.player)]).toEqual([Stage.hasPotion, state]);
            set('complete', { hasReadScroll: true });
            await leavesAndComesBack();
            expect([isDone(hero.player), stateOf(hero.player).hasReadScroll]).toEqual([true, true]);
        },
        PLAY,
    );

    it(
        'finds the nails again when they are lost, and tells the wizard of each thing that is no evidence',
        async () => {
            const BY_NAILS = new Position(2545, 3134, 0);
            set(Stage.started);
            hero.player.inventory.clear();
            for (let round = 0; round < 2; round++) {
                await useObject(2799, 'Search', BY_NAILS);
                expect(held(NAILS)).toBe(1);
                hero.player.inventory.clear();
            }
            for (const [key, line] of [
                [ROBE, 'I have this robe...'],
                [DAGGER, 'I found this dagger...'],
                [ARMOUR, 'I have this armour...'],
                [EYE_PATCH, 'I have an eye patch...'],
            ] as const) {
                carries(key);
                expect(await hears('rs:watchtower_wizard')).toContain(line);
            }
            expect(stageOf(hero.player)).toBe(Stage.started);
        },
        PLAY,
    );

    it(
        'has another part of Og and another relic of the wizard, and no third of what he holds already',
        async () => {
            set(Stage.showedNails, { bits: bits('metOg', 'helpedOg') });
            carries();
            await hears('rs:og', ['I have lost the relic part you gave me.']);
            expect(held(Part.og)).toBe(1);
            expect(await hears('rs:og', ['I have lost the relic part you gave me.'])).toContain('I can see you got it even from here!');
            set(Stage.showedNails, { bits: bits('metOg', 'helpedOg', 'partOfOg') });
            expect(await shows(Part.og, 'rs:watchtower_wizard')).toContain('I already have that part...');
            expect(held(Part.og)).toBe(1);

            set(Stage.hasRelic);
            carries();
            await hears('rs:watchtower_wizard', ['I have lost the relic you gave me.']);
            expect(held(RELIC)).toBe(1);
        },
        PLAY,
    );

    it(
        'gets Grew his part and his crystal at one stroke, though the player leaves in the middle of his thanks',
        async () => {
            set(Stage.showedNails, { bits: GREW(Asked.waits) });
            carries(TOOTH);
            await hero.clicks('Talk-to', await by('rs:grew'));
            await time.advance(3);
            await readsUntil('I have it.');
            await leavesAndComesBack();
            expect([held(TOOTH), held(Part.grew), held(Crystal.grew), countOf(hero.player, 'grew')]).toEqual([0, 1, 1, Asked.given]);
        },
        PLAY,
    );

    it(
        'leaves Gorad be until his tooth is wanted, and once it is had',
        async () => {
            const lines = told(hero.player);
            set(Stage.showedNails);
            carries();
            await hero.clicks('Attack', await by('rs:gorad'));
            await time.advance(3);
            expect(lines).toContain(`You don't need to fight him now.`);
            set(Stage.showedNails, { bits: GREW(Asked.waits) });
            carries(TOOTH);
            await hero.clicks('Attack', await by('rs:gorad'));
            await time.advance(3);
            expect(lines).toContain('You have already got his tooth.');
        },
        PLAY,
    );

    it(
        'takes one death rune for the riddle, asked or not, and has another map for who has lost it',
        async () => {
            const lines = told(hero.player);
            set(Stage.gaveRelic);
            carries(DEATH_RUNE, DEATH_RUNE);
            await uses(DEATH_RUNE, await by('rs:city_guard'));
            expect([held(DEATH_RUNE), held(SKAVID_MAP), stageOf(hero.player)]).toEqual([1, 1, Stage.solvedRiddle]);
            await uses(DEATH_RUNE, await by('rs:city_guard'));
            expect(lines.at(-1)).toBe('The guard is not listening to you.');
            expect(held(DEATH_RUNE)).toBe(1);
            set(Stage.solvedRiddle);
            carries();
            await hears('rs:city_guard', ['I have lost the map you gave me.']);
            expect(held(SKAVID_MAP)).toBe(1);
        },
        PLAY,
    );

    it(
        "gets to Grew's island and off it again without a level of Agility, by a rope and by nothing else",
        async () => {
            const lines = told(hero.player);
            hero.player.skills.setLevel('agility', 1);
            carries('rs:rope', 'rs:jug');
            const BEFORE_BRANCH = new Position(2501, 3087, 0);
            await put(BEFORE_BRANCH);
            await uses('rs:jug', isObject(2326));
            expect(lines.at(-1)).toBe('You see no way to do that.');
            await uses('rs:rope', isObject(2326));
            await time.advance(4);
            expect([hero.player.position.x, hero.player.position.y, held('rs:rope')]).toEqual([2505, 3087, 0]);
            await useObject(2324, 'Swing-on', new Position(2511, 3091, 0));
            expect([hero.player.position.x, hero.player.position.y]).toEqual([2511, 3096]);
            hero.player.skills.setLevel('agility', 40);
        },
        PLAY,
    );

    it(
        'is gone for by the guard of the low wall when one tires of ogres, who has no Attack on his menu',
        async () => {
            set(Stage.gaveRelic);
            carries();
            await hears('rs:ogre_guard:860', ['Not if I can help it.', 'I tire of ogres; prepare to die!']);
            await hero.isStruckAt();
            expect(hero.stands().foes).toEqual(['rs:ogre_guard:860']);
            await put(AT_TOP);
        },
        PLAY,
    );

    it(
        'comes out of another cave without a map, and goes among the rocks without a light, from where a rope leads out',
        async () => {
            const MOUTH = new Position(2540, 3054, 0);
            const lines = told(hero.player);
            set(Stage.solvedRiddle);
            carries();
            await useObject(2807, 'Enter', MOUTH);
            expect(lines.at(-1)).toContain('without a map of some kind.');
            expect([hero.player.position.x, hero.player.position.y]).toEqual([2553, 3055]);
            carries(SKAVID_MAP);
            await useObject(2807, 'Enter', MOUTH);
            expect([hero.player.position.x, hero.player.position.y]).toEqual([2505, 9460]);
            // Gone from the world in there, and back: the way out is on the map
            await leavesAndComesBack();
            const back = told(hero.player);
            expect(hero.player.position.y).toBe(9460);
            await useObject(2825, 'Climb', new Position(2536, 9426, 0));
            expect([hero.player.position.x, hero.player.position.y]).toEqual([2540, 3054]);
            await talk().through([]);
            await useObject(2807, 'Enter', MOUTH);
            hero.player.interfaceState.closeAllSlots();
            await put(new Position(2536, 9428, 0));
            expect(back).toContain('You find a rope!');
            carries(SKAVID_MAP, 'rs:lit_candle');
            await useObject(2807, 'Enter', MOUTH);
            expect([hero.player.position.x, hero.player.position.y]).toEqual([2518, 9455]);
        },
        PLAY,
    );

    it(
        "opens the two chests of the city's streets: a spider in one, and in the other any of eight things, four of which bite",
        async () => {
            const OPENED = 378;
            const STANDS_OPEN = 300;
            const AT = { [SPIDER_CHEST]: new Position(2526, 3032, 0), [LUCKY_CHEST]: new Position(2511, 3024, 0) };
            const lines = told(hero.player);
            const sounds = jest.spyOn(hero.player, 'playSound');
            const standing = (id: number, chest: number) => scene.world.findObjectAtLocation(hero.player, id, AT[chest]).object;
            const standsBy = (chest: number) => new Position(AT[chest].x + 1, AT[chest].y, 0);
            const opens = async (chest: number) => {
                carries();
                await put(standsBy(chest));
                sounds.mockClear();
                await hero.clicks('Open', isObject(chest));
                await time.advance(3);
                expect([!!standing(chest, chest), !!standing(OPENED, chest)]).toEqual([false, true]);
                expect(sounds.mock.calls.filter(([sound]) => sound === 'rs:sound/chest_open')).toHaveLength(1);
            };
            const spawns = jest.spyOn(scene.world, 'spawnNpc');
            const isSetUponBy = (key: string, chest: number, tilesOff: number) => {
                const [, at] = spawns.mock.calls.filter(([kind]) => kind === key).at(-1)!;
                const { x, y } = standsBy(chest);
                expect([key, Math.max(Math.abs(at.x - x), Math.abs(at.y - y))]).toEqual([key, tilesOff]);
                const foe = foeOf(hero.player, [key]);
                expect([key, foe && combatStateOf(foe).target === hero.player]).toEqual([key, true]);
                vanishes(foe!);
            };

            await opens(SPIDER_CHEST);
            const opened = scene.world.currentTick;
            expect(lines.slice(-2)).toEqual(['Ahh! There is a spider inside.', "Someone's idea of a joke..."]);
            // It steps off their tile, and bites
            await hero.isStruckAt();
            isSetUponBy('rs:poison_spider', SPIDER_CHEST, 0);

            const lucky = standing(LUCKY_CHEST, LUCKY_CHEST)!;
            const things: [says: string, item?: string, foe?: string][] = [
                ['Wow, look at the size of this emerald!', 'rs:emerald'],
                ['Burnt fish - why did I bother?', 'rs:burnt_fish:343'],
                ['Oh dear, I bet these apples taste disgusting.', 'rs:rotten_apple'],
                ['Oh great, some bones!', 'rs:bones'],
                ['How on earth did this dwarf get in here?', undefined, 'rs:chaos_dwarf'],
                ['Ugh! a dirty rat!', undefined, 'rs:rat'],
                ['Hey! A scorpion is in here!', undefined, 'rs:scorpion'],
                ['Oh no, not one of these spider things!', undefined, 'rs:poison_spider'],
            ];
            const { randomBetween } = jest.requireActual<typeof rng>('@engine/util/rng');
            for (const [n, [says, item, foe]] of things.entries()) {
                const roll = jest
                    .spyOn(rng, 'randomBetween')
                    .mockImplementation((low, high) => (low === 0 && high === things.length - 1 ? n : randomBetween(low, high)));
                await opens(LUCKY_CHEST).finally(() => roll.mockRestore());
                expect(await box()).toContain(says);
                expect(hero.player.inventory.items.filter(Boolean).map(thing => thing!.itemId)).toEqual(item ? [gameId(item)] : []);
                if (foe) {
                    isSetUponBy(foe, LUCKY_CHEST, 1);
                }
                // Shut again for the next of them, sooner than it would be by itself
                await showStage(hero.player.instance, lucky, LUCKY_CHEST, 0);
            }

            await put(AT_TOP);
            expect(standing(OPENED, SPIDER_CHEST)).toBeTruthy();
            await time.advance(opened + STANDS_OPEN - scene.world.currentTick);
            expect([!!standing(SPIDER_CHEST, SPIDER_CHEST), standing(OPENED, SPIDER_CHEST)]).toEqual([true, null]);
            sounds.mockRestore();
            spawns.mockRestore();
        },
        PLAY,
    );

    it(
        'has every crystal again until the quest is done: of the mad skavid, out of the robe, out of the rock',
        async () => {
            set(Stage.hasPotion, { bits: SHAMANS(ALL_SHAMANS) });
            carries();
            await hears('rs:mad_skavid', [`But I've lost it!`]);
            expect(held(Crystal.skavid)).toBe(1);
            expect(await hears('rs:mad_skavid', [`But I've lost it!`])).toContain('I haves no more for you.');
            carries('rs:shaman_robe', 'rs:rune_pickaxe');
            await reads('rs:shaman_robe', 'Search');
            await reads('rs:shaman_robe', 'Search');
            expect(held(Crystal.shaman)).toBe(1);
            await useObject(2816, 'Mine', new Position(2591, 9448, 0));
            await time.advance(4);
            expect(held(Crystal.rock)).toBe(1);
            set('complete');
            carries('rs:shaman_robe');
            await reads('rs:shaman_robe', 'Search');
            expect(held(Crystal.shaman)).toBe(0);
        },
        PLAY,
    );

    it(
        'mixes nothing it has not been told of, and has an empty vial for every wrong order',
        async () => {
            await put(AT_TOP);
            set(Stage.fedNightshade);
            await mixes('rs:jangerberries', 'rs:vial:water');
            expect([await box(), held('rs:vial:2389')]).toEqual([expect.stringContaining(`perhaps I shouldn't mix these`), 0]);
            set(Stage.knowsPotion);
            for (const [one, onto, hurts] of [
                ['rs:ground_bat_bones', 'rs:unfinished_potion', 5],
                ['rs:ground_bat_bones', 'rs:vial:2389', 5],
                ['rs:guam_leaf', 'rs:vial:2389', 5],
                ['rs:ground_bat_bones', 'rs:vial:water', 0],
            ] as const) {
                await mixes(one, onto);
                expect([one, onto, held(one), held(onto), held('rs:vial')]).toEqual([one, onto, 0, 0, 1]);
                expect(99 - hero.player.skills.hitpoints.level).toBe(hurts);
            }
        },
        PLAY,
    );

    it(
        'nearly breaks a tooth on a rock cake, and says so before it hurts',
        async () => {
            await put(AT_TOP);
            carries('rs:rock_cake');
            await reads('rs:rock_cake', 'Eat');
            expect([await box(), held('rs:rock_cake'), hero.player.skills.hitpoints.level]).toEqual([
                expect.stringContaining('I nearly broke a tooth!'),
                0,
                99,
            ]);
            await talk().through([]);
            expect(hero.player.skills.hitpoints.level).toBe(95);
        },
        PLAY,
    );

    it(
        'has the magic potion of the wizard though the player leaves as he mutters, and never goes back a stage for another',
        async () => {
            set(Stage.knowsPotion);
            carries(OGRE_POTION);
            await hero.clicks('Talk-to', await by('rs:watchtower_wizard'));
            await time.advance(3);
            await readsUntil('let me infuse it with magic');
            await talk().click(CONTINUE);
            await time.advance(2);
            expect(held(OGRE_POTION)).toBe(0);
            await leavesAndComesBack();
            expect([held(MAGIC_POTION), stageOf(hero.player)]).toEqual([1, Stage.hasPotion]);
            set(Stage.showedCrystals);
            carries(OGRE_POTION);
            await shows(OGRE_POTION, 'rs:watchtower_wizard');
            await time.advance(6);
            expect([held(MAGIC_POTION), stageOf(hero.player)]).toEqual([1, Stage.showedCrystals]);
        },
        PLAY,
    );

    it(
        'is hurt for every blow at a shaman, who is not',
        async () => {
            set(Stage.fedNightshade);
            carries();
            hero.player.equipment.clear();
            await hero.clicks('Attack', await by('rs:ogre_shaman'));
            const shaman = nearest('rs:ogre_shaman');
            const lines = told(hero.player);
            for (let wait = 0; wait < 12 && !lines.includes('You are badly injured by the blast.'); wait++) {
                await time.advance(1);
            }
            expect(lines).toContain('A magic blast comes from the shaman.');
            expect(hero.player.skills.hitpoints.level).toBeLessThanOrEqual(99 - 30);
            expect(shaman.skills.hitpoints.level).toBe(99);

            // Nor by what a ring returns of his own blow, which brings another blast
            carries('rs:ring_of_recoil');
            await by('rs:ogre_shaman');
            hero.player.equipItem(gameId('rs:ring_of_recoil'), 0, 'ring');
            turnOn(shaman, hero.player);
            lines.splice(0);
            dealDamage(hero.player, { damage: 20, source: shaman });
            await time.advance(3);
            expect(lines).toContain('You are badly injured by the blast.');
            expect(shaman.skills.hitpoints.level).toBe(99);
            hero.player.equipment.clear();
            standDown(shaman, hero.player);
        },
        PLAY,
    );

    it(
        'counts a shaman for whoever threw first, and drops the last crystal at the feet of a full pack',
        async () => {
            set(Stage.hasPotion, { bits: SHAMANS(ALL_SHAMANS - 2) });
            set(Stage.hasPotion, { bits: SHAMANS(2) }, other);
            const lines = told(hero.player);
            fillPack(hero.player, { [MAGIC_POTION]: 1 });
            const wanted = await by('rs:ogre_shaman');
            const shaman = nearest('rs:ogre_shaman');
            await uses(MAGIC_POTION, wanted);
            expect(shaman.exists).toBe(false);
            expect([countOf(hero.player, 'shamans'), countOf(other, 'shamans')]).toEqual([ALL_SHAMANS - 1, 2]);
            expect((await talk().through([])).join(' ')).toContain('only one more left now...');
            await uses(MAGIC_POTION, await by('rs:ogre_shaman'));
            expect(lines).toContain('You snatch it up quickly.');
            expect([countOf(hero.player, 'shamans'), held(MAGIC_POTION), held('rs:vial')]).toEqual([ALL_SHAMANS, 0, 1]);
            expect(atFeet(hero.player, Crystal.shaman)).toBe(1);
            await put(BY_SHAMAN);
        },
        PLAY,
    );

    it(
        'pulls the lever to no effect without the four, and is rewarded once though the player leaves in the last words',
        async () => {
            const lines = told(hero.player);
            const ALL = Object.values(Crystal);
            set(Stage.showedCrystals);
            carries(...ALL.slice(1));
            await useObject(2794, 'Pull', BY_LEVER);
            expect(lines.at(-1)).toBe('It had no effect.');
            carries(...ALL);
            const before = hero.player.skills.magic.exp;
            await useObject(2794, 'Pull', BY_LEVER);
            await readsUntil('Marvellous! It works!');
            await leavesAndComesBack();
            expect(isDone(hero.player)).toBe(true);
            expect(hero.player.skills.magic.exp - before).toBe(15250);
            expect([held('rs:coins'), held(SPELL_SCROLL), ...ALL.map(key => held(key))]).toEqual([5000, 1, 0, 0, 0, 0]);
            // Lost before it was read
            carries();
            await hears('rs:watchtower_wizard', ['I lost the scroll you gave me.']);
            expect(held(SPELL_SCROLL)).toBe(1);
        },
        PLAY,
    );

    it(
        'is run past the guard of the enclave by words alone once the quest is done, and wants nightshade before',
        async () => {
            set(Stage.solvedRiddle);
            carries(NIGHTSHADE);
            expect(await shows(NIGHTSHADE, 'rs:enclave_guard')).toContain('I had better deal with those skavids first...');
            expect(held(NIGHTSHADE)).toBe(1);
            set('complete');
            await hears('rs:enclave_guard', ['I want to go in there.']);
            await time.advance(5);
            expect(hero.player.position.y).toBeGreaterThan(9000);
        },
        PLAY,
    );
});
