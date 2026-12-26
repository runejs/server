import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { cleanupOf } from '@plugins/minigames/tai-bwo-cleanup/favour';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { fillPack } from './util/full-pack';
import { told } from './util/told';

/**
 * Jungle Potion cut short: a player gone at every stage and in the middle of a search, a pack without room, each herb lost and found again, herbs
 * brought out of turn, two players at one vine; and the Tai Bwo Wannai Cleanup, shut before the quest, for whoever had favour there before it
 * was asked for. plans/server/review/jungle-potion-should-be-so.md, L1 to L6.
 */
describe('Jungle Potion, cut short', () => {
    const QUEST = 'rs:jungle_potion';
    const VARP = 175;
    const PLAY = 600_000;
    type Tile = { x: number; y: number; level?: number };
    const HUT: Tile = { x: 2809, y: 3085 };
    const BUSH: Tile = { x: 2807, y: 3075 };
    const BY_BUSH: Tile = { x: 2808, y: 3076 };
    const FENCE: Tile = { x: 2806, y: 3074 };
    const VINE: Tile = { x: 2763, y: 3044 };
    const BY_VINE: Tile = { x: 2764, y: 3044 };
    const BY_VINE_TOO: Tile = { x: 2763, y: 3045 };
    /** Each find: by the stage that asks for it, where it is, and what comes of it. */
    const FINDS: [stage: number, by: Tile, at: Tile, herb: string][] = [
        [1, BY_VINE, VINE, 'rs:herb'],
        [3, { x: 2870, y: 3114 }, { x: 2870, y: 3115 }, 'rs:herb:1527'],
        [5, { x: 2790, y: 3048 }, { x: 2790, y: 3049 }, 'rs:herb:1529'],
        [7, { x: 2851, y: 3034 }, { x: 2851, y: 3033 }, 'rs:herb:1531'],
    ];
    /** The vine's and the rest's: until what was picked has grown again. */
    const GROWN = 102;

    let scene: Scene;
    let time: Lockstep;
    let other: PlayerChannel;
    let hero: Fighter;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string, who = hero.player) => who.inventory.amount(gameId(key));
    const stage = (who = hero.player) => who.getQuest(QUEST).progress;
    const set = (progress: QuestKey, who = hero.player) => {
        Object.assign(who.getQuest(QUEST), { progress, complete: progress === 'complete' });
        who.sendQuestVarps(QUEST);
    };
    const puts = async (who: Player, { x, y, level = 0 }: Tile) => {
        who.teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const objectAt =
        ({ x, y }: Tile) =>
        ({ type, at, name }: EntityView) =>
            type === 'object' && !!name && at.x === x && at.y === y;
    const until = async (done: () => boolean, most = 40) => {
        for (let wait = 0; wait < most && !done(); wait++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const boxComesToSay = async (text: string) => {
        await new Conversation(hero.channel, time).until(text, 40);
    };
    /** And the level it brought, which is told a tick later. */
    const shutsTheScroll = async () => {
        for (let shut = 0; shut < 2; shut++) {
            hero.player.interfaceState.closeAllSlots();
            await time.advance(3);
        }
    };
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
        expect(hero.stands().held).toBe(false);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1750, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const skills = { hitpoints: 99, herblore: 10, woodcutting: 40, defence: 90 };
        const quests = { 'rs:druidic_ritual': 'complete' } as const;
        const settings = { autoRetaliateEnabled: false };
        scene.placePlayer({ at: BY_VINE_TOO as Required<Tile>, skills, quests, settings });
        scene.placeSecondPlayer({ at: BY_VINE as Required<Tile>, skills, quests, settings });
        const begun = await scene.begin();
        ({ time, player: other } = begun);
        hero = new Fighter(scene, time, begun.second!);
        // A spider's bite shuts the box that is open. The villagers who come back are of level 1 until they are seen
        for (const npc of scene.world.npcList.filter(
            each => each?.exists && each.combatLevel > 1 && each.position.x > 2730 && each.position.x < 2900 && each.position.y < 3150,
        )) {
            npc.despawn();
        }
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is as it was at every stage for who logs in again',
        async () => {
            for (const progress of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 'complete'] as const) {
                set(progress);
                await time.advance(1);
                const varp = (await hero.channel.varp(VARP)).value;
                expect(varp).toBe(progress === 'complete' ? 12 : progress);
                await leavesAndComesBack();
                expect([stage(), (await hero.channel.varp(VARP)).value]).toEqual([progress, varp]);
            }
        },
        PLAY,
    );

    it(
        'has nothing for who comes too early, and finds a lost herb as often as it is looked for',
        async () => {
            for (const [wantedAt, by, at, herb] of FINDS) {
                hero.player.inventory.clear();
                set(wantedAt - 1);
                await puts(hero.player, by);
                const lines = told(hero.player);
                await hero.clicks('Search', objectAt(at));
                await until(() => lines.length > 0);
                expect(lines.at(-1)).toMatch(/nothing of (interest|significance)\.$/);
                expect(held(herb)).toBe(0);

                set(wantedAt);
                await hero.clicks('Search', objectAt(at));
                await boxComesToSay('You find a herb.');
                expect([stage(), held(herb)]).toEqual([wantedAt + 1, 1]);

                hero.player.inventory.clear();
                await time.advance(GROWN);
                await hero.clicks('Search', objectAt(at));
                await until(() => held(herb) === 1);
                expect(stage()).toBe(wantedAt + 1);
                await time.advance(GROWN);
            }
        },
        PLAY,
    );

    it(
        'gives nothing to a full pack, and goes no further for it',
        async () => {
            for (const [wantedAt, by, at, herb] of FINDS) {
                set(wantedAt);
                fillPack(hero.player);
                await puts(hero.player, by);
                await hero.clicks('Search', objectAt(at));
                await boxComesToSay('but you have no place to store it in your inventory.');
                expect([stage(), held(herb)]).toEqual([wantedAt, 0]);
            }
            hero.player.inventory.clear();
        },
        PLAY,
    );

    it(
        'has nothing for who leaves while the vine is searched, and lets them go on afterwards',
        async () => {
            set(1);
            await puts(hero.player, BY_VINE);
            const lines = told(hero.player);
            await hero.clicks('Search', objectAt(VINE));
            await until(() => lines.length > 0);
            await time.advance(3);
            await leavesAndComesBack();
            await time.advance(12);
            expect([stage(), held('rs:herb')]).toEqual([1, 0]);
            await hero.clicks('Search', objectAt(VINE));
            await until(() => held('rs:herb') === 1);
            expect(stage()).toBe(2);
            await time.advance(GROWN);
        },
        PLAY,
    );

    it(
        'has two at one vine find one each, and the vine back after them once',
        async () => {
            hero.player.inventory.clear();
            them().inventory.clear();
            set(1);
            set(1, them());
            await puts(hero.player, BY_VINE);
            await puts(them(), BY_VINE_TOO);
            await hero.clicks('Search', objectAt(VINE));
            const seen = (await other.look(4)).entities.find(objectAt(VINE))!;
            await other.click(seen.ref, 'Search');
            await until(() => held('rs:herb') === 1 && held('rs:herb', them()) === 1);
            expect([stage(), stage(them())]).toEqual([2, 2]);
            await time.advance(GROWN);
            const ids = (await other.look(4)).entities.filter(objectAt(VINE)).map(({ id }) => id);
            expect(ids).toEqual([2575]);
        },
        PLAY,
    );

    it(
        'has Trufitus take only what he asked for, and only what they picked themselves',
        async () => {
            hero.player.inventory.clear();
            await puts(hero.player, HUT);
            const talkTo = async (...choices: string[]) => {
                await hero.clicks('Talk-to', ({ name }) => name === 'Trufitus');
                return (await new Conversation(hero.channel, time).through(choices)).join(' ');
            };
            // One got elsewhere, before any was found
            set(3);
            hero.player.giveItem('rs:ardrigal');
            await time.advance(1);
            expect(await talkTo('Of course!')).toContain("That's not fresh ardrigal, did you pick it yourself?");
            expect([stage(), held('rs:ardrigal')]).toEqual([3, 1]);
            // Said to be there, and is not
            set(4);
            hero.player.inventory.clear();
            await time.advance(1);
            expect(await talkTo('Of course!')).toContain("Please don't try to deceive me.");
            expect(stage()).toBe(4);
            // Of all he will ever want, the one he waits for
            ['rs:snake_weed', 'rs:ardrigal', 'rs:sito_foil', 'rs:volencia_moss', 'rs:rogues_purse'].forEach(key =>
                hero.player.giveItem(key),
            );
            await time.advance(1);
            expect(await talkTo('Of course!')).toContain('You give the Ardrigal to Trufitus.');
            expect([
                stage(),
                ...['rs:snake_weed', 'rs:ardrigal', 'rs:sito_foil', 'rs:volencia_moss', 'rs:rogues_purse'].map(key => held(key)),
            ]).toEqual([5, 1, 0, 1, 1, 1]);
        },
        PLAY,
    );

    it(
        'pays once, though they leave before the end is told',
        async () => {
            set(11);
            hero.player.inventory.clear();
            const before = hero.player.skills.herblore.exp;
            await puts(hero.player, HUT);
            await hero.clicks('Talk-to', ({ name }) => name === 'Trufitus');
            await boxComesToSay('shows you some techniques in Herblore');
            await leavesAndComesBack();
            expect([stage(), hero.player.skills.herblore.exp - before]).toEqual([11, 0]);
            for (let again = 0; again < 2; again++) {
                await hero.clicks('Talk-to', ({ name }) => name === 'Trufitus');
                await new Conversation(hero.channel, time).through([]);
                await until(() => stage() === 'complete');
                await shutsTheScroll();
            }
            expect([stage(), hero.player.skills.herblore.exp - before]).toEqual(['complete', 775]);
        },
        PLAY,
    );

    it(
        'shuts the Cleanup before the quest, and keeps for it whatever favour was won before',
        async () => {
            set(0);
            Object.assign(cleanupOf(hero.player), { points: 420, told: true, cut: true, mended: true, paid: true });
            // The villagers are shown as one comes into the world
            await leavesAndComesBack();
            hero.player.inventory.clear();
            hero.player.giveItem('rs:machete');
            hero.player.giveItem('rs:thatch_spar_light');
            await puts(hero.player, BY_BUSH);
            await hero.clicks('Hack', objectAt(BUSH));
            await boxComesToSay('Perhaps you should check with the local villagers');
            const lines = told(hero.player);
            await hero.clicks('Repair', objectAt(FENCE));
            await until(() => lines.length > 0);
            expect(lines).toEqual(['Nothing interesting happens.']);
            expect([cleanupOf(hero.player).points, held('rs:thatch_spar_light')]).toEqual([420, 1]);
            const seesMurcaily = async () => (await hero.channel.look(12)).entities.some(({ name }) => name === 'Murcaily');
            await puts(hero.player, { x: 2815, y: 3081 });
            expect(await seesMurcaily()).toBe(false);

            set(11);
            await puts(hero.player, HUT);
            await hero.clicks('Talk-to', ({ name }) => name === 'Trufitus');
            await new Conversation(hero.channel, time).through([]);
            await until(() => stage() === 'complete');
            await shutsTheScroll();
            await puts(hero.player, { x: 2815, y: 3081 });
            expect(await seesMurcaily()).toBe(true);
            expect(cleanupOf(hero.player).points).toBe(420);
        },
        PLAY,
    );
});
