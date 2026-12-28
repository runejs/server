import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { WINDOW } from '@plugins/quests/dwarf-cannon/repair';
import {
    LOLLK,
    MOULD,
    NOTES,
    QUEST_ID,
    RAILING,
    RAILINGS,
    REMAINS,
    Stage,
    TOOLKIT,
    allAreMended,
    isMended,
    mends,
    stageOf,
} from '@plugins/quests/dwarf-cannon/stages';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';

/**
 * Dwarf Cannon cut short: gone at every stage, under the hammer, in Lollk's thanks and before the open works; everything lost and had again; a pack
 * without room; two at one crate; and what is shut to whoever has not been sent. plans/server/review/dwarf-cannon-should-be-so.md.
 */
describe('Dwarf Cannon, cut short', () => {
    const PLAY = 900_000;
    const CONTINUE = 'Click here to continue';
    const LAWGOF = 'Captain Lawgof';
    const BY_LAWGOF = new Position(2570, 3461, 0);
    const BY_RAILING = new Position(2563, 3458, 0);
    const UNDER_TOP = new Position(2571, 3443, 1);
    const ON_TOP = new Position(2568, 3444, 2);
    const BY_CRATE = new Position(2570, 9850, 0);
    const BY_CANNON = new Position(2563, 3460, 0);
    const BEFORE_DOOR = new Position(3016, 3453, 0);
    const BY_NULODION = new Position(3012, 3452, 0);

    let scene: Scene;
    let time: Lockstep;
    let friend: PlayerChannel;
    let hero: Fighter;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const stage = () => stageOf(hero.player);
    const held = (key: string) => hero.player.inventory.amount(gameId(key));
    const set = (progress: QuestKey, who = hero.player) => {
        Object.assign(who.getQuest(QUEST_ID), { progress, complete: progress === 'complete', metadata: {} });
        who.sendQuestVarps(QUEST_ID);
    };
    const carries = (...keys: string[]) => {
        hero.player.inventory.clear();
        keys.forEach(key => hero.player.giveItem({ itemId: gameId(key), amount: 1 }));
    };
    const until = async (done: () => boolean, most = 60) => {
        for (let wait = 0; wait < most && !done(); wait++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const put = async (at: Position, who = hero.player) => {
        who.interfaceState.closeAllSlots();
        who.teleport(at.copy());
        await time.advance(2);
    };
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
        expect(hero.stands().held).toBe(false);
    };
    const isNamed =
        (name: string) =>
        (entity: EntityView): boolean =>
            entity.name === name;
    const isAt =
        ([x, y]: readonly [number, number], name: string) =>
        (entity: EntityView): boolean =>
            entity.type === 'object' && entity.name === name && entity.at.x === x && entity.at.y === y;
    const told = (who: Player): string[] => {
        const lines: string[] = [];
        const { sendMessage } = who;
        who.sendMessage = ((line: string, ...rest: []) => {
            lines.push(String(line));
            return sendMessage.call(who, line, ...rest);
        }) as never;
        return lines;
    };
    const box = async (): Promise<string> => (await new Conversation(hero.channel, time).text()).join(' ');
    /** Clicks somebody or something, and reads on until the box says this; what every box said on the way. */
    const reads = async (option: string, whom: (entity: EntityView) => boolean, last: string, choices: string[] = []): Promise<string> => {
        await hero.clicks(option, whom);
        const talk = new Conversation(hero.channel, time);
        const left = [...choices];
        const heard: string[] = [];
        for (let step = 0; step < 160 && !(await box()).includes(last); step++) {
            const shown = await talk.text();
            heard.push(shown.join(' '));
            const choice = left.find(line => shown.includes(line) && !shown.includes(CONTINUE));
            if (choice) {
                left.splice(left.indexOf(choice), 1);
            }
            await talk.click(choice ?? CONTINUE).catch(() => time.advance(1));
        }
        expect(await box()).toContain(last);
        return [...heard, await box()].join(' / ');
    };
    const readsOut = async () => {
        await new Conversation(hero.channel, time).click(CONTINUE).catch(() => undefined);
        await time.advance(2);
    };
    const lollks = () => scene.world.findNpcsByKey(LOLLK).filter(({ exists }) => exists);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 123, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const skills = { attack: 80, strength: 80, defence: 80, hitpoints: 80, crafting: 99 };
        const settings = { autoRetaliateEnabled: false };
        scene.placePlayer({ at: { x: 2569, y: 3461 }, skills, settings });
        scene.placeSecondPlayer({ at: { x: BY_LAWGOF.x, y: BY_LAWGOF.y }, skills, settings });
        const begun = await scene.begin();
        ({ time, player: friend } = begun);
        hero = new Fighter(scene, time, begun.second!);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is as it was at every stage for who logs in again, each railing too',
        async () => {
            const look = async () => [stage(), (await hero.channel.varp(0)).value, (await hero.channel.varp(1)).value & 0b11111100000];
            for (let progress = 0; progress <= Stage.hasNotes; progress++) {
                set(progress);
                if (progress === Stage.fixesRailings) {
                    mends(hero.player, RAILINGS[1]);
                    mends(hero.player, RAILINGS[5]);
                }
                await time.advance(1);
                const before = await look();
                await leavesAndComesBack();
                expect(await look()).toEqual(before);
                expect(before.slice(0, 2)).toEqual([progress, progress]);
                if (progress === Stage.fixesRailings) {
                    expect(before[2]).toBe(0b10001000000);
                    expect(RAILINGS.map(railing => isMended(hero.player, railing))).toEqual([false, true, false, false, false, true]);
                }
            }
        },
        PLAY,
    );

    it(
        'opens neither the trap door of the tower nor Nulodion’s door to who has not been sent',
        async () => {
            set(Stage.notStarted);
            const lines = told(hero.player);
            await put(UNDER_TOP);
            await hero.clicks('Climb-up', isAt([2570, 3443], 'Ladder'));
            await until(() => lines.includes('but the trap door will not open.'));
            expect(hero.player.position.level).toBe(1);
            for (const [progress, isLocked] of [
                [Stage.mendedCannon, true],
                [Stage.seeksNulodion, false],
            ] as const) {
                set(progress);
                await put(BEFORE_DOOR);
                lines.splice(0);
                await hero.clicks('Open', isAt([3015, 3453], 'Door'));
                await time.advance(5);
                expect([lines.includes('The door is locked.'), hero.player.position.x < 3015]).toEqual([isLocked, !isLocked]);
            }
            // And out again for anybody
            set(Stage.notStarted);
            await put(BY_NULODION);
            await hero.clicks('Open', isAt([3015, 3453], 'Door'));
            await until(() => hero.player.position.x >= 3015, 20);
        },
        PLAY,
    );

    it(
        'gives the railings under a pack without room, and one more to who has none left',
        async () => {
            set(Stage.notStarted);
            fillPack(hero.player);
            await put(BY_LAWGOF);
            await reads('Talk-to', isNamed(LAWGOF), 'Yes Sir, Captain!', ["Sure, I'd be honoured to join."]);
            await readsOut();
            expect([stage(), atFeet(hero.player, RAILING) > 0]).toEqual([Stage.fixesRailings, true]);
            await put(new Position(BY_LAWGOF.x + 2, BY_LAWGOF.y, 0));
            await reads('Talk-to', isNamed(LAWGOF), "There's no room in your backpack");
            carries();
            await readsOut();
            await reads('Talk-to', isNamed(LAWGOF), "That's okay, we've got plenty, here you go.");
            await readsOut();
            expect(held(RAILING)).toBe(1);
        },
        PLAY,
    );

    it(
        'mends nothing for who leaves under the hammer, without a hammer or without a railing',
        async () => {
            set(Stage.fixesRailings);
            const railing = isAt([2563, 3457], 'Railing');
            const lines = told(hero.player);
            carries(RAILING);
            await put(BY_RAILING);
            await reads('Inspect', railing, 'This railing is broken');
            await readsOut();
            expect(lines).toContain('You will need a hammer to fix the railings.');
            carries('rs:hammer');
            await reads('Inspect', railing, 'Lawgof should have some spare ones.');
            await readsOut();

            carries('rs:hammer', RAILING);
            await reads('Inspect', railing, 'This railing is broken');
            await new Conversation(hero.channel, time).click(CONTINUE);
            await time.advance(2);
            await leavesAndComesBack();
            await time.advance(6);
            expect([held(RAILING), allAreMended(hero.player), isMended(hero.player, 15593)]).toEqual([1, false, false]);
        },
        PLAY,
    );

    it(
        'has the remains, the toolkit, the notes and the mould to be had again, and drops nothing into thin air',
        async () => {
            set(Stage.hasBeenUp);
            fillPack(hero.player);
            await put(ON_TOP);
            await reads('Take', isNamed('Dwarf remains'), 'I had better take these remains.');
            await readsOut();
            expect(atFeet(hero.player, REMAINS)).toBe(1);
            carries();
            await put(BY_LAWGOF);
            await reads('Talk-to', isNamed(LAWGOF), "Of course, I'll do what I can.");
            expect(stage()).toBe(Stage.hasBeenUp);

            set(Stage.freedLollk);
            fillPack(hero.player);
            await put(BY_LAWGOF);
            await reads('Talk-to', isNamed(LAWGOF), "You don't have room to take this", ["Okay, I'll see what I can do."]);
            expect(stage()).toBe(Stage.freedLollk);
            set(Stage.hasToolkit);
            await put(BY_LAWGOF);
            await reads('Talk-to', isNamed(LAWGOF), "you'll have to free up some space in your backpack first.");
            carries();
            await put(BY_LAWGOF);
            await reads('Talk-to', isNamed(LAWGOF), 'That was silly... never mind, here you go.');
            await readsOut();
            expect(held(TOOLKIT)).toBe(1);

            set(Stage.seeksNulodion);
            fillPack(hero.player);
            await put(BY_NULODION);
            await reads('Talk-to', isNamed('Nulodion'), "You can't take these things unless you free up some space");
            expect([stage(), held(NOTES), held(MOULD)]).toEqual([Stage.seeksNulodion, 0, 0]);
            set(Stage.hasNotes);
            carries();
            for (const [last, key] of [
                ['Here, take these...', NOTES],
                ['Deary me, you are trouble. Here, take this one.', MOULD],
            ]) {
                await put(BY_NULODION);
                await reads('Talk-to', isNamed('Nulodion'), last);
                await readsOut();
                expect(held(key)).toBe(1);
            }
            // The one page of the notes, as a book
            carries(NOTES);
            await hero.channel.openTab(3);
            await time.advance(1);
            const [{ ref }] = (await hero.channel.look(0)).inventory.filter(({ id }) => id === gameId(NOTES));
            await hero.channel.click(ref, 'Read');
            await time.advance(2);
            const open = Object.values((await hero.channel.interfaces()).widgets).flat();
            expect(open.map(widget => widget?.text ?? '').join(' ')).toContain('Ammo for the Dwarf Multi');
            await hero.channel.screenshot('.harness/dwarf-cannon-notes.png');
            // With one of the two the Captain is not served
            carries(MOULD);
            await put(BY_LAWGOF);
            await reads('Talk-to', isNamed(LAWGOF), 'Oh, okay then.');
            expect([stage(), held(MOULD)]).toEqual([Stage.hasNotes, 1]);
        },
        PLAY,
    );

    it(
        'frees Lollk for each of two at one crate, and again for who left in the midst of his thanks',
        async () => {
            set(Stage.seeksLollk);
            set(Stage.seeksLollk, them());
            // The hero on the very tile he comes out on, whence the crate can be searched as well
            await put(new Position(2571, 9851, 0));
            await put(BY_CRATE, them());
            // And a goblin on the last tile beside them that is no wall
            const goblin = await scene.world.spawnNpc('rs:goblin_with_spear', new Position(2570, 9852, 0), 'SOUTH', 0, null, {
                respawn: false,
            });
            const crate = isAt([2571, 9850], 'Crate');
            const theirs = (await friend.look(8)).entities.find(crate)!;
            await hero.clicks('Search', crate);
            await clickInView(friend, time, theirs.ref, 'Search');
            await until(() => lollks().length === 2, 30);
            // The client draws one figure a tile: everybody has one of their own, and is seen by both
            const stand = [...lollks(), hero.player, them()].map(({ position: { x, y } }) => `${x},${y}`);
            expect(new Set(stand).size).toBe(stand.length);
            await time.advance(1);
            for (const client of [hero.channel, friend]) {
                const { entities, self } = await client.look(8);
                const seen = entities.filter(isNamed('Lollk'));
                expect(seen).toHaveLength(2);
                expect(seen.filter(({ at }) => at.x === self.position.x && at.y === self.position.y)).toEqual([]);
            }
            goblin.despawn();
            await leavesAndComesBack();
            expect(stage()).toBe(Stage.seeksLollk);
            await until(() => lollks().length <= 1, 10);

            await put(BY_CRATE);
            await reads('Search', crate, 'Thanks again, brave adventurer.');
            await readsOut();
            expect(stage()).toBe(Stage.freedLollk);
            them().interfaceState.closeAllSlots();
            await until(() => lollks().length === 0, 140);
            expect(stageOf(them())).toBe(Stage.seeksLollk);
        },
        PLAY,
    );

    it(
        'has the works as they were made when the window was shut on them, and the cannon mended for who leaves as the gear turns',
        async () => {
            set(Stage.hasToolkit);
            carries(TOOLKIT);
            await put(BY_CANNON);
            const opens = async () => {
                const kit = (await hero.channel.look(0)).inventory.find(({ id }) => id === gameId(TOOLKIT))!;
                await hero.channel.click(kit.ref, 'Use');
                await hero.clicks('Use', isNamed('Broken multicannon'));
                await until(() => !!hero.player.interfaceState.findWidget(WINDOW.widgetId), 12);
            };
            const presses = async (...buttons: number[]) => {
                for (const button of buttons) {
                    await hero.channel.click(`widget:${(WINDOW.widgetId << 16) | button}`);
                    await time.advance(1);
                }
            };
            const [wrench, pliers, hook] = WINDOW.tools;
            const { safety, spring, gear } = WINDOW.parts;
            const works = async () => (await hero.channel.varp(1)).value & 31;
            await hero.channel.openTab(3);
            await opens();
            await presses(pliers, safety);
            hero.player.interfaceState.closeAllSlots();
            await time.advance(1);
            await opens();
            expect(await works()).toBe(0b01000);
            await presses(pliers, safety, hook, spring, wrench, gear);
            expect(stage()).toBe(Stage.mendedCannon);
            await leavesAndComesBack();
            expect([stage(), (await hero.channel.varp(0)).value]).toEqual([Stage.mendedCannon, 8]);
        },
        PLAY,
    );

    it(
        'has the quest as it was for who walks off before the Captain is through',
        async () => {
            set(Stage.hasNotes);
            carries(MOULD, NOTES);
            await put(BY_LAWGOF);
            await reads('Talk-to', isNamed(LAWGOF), 'You could give me a cannon...');
            hero.player.interfaceState.closeAllSlots();
            await time.advance(2);
            expect([stage(), held(MOULD), held(NOTES)]).toEqual([Stage.hasNotes, 1, 1]);
        },
        PLAY,
    );
});
