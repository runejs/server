import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { QUEST_ID, Stage, setStage, stageOf } from '@plugins/quests/the-knights-sword/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Hands, handsOf } from './util/hands';

/**
 * The Knight's Sword held to research/QUESTS-SHOULD-BE-SO.md, list 17, which was made without looking at our code: the rows that no other scene
 * shows, by their numbers there. 5, 7 to 9, 12, 15, 18 and 19 are in the-knights-sword.scene.test.ts, as is half of 10.
 */
describe("The Knight's Sword, as it was", () => {
    const BY_THE_SQUIRE = { x: 2977, y: 3340 };
    const BY_THURGO = { x: 3000, y: 3143 };
    const CUPBOARD = { x: 2984, y: 3336 };
    const BY_THE_CUPBOARD = { x: 2984, y: 3335, level: 2 };
    const BESIDE_THE_SEARCHER = new Position(2983, 3334, 2);
    const IN_THE_BEDROOM = { x: 2982, y: 3335, level: 2 };
    const IN_THE_ICE_CAVE = { x: 3058, y: 9566 };
    const SWORD = 'rs:blurite_sword';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let i: Hands;
    let friend: Hands;

    const vyvin = () => scene.world.npcList.find(npc => npc?.key === 'rs:sir_vyvin' && npc.position.level === 2)!;
    const searches = async (): Promise<string> => {
        await i.at('Cupboard', CUPBOARD, 'Search');
        return i.hearOut([], 40);
    };
    const materials = async (): Promise<void> => {
        await i.give('rs:blurite_ore');
        await i.give('rs:iron_bar', 2);
    };
    /** As the sword is made, whatever the squire has had already. */
    const awaitedAgain = async (): Promise<void> => {
        Object.assign(i.self().getQuest(QUEST_ID), { progress: Stage.lookingBlurite, complete: false });
        i.self().inventory.clear();
        await i.put(BY_THE_SQUIRE);
        // The scroll of the time before, and the level-up that waits behind it: else that box is taken for all the squire says
        i.self().interfaceState.closeAllSlots();
        await i.hearOut([], 8);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1717, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: BY_THE_SQUIRE,
            skills: { attack: 40, strength: 40, defence: 40, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        scene.placeSecondPlayer({ at: IN_THE_BEDROOM });
        const begun = await scene.begin();
        ({ player, time } = begun);
        i = handsOf(scene, player, time);
        friend = handsOf(scene, begun.second!, time, { username: scene.secondUsername, client: 1 });
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('2, 3, 4: the squire stays with Sir Vyvin, has lost his sword, and is turned down', async () => {
        const first = await i.talkTo('Squire', ["Wouldn't you prefer to be a squire for me?"]);
        expect(first).toContain('Hello. I am the squire to Sir Vyvin.');
        expect(first).toContain('And how is life as a squire?');
        const said = await i.talkTo('Squire', [
            'And how is life as a squire?',
            'Do you know where you lost it?',
            'I can make a new sword if you like...',
            'So would these dwarves make another one?',
            "No, I've got lots of mining work to do.",
        ]);
        expect(said).toContain("I don't suppose you could try and track down the Imcando dwarves for me?");
        expect(stageOf(i.self())).toBe(Stage.notStarted);
    }, 180_000);

    it('1: one who has never mined may begin', async () => {
        expect((await player.look(0)).skills.mining.baseLevel).toBe(1);
        await i.talkTo('Squire', [
            'And how is life as a squire?',
            'I can make a new sword if you like...',
            'So would these dwarves make another one?',
            "Ok, I'll give it a go.",
        ]);
        expect(stageOf(i.self())).toBe(Stage.started);
    }, 180_000);

    it('6: Thurgo helps nobody before he has had his pie', async () => {
        setStage(i.self(), Stage.spokenReldo);
        await i.put(BY_THURGO);
        const said = await i.talkTo('Thurgo');
        expect(said).toContain('Maybe. Who wants to know?');
        expect(said).toContain("No, I don't do that anymore. I'm getting old.");
        expect(stageOf(i.self())).toBe(Stage.spokenReldo);
    }, 180_000);

    it('10, 11: Sir Vyvin beside the cupboard stops a search, but not while a friend talks to him', async () => {
        setStage(i.self(), Stage.lookingPortrait);
        await i.put(BY_THE_CUPBOARD);
        await i.at('Cupboard', CUPBOARD, 'Open', 6);
        vyvin().haltRandomMovement();
        vyvin().teleport(BESIDE_THE_SEARCHER);
        await time.advance(1);
        expect(await searches()).toContain('HEY! Just WHAT do you THINK you are DOING???');
        expect(await i.has('rs:portrait')).toBe(0);
        await friend.starts('Sir Vyvin', 'Talk-to');
        await time.advance(3);
        expect(await searches()).toContain('You find a small portrait in here which you take.');
        expect(await i.has('rs:portrait')).toBe(1);
        expect(await friend.hearOut(['Can I just distract you for a minute?'])).toContain('My work here is done.');
        vyvin().resumeWandering();
    }, 240_000);

    it('13: Thurgo sends one without the ore away again', async () => {
        setStage(i.self(), Stage.lookingBlurite);
        await i.put(BY_THURGO);
        await i.give('rs:iron_bar', 2);
        const said = await i.talkTo('Thurgo');
        expect(said).toContain("I don't have any blurite ore yet...");
        expect(said).toContain('Better go get some then, huh?');
    }, 180_000);

    it('14: the ice cave has ice warriors of level 57 and ice giants of level 53, and they attack', async () => {
        await i.put(IN_THE_ICE_CAVE);
        expect((await i.menuOf('Ice warrior')).join()).toContain('level-57');
        expect((await i.menuOf('Ice giant')).join()).toContain('level-53');
        for (let tick = 0; tick < 60 && i.struck.length === 0; tick++) {
            await time.advance(1);
        }
        expect(i.struck).not.toEqual([]);
    }, 180_000);

    it('16: Thurgo makes a second sword for one who wields the first', async () => {
        i.self().inventory.clear();
        await i.put(BY_THURGO);
        await materials();
        expect(await i.talkTo('Thurgo')).toContain('Thurgo hands you a sword.');
        await i.item(SWORD, 'Wield');
        expect(await i.has(SWORD)).toBe(0);
        await materials();
        expect(await i.talkTo('Thurgo')).toContain('Thurgo hands you a sword.');
        expect([await i.has(SWORD), i.self().isItemEquipped(gameId(SWORD))]).toEqual([1, true]);
    }, 240_000);

    it('17: the squire takes both swords out of the pack, and leaves one that is wielded or in the bank', async () => {
        const givesTheSword = async (): Promise<void> => {
            expect(await i.talkTo('Squire')).toContain('You give the sword to the squire.');
            expect(stageOf(i.self())).toBe('complete');
            expect(await i.has(SWORD)).toBe(0);
        };
        await awaitedAgain();
        await i.give(SWORD);
        await givesTheSword();
        expect(i.self().isItemEquipped(gameId(SWORD))).toBe(true);

        await awaitedAgain();
        await i.give(SWORD, 2);
        await givesTheSword();

        await awaitedAgain();
        i.self().bank.add({ itemId: gameId(SWORD), amount: 1 });
        await i.give(SWORD);
        await givesTheSword();
        expect(i.self().bank.has(gameId(SWORD))).toBe(true);
    }, 300_000);
});
