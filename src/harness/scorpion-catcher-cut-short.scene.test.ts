import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { CAGES } from '@plugins/quests/scorpion-catcher/stages';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { told } from './util/told';

/**
 * Scorpion Catcher cut short: a player gone at every stage, before the mirror and as the cage is given; a full pack; a cage lost; every cage on
 * every scorpion; two players at one of them; and a staff paid for once. plans/server/review/scorpion-catcher-should-be-so.md, L1 to L5 and 12.
 */
describe('Scorpion Catcher, cut short', () => {
    const QUEST = 'rs:scorpion_catcher';
    const VARP = 76;
    const PLAY = 600_000;
    const INVENTORY_TAB = 3;
    const STAFF_WINDOW = 332;
    const AIR = 98;
    type Tile = { x: number; y: number; level?: number };
    const BEHIND_WALL: Tile = { x: 2875, y: 9798 };
    const IN_OUTPOST: Tile = { x: 2552, y: 3569 };
    const OVER_MONASTERY: Tile = { x: 3057, y: 3487, level: 1 };
    const HOME: Record<string, [Tile, string]> = {
        A: [BEHIND_WALL, 'rs:kharid_scorpion'],
        B: [IN_OUTPOST, 'rs:kharid_scorpion:386'],
        C: [OVER_MONASTERY, 'rs:kharid_scorpion:387'],
    };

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
    const carry = (...items: string[]) => {
        hero.player.inventory.clear();
        items.forEach(item => hero.player.giveItem(item));
    };
    const puts = async (who: Player, { x, y, level = 0 }: Tile) => {
        who.teleport(new Position(x, y, level));
        await time.advance(3);
    };
    /** Beside somebody who strolls about, and has them stay there. */
    const besides = async (key: string) => {
        const npc = someone(key)!;
        npc.haltRandomMovement();
        npc.walkingQueue.clear();
        const { position, pathfinding } = npc;
        const beside = [
            [0, -1],
            [1, 0],
            [0, 1],
            [-1, 0],
        ]
            .map(([dx, dy]) => new Position(position.x + dx, position.y + dy, position.level))
            .find(tile => pathfinding.canMoveTo(position, tile))!;
        await puts(hero.player, beside);
    };
    /** Somebody of that name right beside the hero: there are four seers about the village, and `besides` has put him by one. */
    const called =
        (wanted: string) =>
        ({ name, at: { x, y } }: EntityView) =>
            name === wanted && Math.max(Math.abs(x - hero.player.position.x), Math.abs(y - hero.player.position.y)) <= 1;
    const talkToThormac = async (...choices: string[]) => {
        await besides('rs:thormac');
        await hero.clicks('Talk-to', called('Thormac'));
        return (await new Conversation(hero.channel, time).through(choices)).join(' ');
    };
    const until = async (done: () => boolean, most = 40) => {
        for (let wait = 0; wait < most && !done(); wait++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const useCage = async (channel: PlayerChannel, who: Player, key: string) => {
        await channel.openTab(INVENTORY_TAB);
        await time.advance(1);
        const scorpion = async () => (await channel.look(12)).entities.find(({ name }) => name === 'Kharid Scorpion')!;
        // It strolls: the camera is turned first until it is in the picture
        for (let turns = 0; turns < 12 && !(await channel.menuFor((await scorpion()).ref).catch(() => null)); turns++) {
            await channel.camera('left', 20);
            await time.advance(1);
        }
        await channel.click(`item:${who.inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const { ref } = await scorpion();
        const row = (await channel.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
        await channel.click(ref, row.option);
    };
    /** Clicks a talk on, picking `choices` where they are offered, until something is so; says what was shown if it never is. */
    const talksUntil = async (done: () => boolean, choices: string[]) => {
        const talk = new Conversation(hero.channel, time);
        const seen: string[] = [];
        for (let step = 0; step < 90 && !done(); step++) {
            const shown = await talk.text();
            seen.push(shown.join(' / '));
            // The player says the words of what was picked, so what goes on comes first
            const next = ['Click here to continue', ...choices].find(each => shown.includes(each));
            await (next ? talk.click(next).catch(() => time.advance(1)) : time.advance(1));
        }
        if (!done()) {
            const { position, interaction } = hero.player;
            const shown = seen.filter((each, at) => each !== seen[at - 1]).join(' >> ');
            throw new Error(
                `It never came to that at ${position.key}, ${interaction.active ? 'still on the way' : 'idle'}; shown: ${shown}`,
            );
        }
    };
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
        expect(hero.stands().held).toBe(false);
    };
    /** One of them that stands in the world. */
    const someone = (key: string) => scene.world.npcList.find(npc => npc?.exists && npc.key === key);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 760, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const skills = { hitpoints: 99, defence: 90, prayer: 31 };
        const settings = { autoRetaliateEnabled: false };
        scene.placePlayer({ at: { x: 2553, y: 3570 }, skills, settings });
        scene.placeSecondPlayer({ at: { x: 2552, y: 3569 }, skills, settings });
        const begun = await scene.begin();
        ({ time, player: other } = begun);
        hero = new Fighter(scene, time, begun.second!);
        for (const npc of scene.world.npcList.filter(each => each?.exists && each.position.y > 9000 && each.key !== 'rs:kharid_scorpion')) {
            npc.despawn();
        }
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is as it was at every stage for who logs in again',
        async () => {
            for (const progress of [0, 1, 2, 3, 'complete'] as const) {
                set(progress);
                await time.advance(1);
                const varp = (await hero.channel.varp(VARP)).value;
                expect(varp).toBe(progress === 'complete' ? 6 : progress);
                await leavesAndComesBack();
                expect([stage(), (await hero.channel.varp(VARP)).value]).toEqual([progress, varp]);
            }
        },
        PLAY,
    );

    it(
        'has every scorpion go into every cage that lacks it, and into no other',
        async () => {
            for (const [letter, [home, key]] of Object.entries(HOME)) {
                await puts(hero.player, home);
                for (const [inIt, cage] of Object.entries(CAGES)) {
                    await until(() => !!someone(key), 130);
                    carry(cage);
                    const lines = told(hero.player);
                    await useCage(hero.channel, hero.player, cage);
                    await until(() => lines.length > 0);
                    const caught = !inIt.includes(letter);
                    expect([letter, inIt, ...lines]).toEqual([
                        letter,
                        inIt,
                        caught ? 'You catch a scorpion!' : "You've already caught this scorpion",
                    ]);
                    expect(held(CAGES[caught ? [...inIt, letter].sort().join('') : inIt])).toBe(1);
                    expect(!!someone(key)).toBe(!caught);
                }
            }
        },
        PLAY * 3,
    );

    it(
        'has one of two players at one scorpion catch it',
        async () => {
            const [home, key] = HOME.B;
            await until(() => !!someone(key), 130);
            carry(CAGES['']);
            them().inventory.clear();
            them().giveItem(CAGES['']);
            await puts(hero.player, home);
            await puts(them(), { x: 2553, y: 3569 });
            await useCage(other, them(), CAGES['']);
            await useCage(hero.channel, hero.player, CAGES['']).catch(() => undefined);
            await until(() => held(CAGES.B) + held(CAGES.B, them()) > 0);
            // And whoever was the slower gets there too
            await time.advance(8);
            expect(held(CAGES.B) + held(CAGES.B, them())).toBe(1);
            expect(held(CAGES['']) + held(CAGES[''], them())).toBe(1);
            // The slower's cage is still in their hand, and would be offered to whoever is clicked next
            await leavesAndComesBack();
        },
        PLAY,
    );

    it(
        'gives the cage once, on the floor when the pack is full, and goes on for who left meanwhile',
        async () => {
            const HOW = 'So how would I go about catching them then?';
            set(0);
            await besides('rs:thormac');
            fillPack(hero.player);
            const lines = told(hero.player);
            await hero.clicks('Talk-to', called('Thormac'));
            await talksUntil(() => lines.includes('Thormac gives you a cage.'), ['What do you need assistance with?', HOW]);
            expect(atFeet(hero.player, CAGES[''])).toBe(1);
            await leavesAndComesBack();
            expect(stage()).toBe(0);

            carry(CAGES['']);
            await time.advance(1);
            const said = await talkToThormac('What do you need assistance with?', HOW, 'Ok, I will do it then');
            expect(said).toContain('Well you have the scorpion cage I gave you');
            expect([stage(), held(CAGES[''])]).toEqual([1, 1]);
        },
        PLAY,
    );

    it(
        'has a cage lost given again, but not beside one in the bank, nor into a full pack',
        async () => {
            set(3);
            fillPack(hero.player);
            await time.advance(1);
            expect(await talkToThormac("I've lost my cage.")).toContain('Then you had better free some space and come back!');
            carry();
            await time.advance(1);
            expect(await talkToThormac("I've lost my cage.")).toContain("You're almost as bad at losing things as me.");
            expect(held(CAGES[''])).toBe(1);
            carry();
            hero.player.bank.add(gameId(CAGES.ABC));
            await time.advance(1);
            expect(await talkToThormac()).toContain('Well go and fetch them then.');
            hero.player.bank.clear();
        },
        PLAY,
    );

    it(
        'has told nothing to who leaves as the seer looks into his mirror',
        async () => {
            set(1);
            carry(CAGES['']);
            await besides('rs:seer');
            const lines = told(hero.player);
            await hero.clicks('Talk-to', called('Seer'));
            await talksUntil(() => lines.length > 0, ['I need to locate some scorpions.']);
            expect(lines).toEqual(['The seer produces a small mirror']);
            await leavesAndComesBack();
            await time.advance(14);
            expect(stage()).toBe(1);
        },
        PLAY,
    );

    it(
        'has a staff cost 40,000 coins once, and nothing without them',
        async () => {
            set('complete');
            const opens = async () => {
                await besides('rs:thormac');
                await hero.clicks('Talk-to', called('Thormac'));
                await new Conversation(hero.channel, time).through(["You said you'd enchant my battlestaff for me."]);
                await until(() => hero.player.interfaceState.widgetOpen('screen', STAFF_WINDOW));
                await time.advance(1);
            };
            const press = () => hero.channel.click(`widget:${(STAFF_WINDOW << 16) | AIR}`);
            carry('rs:air_battlestaff', 'rs:air_battlestaff');
            hero.player.giveItem({ itemId: gameId('rs:coins'), amount: 39_999 });
            await opens();
            await press();
            await new Conversation(hero.channel, time).until('You need 40,000 coins to pay Thormac.');
            expect([held('rs:air_battlestaff'), held('rs:mystic_air_staff')]).toEqual([2, 0]);

            hero.player.giveItem({ itemId: gameId('rs:coins'), amount: 1 });
            await opens();
            await press();
            await press().catch(() => undefined);
            await time.advance(3);
            expect([held('rs:air_battlestaff'), held('rs:mystic_air_staff'), held('rs:coins')]).toEqual([1, 1, 0]);
        },
        PLAY,
    );
});
