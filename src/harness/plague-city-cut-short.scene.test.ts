import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import * as bio from '@plugins/quests/biohazard/stages';
import * as plague from '@plugins/quests/plague-city/stages';
import type { EntityView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack, lyingAbout } from './util/full-pack';
import { questAt } from './util/quest-at';
import { told } from './util/told';
import { Walker } from './util/walker/walker';

/**
 * Plague City and Biohazard otherwise than they are meant: a thing lost at every stage, a pack too full, the wrong order, and gone from the world in the
 * middle. At every stage: can they go on? The page: plans/server/review/quest-plague-city-and-biohazard.md, section 4.
 */
describe('Plague City and Biohazard, cut short', () => {
    const PLAY = 900_000;
    let scene: Scene;
    let time: Lockstep;
    let walker: Walker;
    let hero: Fighter;
    let lines: string[];

    const at = (x: number, y: number, level = 0): Position => new Position(x, y, level);
    const put = async (where: Position): Promise<void> => {
        walker.me.interfaceState.closeAllSlots();
        walker.me.teleport(where);
        await time.advance(3);
    };
    const carries = (...keys: string[]): void => {
        walker.me.inventory.clear();
        walker.me.equipment.clear();
        keys.forEach(key => walker.me.giveItem({ itemId: gameId(key), amount: 1 }));
    };
    const inPlagueCity = (stage: number | 'complete', metadata = {}): void => questAt(walker.me, plague.QUEST_ID, stage, metadata);
    const inBiohazard = (stage: number | 'complete', metadata = {}): void => questAt(walker.me, bio.QUEST_ID, stage, metadata);
    const heard = (boxes: string[]): string => boxes.join(' / ');
    const held = (...keys: string[]): number[] => keys.map(key => walker.count(key));
    const since = async (act: () => Promise<unknown>): Promise<string[]> => {
        const before = lines.length;
        await act();
        return lines.slice(before);
    };
    const { Stage, Item } = plague;
    const BY_ALRENA = at(2574, 3334);
    const BY_BRAVEK = at(2534, 3314);
    const BY_JETHICK = at(2540, 3303);
    const BY_EDMOND_BELOW = at(2516, 9754);
    const BY_THE_PIPE = at(2514, 9740);
    const BY_ELENA = at(2592, 3336);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 166, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({ at: { x: 2574, y: 3334 }, skills: { hitpoints: 99, defence: 99, attack: 99, strength: 99, cooking: 10 } });
        scene.placeSecondPlayer({ at: { x: 2516, y: 9754 }, skills: { hitpoints: 99 } });
        const begun = await scene.begin();
        ({ time } = begun);
        walker = new Walker(scene, begun.player, time);
        hero = new Fighter(scene, time, begun.second!);
        lines = told(walker.me);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'has another mask in the cupboard for whoever has none, and none for whoever has one in the bank',
        async () => {
            inPlagueCity(Stage.softensSoil);
            carries();
            await put(BY_ALRENA);
            await walker.use('Cupboard', 'Open');
            expect(heard(await walker.use('Cupboard', 'Search'))).toContain('You find a protective mask.');
            expect(held(Item.mask)).toEqual([1]);
            carries();
            walker.me.bank.add({ itemId: gameId(Item.mask), amount: 1 });
            expect(heard(await walker.use('Cupboard', 'Search'))).toContain('gas masks in my bank.');
            expect(held(Item.mask)).toEqual([0]);
            walker.me.bank.clear();
            fillPack(walker.me);
            await walker.use('Cupboard', 'Search');
            expect(atFeet(walker.me, Item.mask)).toBe(1);
            // Before there is one
            inPlagueCity(Stage.started);
            carries();
            expect(await since(() => walker.use('Cupboard', 'Search'))).toContain('You search the cupboard but you find nothing.');
            expect(heard(await walker.talk('Alrena'))).toContain("I'll try to get some.");
        },
        PLAY,
    );

    it(
        "is left in the garden by a hard soil, and keeps the player's own hole for the player",
        async () => {
            inPlagueCity(Stage.softensSoil);
            carries(Item.spade);
            await put(at(2567, 3334));
            expect(heard(await walker.useOn(Item.spade, 'Mud patch', 'object'))).toContain('The ground is rather hard.');
            expect(plague.stageOf(walker.me)).toBe(Stage.softensSoil);
            inPlagueCity(Stage.curedBravek);
            await time.advance(2);
            expect(await walker.seen('Dug hole', 'object')).toBeDefined();
            expect(await walker.seen('Edmond', 'npc')).toBeUndefined();
        },
        PLAY,
    );

    it(
        'comes back beside the pipe with the rope still on it who left the world while they pulled, and pulls again',
        async () => {
            const { player } = hero;
            questAt(player, plague.QUEST_ID, Stage.tiedRope);
            player.teleport(BY_EDMOND_BELOW.copy());
            await time.advance(3);
            const isEdmond = ({ type, name }: EntityView): boolean => type === 'npc' && name === 'Edmond';
            await hero.clicks('Talk-to', isEdmond);
            await hero.talksUntil(() => hero.player.lock.has('cutscene'));
            await time.advance(9);
            expect(hero.stands().shared).toBe(false);
            await hero.isTakenOut();
            await hero.comesBack();
            expect(hero.stands()).toMatchObject({ shared: true, held: false });
            expect(hero.player.position.y).toBeGreaterThan(9700);
            expect(plague.stageOf(hero.player)).toBe(Stage.tiedRope);

            await hero.clicks('Talk-to', isEdmond);
            await hero.talksUntil(() => hero.player.lock.has('cutscene'));
            for (let n = 0; n < 60 && hero.player.lock.has('cutscene'); n++) {
                await time.advance(1);
            }
            await new Conversation(hero.channel, time).through([], 40);
            expect(plague.stageOf(hero.player)).toBe(Stage.openedPipe);
        },
        PLAY,
    );

    it(
        'has the book again of Jethick who would not take it, or lost it, for as long as it is owed',
        async () => {
            inPlagueCity(Stage.openedPipe);
            carries();
            await put(BY_JETHICK);
            const looking = "Hi, I'm looking for a woman from East Ardougne.";
            expect(heard(await walker.talk('Jethick', [looking]))).toContain('or see a picture?');
            carries(Item.picture);
            await walker.talk('Jethick', [looking, "No, I don't have time for that."]);
            expect([plague.stageOf(walker.me), ...held(Item.book)]).toEqual([Stage.showedPicture, 0]);
            await walker.talk('Jethick', [looking, "Yes, I'll return it for you."]);
            expect(held(Item.book)).toEqual([1]);
            expect(heard(await walker.talk('Jethick', [looking]))).toContain('You were supposed to be returning a book to them for me.');
            carries(Item.picture);
            fillPack(walker.me, { [Item.picture]: 1 });
            await walker.talk('Jethick', [looking, "Yes, I'll return it for you."]);
            expect(atFeet(walker.me, Item.book)).toBe(1);
        },
        PLAY,
    );

    it(
        'cures Bravek without the note, by the cup put before him, and has a second warrant for the first',
        async () => {
            inPlagueCity(Stage.hasNote);
            carries();
            await put(BY_BRAVEK);
            expect(heard(await walker.talk('Bravek'))).toContain("Oh for one of Trudi's hangover cures!");
            carries(Item.cure);
            const cured = heard(await walker.useOn(Item.cure, 'Bravek', 'npc', { choices: ["Ok, I'll go speak to them."] }));
            expect(cured).toContain("Ooh that's much better!");
            expect([plague.stageOf(walker.me), ...held(Item.cure, Item.warrant)]).toEqual([Stage.curedBravek, 0, 0]);
            fillPack(walker.me);
            await walker.talk('Bravek', ["They won't listen to me!"]);
            expect(atFeet(walker.me, Item.warrant)).toBe(1);
            carries(Item.warrant);
            expect(heard(await walker.talk('Bravek'))).toContain('Not a problem, happy to help out.');
        },
        PLAY,
    );

    it(
        'finds the key again in the barrel, and gets out of the cell without it',
        async () => {
            inPlagueCity(Stage.curedBravek);
            carries();
            await put(at(2535, 3269));
            await walker.use('Barrel', 'Search', { near: { x: 2534, y: 3268 } });
            expect(held(Item.key)).toEqual([1]);
            carries();
            await walker.use('Barrel', 'Search', { near: { x: 2534, y: 3268 } });
            expect(held(Item.key)).toEqual([1]);
            carries();
            await put(at(2540, 9671));
            await walker.use('Door', 'Open', { near: { x: 2539, y: 9672 } });
            expect(walker.at.x).toBeLessThanOrEqual(2539);
        },
        PLAY,
    );

    it(
        'has another scroll of Edmond who lost it unread; and a second one read bursts into flame',
        async () => {
            inPlagueCity('complete', { edmondIsBelow: true });
            carries();
            await put(BY_EDMOND_BELOW);
            const more = 'Do you have any more of those scrolls?';
            await walker.talk('Edmond', [more]);
            expect(held(Item.scroll)).toEqual([1]);
            carries();
            walker.me.bank.add({ itemId: gameId(Item.scroll), amount: 1 });
            expect(heard(await walker.talk('Edmond', [more]))).toContain("It's in your bank.");
            walker.me.bank.clear();
            carries(Item.scroll, Item.scroll);
            await walker.item(Item.scroll, 'Read');
            expect(heard(await walker.outcome())).toContain('You memorise what is written on the scroll.');
            await walker.item(Item.scroll, 'Read');
            expect(heard(await walker.outcome())).toContain('The scroll bursts into flame.');
            expect(held(Item.scroll)).toEqual([0]);
        },
        PLAY,
    );

    it(
        "has Edmond's scroll at the feet with a full pack, and takes it up from there",
        async () => {
            inPlagueCity(Stage.freedElena);
            await put(BY_EDMOND_BELOW);
            fillPack(walker.me);
            expect(heard(await walker.talk('Edmond'))).toContain('Here take this magic scroll');
            expect([plague.isDone(walker.me), ...held(Item.scroll), lyingAbout(walker.me, Item.scroll)]).toEqual([true, 0, 1]);
            await walker.closeScreen();
            walker.me.inventory.clear();
            await walker.take(Item.scroll);
            expect([...held(Item.scroll), lyingAbout(walker.me, Item.scroll)]).toEqual([1, 0]);
        },
        PLAY,
    );

    it(
        'is refused at the pipe who never dug, or wears no mask, before the quest and after it',
        async () => {
            inPlagueCity(0);
            carries('rs:rope');
            await put(BY_THE_PIPE);
            expect(await since(() => walker.use('Grill', 'Open'))).toEqual(['Nothing interesting happens.']);
            expect(await since(() => walker.useOn('rs:rope', 'Grill', 'object'))).toEqual(['Nothing interesting happens.']);
            expect(held('rs:rope')).toEqual([1]);
            inPlagueCity('complete');
            await time.advance(2);
            expect(heard(await walker.use('Pipe', 'Climb-up'))).toContain('You should wear your gas mask before entering West Ardougne.');
        },
        PLAY,
    );

    it(
        "gives new vials and a new sample to whoever lost them, at every stage they are wanted, whether by a fight, a teleport or the gate's guard",
        async () => {
            inPlagueCity('complete', { readScroll: true });
            const four = [bio.Item.ethenea, bio.Item.honey, bio.Item.broline, bio.Item.sample];
            for (const stage of [bio.Stage.gaveDistillator, bio.Stage.hasTouchPaper]) {
                inBiohazard(stage);
                carries();
                await put(BY_ELENA);
                await walker.talk('Elena', ["I'm afraid I've lost some of the stuff that you gave me..."]);
                expect(held(...four)).toEqual([1, 1, 1, 1]);
            }
            // A blow of theirs that hurts
            const rat = scene.world.npcList.find(npc => npc?.exists && npc.name === 'Rat')!;
            await put(at(rat.position.x, rat.position.y - 1, rat.position.level));
            await walker.fight('Rat');
            expect(held(...four)).toEqual([0, 0, 0, 1]);
            await put(BY_ELENA);
            await walker.talk('Elena', ["I'm afraid I've lost some of the stuff that you gave me..."]);
            expect(held(...four)).toEqual([1, 1, 1, 1]);
            await walker.talk('Elena', ["I've forgotten what I need to do."]);
        },
        PLAY,
    );

    it(
        'finds another distillator, gown and key as often as they are lost, and goes to and fro over the wall till she has it',
        async () => {
            inBiohazard(bio.Stage.hasDistillator);
            carries();
            await put(BY_ELENA);
            expect(heard(await walker.talk('Elena'))).toContain('People may be dying even as we speak.');
            await put(at(2560, 3266));
            expect(heard(await walker.talk('Omart', ["I'll be back soon."]))).toContain('those mourners will soon be rid of those birds.');
            expect(walker.at.x).toBeGreaterThan(2557);
            await walker.talk('Omart', ['Ok, lets do it.'], 'Talk-to', 7);
            expect(walker.at.x).toBe(2556);
            await put(at(2517, 3274));
            await walker.use(2062, 'Open');
            await walker.use(2063, 'Search');
            expect(held(bio.Item.gown)).toEqual([1]);
            expect(await since(() => walker.use(2063, 'Search'))).toContain('but you find nothing of interest.');
            await put(at(2550, 3325, 1));
            walker.me.skills.setLevel('hitpoints', 500);
            await walker.fight('Mourner');
            await time.advance(3);
            expect(held(bio.Item.key)).toEqual([1]);
            await walker.use(2058, 'Open', { quiet: 6 });
            expect(walker.at.x).toBeGreaterThanOrEqual(2552);
            await walker.use(2064, 'Search', { quiet: 6 });
            expect(held(bio.Item.distillator)).toEqual([1]);
        },
        PLAY,
    );

    it(
        'gives what the pack has room for, and Elena the rest for the asking; and Guidor nothing for less than all',
        async () => {
            inBiohazard(bio.Stage.hasDistillator);
            carries();
            fillPack(walker.me, { [bio.Item.distillator]: 1 });
            await put(BY_ELENA);
            await walker.talk('Elena', [], 'Talk-to', 5);
            const four = [bio.Item.honey, bio.Item.ethenea, bio.Item.broline, bio.Item.sample];
            expect([bio.stageOf(walker.me), ...held(...four)]).toEqual([bio.Stage.gaveDistillator, 1, 0, 0, 0]);
            expect(four.map(item => lyingAbout(walker.me, item))).toEqual([0, 0, 0, 0]);

            inBiohazard(bio.Stage.hasTouchPaper);
            const all = [bio.Item.ethenea, bio.Item.honey, bio.Item.broline, bio.Item.sample, bio.Item.paper];
            const asked = ["I've come to ask your assistance in stopping a plague.", 'No! Well, yes...'];
            for (const [missing, says] of [
                [bio.Item.sample, "you don't actually HAVE the plague sample"],
                [bio.Item.honey, 'I need all three reagents'],
                [bio.Item.paper, "You don't have any touch paper"],
            ] as const) {
                carries(...all.filter(item => item !== missing));
                await put(at(3284, 3381));
                expect(heard(await walker.talk('Guidor', [...asked]))).toContain(says);
                expect(held(...all).reduce((sum, count) => sum + count)).toBe(4);
            }
            carries();
            await put(at(2934, 3211));
            expect(heard(await walker.talk('Chemist'))).toContain('do you need more touch paper?');
            expect(held(bio.Item.paper)).toEqual([1]);
        },
        PLAY,
    );

    it(
        'is whole and on one side or the other who leaves the world on the rope ladder',
        async () => {
            const { player } = hero;
            questAt(player, bio.QUEST_ID, bio.Stage.overTheWall);
            player.teleport(at(2560, 3266));
            await time.advance(3);
            const said = told(player);
            await hero.clicks('Talk-to', ({ type, name }) => type === 'npc' && name === 'Omart');
            await hero.talksUntil(() => said.includes('You climb up the rope ladder...'), ['Ok, lets do it.']);
            await hero.isTakenOut();
            await hero.comesBack();
            expect(hero.stands()).toMatchObject({ shared: true, held: false });
            expect(hero.player.position.x).toBeGreaterThan(2558);
            expect(bio.stageOf(hero.player)).toBe(bio.Stage.overTheWall);
        },
        PLAY,
    );

    it(
        'breaks the vials of whoever leaves the world on their way by a spirit tree, who is landed where it goes',
        async () => {
            const { player } = hero;
            questAt(player, 'rs:tree_gnome_village', 'complete');
            questAt(player, bio.QUEST_ID, bio.Stage.hasTouchPaper);
            player.inventory.clear();
            const four = [bio.Item.ethenea, bio.Item.honey, bio.Item.broline, bio.Item.sample];
            [...four, bio.Item.paper].forEach(key => player.giveItem({ itemId: gameId(key), amount: 1 }));
            // The young one by the battlefield, which goes to the village alone
            player.teleport(at(2555, 3259));
            await time.advance(3);
            await hero.clicks('Talk-to', ({ type, name }) => type === 'object' && name === 'Spirit tree');
            await hero.talksUntil(() => player.lock.locked, ['Yes please.']);
            expect(player.position.y).toBeGreaterThan(3200);
            await hero.isTakenOut();
            await hero.comesBack();
            const { x, y } = hero.player.position;
            expect([x, y]).toEqual([2542, 3170]);
            const left = [...four, bio.Item.paper].filter(key => hero.player.inventory.has(gameId(key)));
            expect(left).toEqual([bio.Item.paper]);
        },
        PLAY,
    );
});
