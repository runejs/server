import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import {
    BEAT_DAD,
    CELL_KEYS,
    KNOWS_THE_BACK,
    LAW_TALISMAN,
    PRISON_KEY,
    QUEST_ID,
    Stage,
    hasMark,
    isDone,
    stageOf,
} from '@plugins/quests/troll-stronghold/stages';
import { dadFor, dadSetsUpon } from '@plugins/world/trollheim/dad.plugin';
import type { EntityView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { questAt } from './util/quest-at';
import { told } from './util/told';

/**
 * Troll Stronghold cut short: gone at every stage; an arena left in the middle of Dad's fight; keys killed for, and none where they are not wanted;
 * a pocket felt picked; the wrong key; two at one cell; a talk with Dunstan walked off from; and what whoever had beaten Dad before the quest
 * was on the server has of it. The page: plans/server/review/quest-troll-stronghold.md.
 */
describe('Troll Stronghold, cut short', () => {
    const PLAY = 900_000;
    const DEATH_PLATEAU = 'rs:death_plateau';
    const BY_DENULTH = new Position(2896, 3529, 0);
    const BY_DUNSTAN = new Position(2920, 3573, 0);
    const BY_CELLS = new Position(2834, 10080, 0);
    const IN_ARENA = new Position(2915, 3626, 0);
    const GODRICS_CELL = 3767;
    const EADGARS_CELL = 3765;

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;

    const held = (key: string) => hero.player.inventory.amount(gameId(key));
    const carries = (...keys: string[]) => {
        hero.player.inventory.clear();
        keys.forEach(key => hero.player.giveItem({ itemId: gameId(key), amount: 1 }));
    };
    const put = async (where: Position) => {
        hero.player.interfaceState.closeAllSlots();
        hero.player.teleport(where.copy());
        await time.advance(3);
    };
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
        hero.player.skills.setLevel('hitpoints', 2000);
    };
    const until = async (done: () => boolean | Promise<boolean>, most = 40) => {
        for (let wait = 0; wait < most && !(await done()); wait++) {
            await time.advance(1);
        }
        expect(await done()).toBe(true);
    };
    const isNpc =
        (called: string) =>
        ({ type, name }: EntityView): boolean =>
            type === 'npc' && name === called;
    const isObject =
        (...ids: number[]) =>
        ({ type, id }: EntityView): boolean =>
            type === 'object' && ids.includes(id ?? -1);
    const box = async () => (await new Conversation(hero.channel, time).text()).join(' ');
    const speaksTo = async (who: string, choices: string[] = []): Promise<string> => {
        await hero.clicks('Talk-to', isNpc(who));
        return (await new Conversation(hero.channel, time).through(choices)).join(' ');
    };
    const npcOf = (key: string): Npc => scene.world.npcList.find((npc): npc is Npc => npc?.key === key && npc.exists)!;
    const kills = async (key: string): Promise<number[]> => {
        const npc = npcOf(key);
        await put(new Position(npc.position.x + 2, npc.position.y, npc.position.level));
        const drops = jest.spyOn(npc.instance, 'spawnWorldItem');
        setHitpoints(npc, 1);
        dealDamage(npc, { source: hero.player, damage: 1 });
        await until(() => !npc.exists, 12);
        const left = drops.mock.calls.map(([item]) => (typeof item === 'number' ? item : item.itemId));
        drops.mockRestore();
        return left;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 318, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: BY_DENULTH.x, y: BY_DENULTH.y, level: 0 };
        scene.placePlayer({ at });
        scene.placeSecondPlayer({
            at,
            skills: { hitpoints: 99, defence: 99, thieving: 99, agility: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        const begun = await scene.begin();
        ({ time } = begun);
        hero = new Fighter(scene, time, begun.second!);
        hero.player.skills.setLevel('hitpoints', 2000);
        questAt(hero.player, DEATH_PLATEAU, 'complete');
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is kept at every stage, and so is what was found on the way',
        async () => {
            for (const stage of Object.values(Stage)) {
                questAt(hero.player, QUEST_ID, stage, { freedEadgar: true });
                await leavesAndComesBack();
                expect([stageOf(hero.player), hasMark(hero.player, 'freedEadgar')]).toEqual([stage, true]);
                expect((await hero.channel.varp(317)).value >>> 0).toBe(stage);
                expect((await hero.channel.varp(318)).value & 1).toBe(1);
            }
        },
        PLAY,
    );

    it(
        'is not asked of whoever says no, and finds past Dad whoever beat him before they were asked',
        async () => {
            questAt(hero.player, QUEST_ID, Stage.notStarted);
            await put(BY_DENULTH);
            const HELP = ['How goes your fight with the trolls?', 'Is there anything I can do to help?'];
            await speaksTo('Denulth', [...HELP, "I'm sorry, there's nothing I can do."]);
            expect(stageOf(hero.player)).toBe(Stage.notStarted);
            hero.player.savedMetadata[BEAT_DAD] = true;
            await speaksTo('Denulth', [...HELP, "I'll get Godric back!"]);
            expect(stageOf(hero.player)).toBe(Stage.beatDad);
            expect(await speaksTo('Denulth')).toContain("I've defeated the troll champion!");
            delete hero.player.savedMetadata[BEAT_DAD];
        },
        PLAY,
    );

    it(
        'sets Dad on whoever tries to leave by the far door, who lets go of them once they are out of his arena',
        async () => {
            questAt(hero.player, QUEST_ID, Stage.started, { wasToldByDad: true });
            await put(IN_ARENA);
            const dad = npcOf('rs:dad');
            await hero.clicks('Open', isObject(3785, 3786));
            await until(async () => (await box()).includes('No human pass through arena without defeating Dad!'));
            expect(combatStateOf(dad).target).toBe(hero.player);
            expect(hero.player.position.y).toBeLessThan(3629);
            await put(new Position(2894, 3619, 0));
            await until(() => combatStateOf(dad).target === null);
            expect(stageOf(hero.player)).toBe(Stage.started);
        },
        PLAY,
    );

    it(
        'has a Dad for each of two who come at once, and one of them goes again',
        async () => {
            const other = scene.world.findPlayer(scene.username)!;
            const dads = () => scene.world.findNpcsByKey('rs:dad').filter(({ exists }) => exists);
            other.skills.setLevel('hitpoints', 2000);
            other.teleport(new Position(2908, 3608, 0));
            questAt(other, QUEST_ID, Stage.started);
            await dadSetsUpon(other);
            const [first] = dads();
            questAt(hero.player, QUEST_ID, Stage.started, { wasToldByDad: true });
            await put(IN_ARENA);
            await hero.clicks('Open', isObject(3785, 3786));
            await until(async () => (await box()).includes('No human pass through arena without defeating Dad!'));
            expect(dads()).toHaveLength(2);
            const [, second] = dads();
            expect([combatStateOf(first).target, combatStateOf(second).target]).toEqual([other, hero.player]);
            other.teleport(BY_DENULTH.copy());
            await put(new Position(2894, 3619, 0));
            await until(() => dads().every(dad => combatStateOf(dad).target === null));
            // The next who comes finds one free, and no third
            expect(await dadFor(hero.player)).toBe(first);
            expect(dads()).toHaveLength(2);
        },
        PLAY,
    );

    it(
        'has each key of whoever carries it, while it is wanted and not had',
        async () => {
            const [prison, godrics] = [gameId(PRISON_KEY), gameId(CELL_KEYS.godric)];
            questAt(hero.player, QUEST_ID, Stage.beatDad);
            carries();
            expect(await kills('rs:troll_general')).toContain(prison);
            hero.player.bank.add({ itemId: prison, amount: 1 });
            expect(await kills('rs:troll_general:1116')).not.toContain(prison);
            questAt(hero.player, QUEST_ID, Stage.enteredPrison);
            hero.player.bank.clear();
            expect(await kills('rs:troll_general:1117')).not.toContain(prison);
            questAt(hero.player, QUEST_ID, Stage.freedGodric);
            expect(await kills('rs:twig:1128')).not.toContain(godrics);
        },
        PLAY,
    );

    it(
        'wakes the guard who feels a hand in his pocket, and is no matter for a clumsy thief',
        async () => {
            questAt(hero.player, QUEST_ID, Stage.enteredPrison);
            carries();
            await put(BY_CELLS);
            const lines = told(hero.player);
            const { thieving } = hero.player.skills;
            hero.player.skills.setLevel('thieving', 29);
            await hero.clicks('Pickpocket', isNpc('Berry'));
            await until(() => lines.includes("You need to be a level 30 thief to pick the guard's pocket."));
            hero.player.skills.setLevel('thieving', 30);
            const berry = npcOf('rs:berry:1129');
            for (let tries = 0; tries < 60 && !lines.includes("You fail to pick the guard's pocket."); tries++) {
                await until(() => berry.key === 'rs:berry:1129');
                carries();
                await hero.clicks('Pickpocket', isNpc('Berry'));
                await time.advance(3);
            }
            expect(lines).toContain("You fail to pick the guard's pocket.");
            expect([berry.key, combatStateOf(berry).target === hero.player]).toEqual(['rs:berry', true]);
            hero.player.skills.setLevel('thieving', thieving.levelForExp);
            await put(BY_DENULTH);
            // Left alone, he dozes off again: farther off than he follows anybody, and near enough for him to live on
            await put(new Position(2834, 10062, 0));
            await until(() => berry.key === 'rs:berry:1129', 60);
        },
        PLAY,
    );

    it(
        'opens no cell with the key to the other, nor twice at once, and lets each player free their own',
        async () => {
            const lines = told(hero.player);
            const unlocks = async (cell: number) => {
                await put(BY_CELLS);
                lines.length = 0;
                await hero.clicks('Unlock', isObject(cell));
            };
            questAt(hero.player, QUEST_ID, Stage.enteredPrison);
            carries(CELL_KEYS.eadgar);
            await unlocks(GODRICS_CELL);
            await until(() => lines.includes('You need a key to unlock this door.'));

            carries(CELL_KEYS.godric);
            await unlocks(GODRICS_CELL);
            await until(() => lines.includes('You unlock the cell door.'));
            // Gone in the middle of his thanks, the player has freed him all the same
            await leavesAndComesBack();
            expect([stageOf(hero.player), held(CELL_KEYS.godric)]).toEqual([Stage.freedGodric, 0]);

            await time.advance(20);
            const after = told(hero.player);
            questAt(hero.player, QUEST_ID, Stage.enteredPrison);
            carries(CELL_KEYS.godric, CELL_KEYS.godric);
            await put(BY_CELLS);
            await hero.clicks('Unlock', isObject(GODRICS_CELL));
            await until(() => after.includes('You unlock the cell door.'));
            hero.player.interfaceState.closeAllSlots();
            await hero.clicks('Unlock', isObject(GODRICS_CELL));
            await until(() => after.includes('The door is already unlocked.'));
            expect(held(CELL_KEYS.godric)).toBe(1);

            carries(CELL_KEYS.eadgar);
            await put(BY_CELLS);
            await hero.clicks('Unlock', isObject(EADGARS_CELL));
            await until(() => hasMark(hero.player, 'freedEadgar'));
        },
        PLAY,
    );

    it(
        'lets a prisoner on his way out walk on, though his cell is unlocked again behind him',
        async () => {
            const lines = told(hero.player);
            // The one freed before this may still be on his way out, and his lock not have fallen to
            await until(() => npcOf('rs:godric')?.position.x < 2831 && npcOf('rs:godric').position.y > 10074, 130);
            await time.advance(16);
            const godric = npcOf('rs:godric');
            questAt(hero.player, QUEST_ID, Stage.enteredPrison);
            carries(CELL_KEYS.godric);
            await put(BY_CELLS);
            await hero.clicks('Unlock', isObject(GODRICS_CELL));
            await until(() => godric.position.x >= 2832);
            // Somebody else's turn, as soon as the lock has fallen to
            questAt(hero.player, QUEST_ID, Stage.enteredPrison);
            carries(CELL_KEYS.godric);
            hero.player.interfaceState.closeAllSlots();
            await until(async () => {
                await hero.clicks('Unlock', isObject(GODRICS_CELL));
                return lines.filter(line => line === 'You unlock the cell door.').length === 2;
            });
            const way: number[] = [];
            for (let tick = 0; tick < 60 && godric.exists; tick++) {
                way.push(godric.position.y);
                await time.advance(1);
            }
            expect([godric.exists, way.every((y, step) => step === 0 || y <= way[step - 1])]).toEqual([false, true]);
        },
        PLAY,
    );

    it(
        'lets whoever has got into a cell out of it without a key',
        async () => {
            questAt(hero.player, QUEST_ID, Stage.enteredPrison);
            carries();
            for (const [cell, y] of [
                [GODRICS_CELL, 10078],
                [EADGARS_CELL, 10082],
            ] as const) {
                await put(new Position(2830, y, 0));
                await hero.clicks('Unlock', isObject(cell));
                await until(() => hero.player.position.x >= 2832);
            }
        },
        PLAY,
    );

    it(
        'has Eadgar at home for whoever has freed him, with no stew before his Ruse; and an empty cave for the others',
        async () => {
            const BY_CAVE = new Position(2893, 3671, 0);
            questAt(hero.player, QUEST_ID, Stage.enteredPrison);
            await put(BY_CAVE);
            await hero.clicks('Enter', isObject(3759));
            await until(() => hero.player.position.y > 10000);
            expect(hero.player.position.level).toBe(0);

            questAt(hero.player, QUEST_ID, Stage.enteredPrison, { freedEadgar: true });
            await put(BY_CAVE);
            await hero.clicks('Enter', isObject(3759));
            await until(() => hero.player.position.y > 10000);
            expect(hero.player.position.level).toBe(2);
            await put(new Position(2891, 10085, 2));
            carries('rs:oak_logs');
            await hero.clicks('Talk-to', isNpc('Eadgar'));
            const talk = new Conversation(hero.channel, time);
            for (let step = 0; step < 6 && !(await box()).includes('No thanks, Eadgar.'); step++) {
                await talk.click('Click here to continue').catch(() => time.advance(1));
            }
            expect(await box()).not.toContain('What do you have to offer?');
            hero.player.interfaceState.closeAllSlots();
            expect(await speaksTo('Eadgar', ['Why do you live so close to the trolls?'])).toContain('this area has the tastiest goats!');
            expect(await speaksTo('Eadgar', ['No thanks, Eadgar.'])).toContain('Your loss!');
            expect(held('rs:oak_logs')).toBe(1);
        },
        PLAY,
    );

    it(
        'knows the secret door by Godric, or by having come out of it',
        async () => {
            const BEHIND = new Position(2827, 3645, 0);
            const goesIn = async (): Promise<boolean> => {
                await put(BEHIND);
                await hero.clicks('Open', isObject(3762));
                await time.advance(4);
                return hero.player.position.y > 10000;
            };
            delete hero.player.savedMetadata[KNOWS_THE_BACK];
            questAt(hero.player, QUEST_ID, Stage.beatDad);
            expect(await goesIn()).toBe(false);
            questAt(hero.player, QUEST_ID, Stage.freedGodric);
            expect(await goesIn()).toBe(true);
        },
        PLAY,
    );

    it(
        'has the heirloom of whoever walks off from his thanks, once, and at the feet without room',
        async () => {
            questAt(hero.player, QUEST_ID, Stage.freedGodric);
            fillPack(hero.player);
            await put(BY_DUNSTAN);
            await hero.clicks('Talk-to', isNpc('Dunstan'));
            const talk = new Conversation(hero.channel, time);
            for (let step = 0; step < 20 && !(await box()).includes('family heirloom'); step++) {
                await talk.click('Click here to continue').catch(() => time.advance(1));
            }
            expect([await box().then(text => text.includes('family heirloom')), isDone(hero.player)]).toEqual([true, false]);
            const { x, y } = hero.player.position;
            await hero.channel.walkTo(x, y - 1);
            await until(() => isDone(hero.player));
            hero.player.interfaceState.closeAllSlots();
            const { chunkModifications } = hero.player.instance;
            const lying = [...chunkModifications.values()]
                .flatMap(({ mods }) => [...mods.values()])
                .flatMap(({ worldItems }) => worldItems.filter(({ itemId }) => itemId === gameId(LAW_TALISMAN)));
            expect(lying).toHaveLength(1);
            expect(atFeet(hero.player, LAW_TALISMAN)).toBeLessThanOrEqual(1);
        },
        PLAY,
    );
});
