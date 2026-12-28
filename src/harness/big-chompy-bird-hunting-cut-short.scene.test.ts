import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { BIRD, TOAD as LAID_TOAD, comesDown, laysToad } from '@plugins/minigames/chompy-hunt/hunt';
import { type HuntState, QUEST_ID, Stage, isDone, stageOf, stateOf } from '@plugins/quests/big-chompy-bird-hunting/stages';
import { ARROW, BOW, RANTZ, RAW, SEASONED, TOAD } from '@plugins/quests/big-chompy-bird-hunting/words';
import { foeOf } from '@plugins/quests/own-foe';
import type { EntityView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { told } from './util/told';

/**
 * Big Chompy Bird Hunting cut short: gone at every stage and in the last boxes, arrows of another's making, a chest somebody else has opened, a fourth toad, a bird that
 * is not one's own, a bow lost, a pack without room. plans/server/review/quest-big-chompy-bird-hunting.md, part 3.
 */
describe('Big Chompy Bird Hunting, cut short', () => {
    const PLAY = 900_000;
    const CONTINUE = 'Click here to continue';
    const BY_CHEST = new Position(2637, 9397, 0);
    const IN_CLEARING = new Position(2635, 2967, 0);
    const BY_SPIT = new Position(2631, 2989, 0);
    const CHEST = { shut: 3377, open: 3378 };
    const ALL_MADE: HuntState = { hasMadeArrows: true, wishes: { rantz: 'onion', bugs: 'cabbage', fycie: 'tomato' } };

    let scene: Scene;
    let time: Lockstep;
    let hero: Fighter;
    let other: Player;

    const held = (key: string, who: Player = hero.player) => who.inventory.amount(gameId(key));
    /** At a stage of the quest, with this behind them and no more. */
    const set = (progress: QuestKey, state: HuntState = {}, who: Player = hero.player) => {
        const quest = who.getQuest(QUEST_ID);
        Object.keys(quest.metadata).forEach(key => delete quest.metadata[key]);
        Object.assign(quest.metadata, state);
        Object.assign(quest, { progress, complete: progress === 'complete' });
        who.sendQuestVarps(QUEST_ID);
    };
    const carries = (...items: (string | [string, number])[]) => {
        hero.player.inventory.clear();
        items
            .map(item => [item].flat() as [string, number?])
            .forEach(([key, amount = 1]) => hero.player.giveItem({ itemId: gameId(key), amount }));
    };
    const until = async (done: () => boolean, most = 40) => {
        for (let wait = 0; wait < most && !done(); wait++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const put = async (at: Position) => {
        hero.player.interfaceState.closeAllSlots();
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
    const goesTo = async (key: string, option: string) => {
        const [npc] = scene.world.findNpcsByKey(key);
        await put(npc.position);
        await hero.clicks(option, ({ ref }) => ref === `npc:${npc.worldIndex}`);
    };
    const hears = async (key: string, choices: string[] = [], option = 'Talk-to') => {
        await goesTo(key, option);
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
        // The client knows of what has just been given
        await time.advance(1);
        const thing = (await hero.channel.look(1)).inventory.find(({ id }) => id === gameId(key))!;
        await hero.channel.click(thing.ref, 'Use');
        await time.advance(1);
        await hero.clicks('Use', wanted);
    };
    /** A bird, come down to a toad laid here, as if the first look had drawn it. */
    const callsBird = async (whose: Player): Promise<Npc> => {
        await laysToad(whose);
        const toad = foeOf(whose, [LAID_TOAD])!;
        await comesDown(toad, whose);
        await time.advance(1);
        return foeOf(whose, [BIRD])!;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 247, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const at = { x: IN_CLEARING.x, y: IN_CLEARING.y, level: 0 };
        const skills = { hitpoints: 99, defence: 99, ranged: 80, cooking: 99, fletching: 20, crafting: 20 };
        scene.placePlayer({ at, skills });
        scene.placeSecondPlayer({ at, skills });
        const begun = await scene.begin();
        ({ time } = begun);
        hero = new Fighter(scene, time, begun.second!);
        other = scene.world.playerList.find(player => player && player.username !== scene.secondUsername)!;
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'keeps all of it through a logout: the stage, whose the arrows are, the wishes and the notches',
        async () => {
            set(Stage.isToCook, ALL_MADE);
            await leavesAndComesBack();
            expect([stageOf(hero.player), stateOf(hero.player)]).toEqual([Stage.isToCook, ALL_MADE]);
            set('complete', { kills: 41 });
            await leavesAndComesBack();
            expect([isDone(hero.player), stateOf(hero.player).kills]).toEqual([true, 41]);
        },
        PLAY,
    );

    it(
        'wants arrows of the player and six of them, and takes none twice',
        async () => {
            set(Stage.started);
            carries([ARROW, 20]);
            expect(await hears(RANTZ)).toContain('Did you make dem you');
            set(Stage.started, { hasMadeArrows: true });
            carries([ARROW, 5]);
            expect(await hears(RANTZ)).toContain('Bring more than fingers on hand');
            carries([ARROW, 20]);
            expect(await hears(RANTZ, ['Ok, thanks.'])).toContain('Rantz takes six ogre arrows off you.');
            expect([held(ARROW), stageOf(hero.player)]).toEqual([14, Stage.gaveArrows]);
            set(Stage.hasBow, { hasMadeArrows: true });
            const [rantz] = scene.world.findNpcsByKey(RANTZ);
            await put(rantz.position);
            await uses(ARROW, ({ ref }) => ref === `npc:${rantz.worldIndex}`);
            await talk().through([]);
            expect([held(ARROW), stageOf(hero.player)]).toEqual([14, Stage.hasBow]);
        },
        PLAY,
    );

    it(
        'keeps who has not asked out of a chest somebody else has opened, and has other bellows for who has lost them',
        async () => {
            set(Stage.gaveArrows);
            carries();
            const lines = told(hero.player);
            await put(BY_CHEST);
            await hero.clicks('Unlock', isObject(CHEST.shut));
            await until(() => lines.includes(`Perhaps you'd better ask permission before opening this.`));
            set(Stage.heardOfToads);
            for (let tries = 0; tries < 20 && stageOf(hero.player) < Stage.movedRock; tries++) {
                await hero.clicks('Unlock', isObject(CHEST.shut));
                await time.advance(6);
            }
            // As anybody else beside it, who never asked
            set(Stage.gaveArrows);
            lines.length = 0;
            await hero.clicks('Search', isObject(CHEST.open));
            await until(() => lines.length > 0);
            expect([lines[0], held('rs:ogre_bellows')]).toEqual([`Perhaps you'd better ask permission before opening this.`, 0]);
            set(Stage.movedRock);
            for (let pair = 0; pair < 2; pair++) {
                await hero.clicks('Search', isObject(CHEST.open));
                await readsUntil('find a pair of ogre bellows');
                expect(held('rs:ogre_bellows')).toBe(1);
                await hero.clicks('Search', isObject(CHEST.open));
                await until(() => lines.includes('You search but find nothing in the ogre chest.'));
                carries();
                lines.length = 0;
            }
        },
        PLAY,
    );

    it(
        'has one of three toads get away for a fourth, and none for a pack without room',
        async () => {
            set(Stage.movedRock);
            carries('rs:ogre_bellows_3', TOAD, TOAD, TOAD);
            const lines = told(hero.player);
            const [toad] = scene.world.findNpcsByKey('rs:swamp_toad');
            await put(toad.position);
            const isToad = ({ type, name }: EntityView) => type === 'npc' && name === 'Swamp toad';
            await uses('rs:ogre_bellows_3', isToad);
            await until(() => lines.includes('You add the bloated toad to your inventory.'));
            expect(lines).toContain('One of your bloated toads manages to escape.');
            expect([held(TOAD), held('rs:ogre_bellows_2')]).toEqual([3, 1]);
            fillPack(hero.player, { 'rs:ogre_bellows_3': 1 });
            await uses('rs:ogre_bellows_3', isToad);
            await until(() => lines.includes(`You don't have space to carry that.`));
            expect(held('rs:ogre_bellows_3')).toBe(1);
        },
        PLAY,
    );

    it(
        'leaves neither toad nor bird behind for who has gone, and lets them lay another',
        async () => {
            set(Stage.knowsClearing);
            await put(IN_CLEARING);
            const bird = await callsBird(hero.player);
            const toad = foeOf(hero.player, [LAID_TOAD])!;
            expect([bird.exists, toad.exists]).toEqual([true, true]);
            await leavesAndComesBack();
            expect([bird.exists, toad.exists]).toEqual([false, false]);
            set(Stage.laidToad);
            carries(TOAD);
            await time.advance(1);
            const laid = (await hero.channel.look(1)).inventory.find(({ id }) => id === gameId(TOAD))!;
            await hero.channel.click(laid.ref, 'Drop');
            await until(() => !!foeOf(hero.player, [LAID_TOAD]));
            expect([held(TOAD), stageOf(hero.player)]).toEqual([0, Stage.laidToad]);
        },
        PLAY,
    );

    it(
        'lets nobody but its hunter shoot a bird, and nobody without an ogre bow',
        async () => {
            set('complete');
            const lines = told(hero.player);
            const refusedWith = async (weapon: string | null, bird: Npc) => {
                hero.player.equipment.clear();
                if (weapon) {
                    hero.player.equipment.set(3, { itemId: gameId(weapon), amount: 1 });
                    hero.player.equipment.set(13, { itemId: gameId(ARROW), amount: 50 });
                }
                lines.length = 0;
                await hero.clicks('Attack', ({ ref }) => ref === `npc:${bird.worldIndex}`);
                await until(() => lines.length > 0);
                return lines[0];
            };
            await put(IN_CLEARING);
            const own = await callsBird(hero.player);
            expect(await refusedWith(null, own)).toBe(`You'll need a weapon to try and attack this beast.`);
            expect(await refusedWith('rs:rune_longsword', own)).toBe('The Chompy Bird is too quick for your melee weapon.');
            expect(await refusedWith('rs:maple_shortbow', own)).toBe(`Your ranged weapon isn't powerful enough to hurt the Chompy bird.`);
            other.teleport(IN_CLEARING.copy());
            const another = await callsBird(other);
            expect(await refusedWith(BOW, another)).toBe('This is not your Chompy Bird to shoot.');
        },
        PLAY,
    );

    it(
        'has the bow at their feet for who has no room, and another for a price for who has lost it',
        async () => {
            set(Stage.rantzHasMissed);
            fillPack(hero.player);
            await goesTo(RANTZ, 'Talk-to');
            await hero.talksUntil(
                () => stageOf(hero.player) === Stage.hasBow,
                ['Come on, let me have a go...', `I'm actually quite strong... please let me try.`],
            );
            await until(() => atFeet(hero.player, BOW) === 1, 5);
            await put(IN_CLEARING);
            hero.player.equipment.clear();
            carries(['rs:coins', 600]);
            expect(await hears(RANTZ, [`Yes, I'll buy the bow.`])).toContain('Rantz hands over the bow');
            expect(held(BOW)).toBe(1);
            expect(held('rs:coins')).toBeGreaterThanOrEqual(600 - 549);
            expect(held('rs:coins')).toBeLessThanOrEqual(600 - 500);
        },
        PLAY,
    );

    it(
        'is caught at the spit before he has asked, and has what was on it who leaves while it turns',
        async () => {
            set(Stage.hasBow);
            carries(RAW);
            await put(BY_SPIT);
            const isSpit = ({ type, name }: EntityView) => type === 'object' && name === 'Ogre spit-roast';
            await uses(RAW, isSpit);
            await readsUntil('leave dat alone');
            expect(held(RAW)).toBe(1);
            set(Stage.isToCook, ALL_MADE);
            await put(BY_SPIT);
            carries(RAW, 'rs:onion', 'rs:cabbage');
            await uses(RAW, isSpit);
            await readsUntil(`You don't have all the ingredients yet`);
            await put(BY_SPIT);
            expect([held(RAW), held('rs:onion'), held('rs:cabbage')]).toEqual([1, 1, 1]);
            carries(RAW, 'rs:onion', 'rs:cabbage', 'rs:tomato');
            await uses(RAW, isSpit);
            await until(() => held(RAW) === 0);
            await leavesAndComesBack();
            expect([held(SEASONED), held('rs:onion'), stageOf(hero.player)]).toEqual([1, 0, Stage.hasCooked]);
        },
        PLAY,
    );

    it(
        'is done once the bird is handed over, whatever becomes of the last boxes, and paid once',
        async () => {
            for (const goes of [leavesAndComesBack, () => put(IN_CLEARING)]) {
                set(Stage.hasCooked, ALL_MADE);
                carries(SEASONED, BOW);
                const { exp } = hero.player.skills.fletching;
                await goesTo(RANTZ, 'Talk-to');
                await readsUntil('did you');
                await goes();
                expect([isDone(hero.player), held(SEASONED)]).toEqual([false, 1]);
                await goesTo(RANTZ, 'Talk-to');
                await readsUntil('We got da delicious chompy bird');
                await goes();
                await until(() => isDone(hero.player), 5);
                expect([held(SEASONED), hero.player.skills.fletching.exp - exp]).toEqual([0, 262]);
            }
        },
        PLAY,
    );

    it(
        'has Fycie take a clue scroll that leads to her, by her shorter "Talk", whatever stage the quest is at',
        async () => {
            const CLUE = 3618;
            for (const stage of [Stage.notStarted, 'complete' as const]) {
                set(stage);
                hero.player.inventory.clear();
                hero.player.giveItem({ itemId: CLUE, amount: 1 });
                await goesTo('rs:fycie', 'Talk');
                await readsUntil('Human done good!');
                await talk().answer(CONTINUE);
                // Another scroll for it, or the casket
                await until(() => !hero.player.inventory.items.some(item => item?.itemId === CLUE), 5);
            }
        },
        PLAY,
    );

    it(
        'gives every hat one has the notches for, as long as there is room, and the rest another time',
        async () => {
            set('complete', { kills: 52 });
            hero.player.equipment.clear();
            const ask = ['Can I have a hat please?'];
            fillPack(hero.player, { [BOW]: 1 });
            const slots = hero.player.inventory.items.flatMap((item, slot) => (item && item.itemId !== gameId(BOW) ? [slot] : []));
            hero.player.inventory.remove(slots[0]);
            expect(await hears(RANTZ, ask)).toContain('too much junk for da flappy hat');
            expect([held('rs:chompy_bird_hat'), held('rs:chompy_bird_hat:2979')]).toEqual([1, 0]);
            carries(BOW, 'rs:chompy_bird_hat');
            await hears(RANTZ, ask);
            expect([held('rs:chompy_bird_hat:2979'), held('rs:chompy_bird_hat:2980'), held('rs:chompy_bird_hat:2981')]).toEqual([1, 1, 0]);
            expect(await hears(RANTZ, ask)).toContain(`no new hats for you this time`);
        },
        PLAY,
    );
});
