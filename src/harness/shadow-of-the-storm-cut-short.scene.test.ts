import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { hitpointsOf, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { queueHit } from '@plugins/combat/core/hits';
import { roomOf } from '@plugins/quests/shadow-of-the-storm/room';
import { PORTAL } from '@plugins/quests/shadow-of-the-storm/scenes';
import { type StormState, WORDS, stateOf, update } from '@plugins/quests/shadow-of-the-storm/stages';
import { stateOf as golemStateOf, update as updateGolem } from '@plugins/quests/the-golem/stages';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { told } from './util/told';

/**
 * Shadow of the Storm cut short: gone at every stage, in the middle of its scenes and of the fight, and from the choice at the end; the
 * demon struck last by another weapon; what is lost had again; two players in two rooms. plans/server/review/storm-should-be-so.md, L1 to L6.
 */
describe('Shadow of the Storm, cut short', () => {
    const QUEST = 'rs:shadow_of_the_storm';
    const PLAY = 900_000;
    const BLACK = 'rs:silverlight:6745';
    const SIGIL = 'rs:demonic_sigil';
    const MOULD = 'rs:demonic_sigil_mould';
    const CONTINUE = 'Click here to continue';
    const INVENTORY_TAB = 3;
    const THE_DOOR = new Position(2721, 4911, 0);
    const HEAD_OF_THE_CIRCLE = new Position(2720, 4903, 2);
    const AT_FIRST: StormState = {
        words: [3, 1, 0, 4, 2],
        kiln: 2,
        golem: 0,
        dave: 0,
        badden: 1,
        reen: 1,
        knowsRocks: true,
        knowsStorm: true,
        hasDenaths: true,
        hasTanyas: true,
    };
    const ALL_BACK: Partial<StormState> = { golem: 3, dave: 3, badden: 3, reen: 3 };

    let scene: Scene;
    let time: Lockstep;
    let other: PlayerChannel;
    let hero: Fighter;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const stage = (who = hero.player) => who.getQuest(QUEST).progress;
    const set = (progress: QuestKey, state: Partial<StormState> = {}, who = hero.player) => {
        Object.assign(who.getQuest(QUEST), { progress, complete: progress === 'complete' });
        update(who, { ...AT_FIRST, ...state });
        updateGolem(who, { clay: state.golem === 3 ? 6 : 4 });
    };
    const until = async (done: () => boolean, most = 60) => {
        for (let wait = 0; wait < most && !done(); wait++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const put = async (at: Position, who = hero.player) => {
        // The scroll of the end, or what else is open, stands before all there is to click
        who.interfaceState.closeAllSlots();
        // Within the room it is no way out of it; to the floor below it is
        who.teleport(at.copy(), true, at.level === HEAD_OF_THE_CIRCLE.level);
        await time.advance(3);
    };
    const theDoor = ({ type, id, name, options }: EntityView) =>
        type === 'object' && (id === 6310 || /door|portal/i.test(name ?? '')) && options.includes('Enter');
    const goesIn = async (who: Fighter | null = hero) => {
        await put(THE_DOOR, who?.player ?? them());
        await hero.clicks('Enter', theDoor);
        await until(() => !!roomOf(hero.player));
        await time.advance(2);
    };
    const called =
        (name: string) =>
        ({ type, name: named }: EntityView) =>
            type === 'npc' && named === name;
    const gives = (...keys: string[]) => keys.forEach(key => hero.player.giveItem({ itemId: gameId(key), amount: 1 }));
    const arms = async (key = BLACK) => {
        hero.player.inventory.clear();
        gives(key, SIGIL);
        await hero.channel.openTab(INVENTORY_TAB);
        await time.advance(1);
        await hero.channel.click(`item:${hero.player.inventory.findIndex(gameId(key))}`, 'Wield');
        await time.advance(2);
    };
    /** Clicks a talk on, picking the first of `choices` that is offered and not picked yet, until something is so. */
    const talksUntil = async (done: () => boolean, choices: string[] = []) => {
        const talk = new Conversation(hero.channel, time);
        const left = [...choices];
        for (let step = 0; step < 220 && !done(); step++) {
            const shown = await talk.text();
            const next = shown.includes(CONTINUE) ? CONTINUE : left.find(each => shown.includes(each));
            const isClicked =
                !!next &&
                (await talk.click(next).then(
                    () => true,
                    () => false,
                ));
            await time.advance(1);
            if (!isClicked || next === CONTINUE) {
                continue;
            }
            left.splice(left.indexOf(next), 1);
            // Five menus of the same words follow one another: the next word is for the next of them
            for (let wait = 0; wait < 4 && !done() && (await talk.text()).join() === shown.join(); wait++) {
                await time.advance(1);
            }
        }
        expect(done()).toBe(true);
    };
    const callsDemon = async () => {
        await put(HEAD_OF_THE_CIRCLE);
        await hero.channel.openTab(INVENTORY_TAB);
        await time.advance(1);
        await hero.channel.click(`item:${hero.player.inventory.findIndex(gameId(SIGIL))}`, 'Chant');
        await talksUntil(
            () => !!roomOf(hero.player)?.demon && !hero.stands().held && hero.stands().foes.length > 0,
            AT_FIRST.words.map(place => WORDS[place]),
        );
        expect(stage()).toBe(120);
    };
    const demon = () => roomOf(hero.player)!.demon!;
    /** Strikes at him, and again whenever he has pulled the player to him, which ends what they were at. */
    const fightsUntil = async (done: () => boolean) => {
        for (let tries = 0; tries < 12 && !done(); tries++) {
            await hero.clicks('Attack', called('Agrith Naar')).catch(() => time.advance(1));
            for (let tick = 0; tick < 12 && !done(); tick++) {
                hero.heal();
                await time.advance(1);
            }
        }
        expect(done()).toBe(true);
    };
    /** By the portal, between two of his pulls: "it's possible, however, if you run to the portal" (tip.it, 22 September 2006). */
    const slipsOut = async () => {
        for (let tries = 0; tries < 20 && roomOf(hero.player); tries++) {
            await put(new Position(2720, 4885, 2));
            const ref = `object:${PORTAL.id}@${PORTAL.at.x},${PORTAL.at.y}`;
            await hero.channel.click(ref, 'Enter').catch(() => hero.channel.camera('left', 40));
            await time.advance(3);
        }
        expect(roomOf(hero.player)).toBeUndefined();
    };
    const names = () =>
        roomOf(hero.player)!
            .everybody.map(([name]) => name)
            .sort();

    beforeAll(async () => {
        scene = await Scene.create({ seed: 602, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const skills = { hitpoints: 99, attack: 99, strength: 99, defence: 99, crafting: 40, magic: 60 };
        const quests = { 'rs:the_golem': 'complete', 'rs:demon_slayer': 'complete' } as const;
        const settings = { autoRetaliateEnabled: false };
        const at = { x: THE_DOOR.x, y: THE_DOOR.y, level: 0 };
        scene.placePlayer({ at: { ...at, y: 4909 }, skills, quests, settings });
        scene.placeSecondPlayer({ at, skills, quests, settings });
        const begun = await scene.begin();
        ({ time, player: other } = begun);
        hero = new Fighter(scene, time, begun.second!);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is not offered to who lacks Demon Slayer, The Golem or a Crafting of 30',
        async () => {
            const { player } = hero;
            const asks = async (offered = false): Promise<string> => {
                await put(new Position(3271, 3159, 0));
                const reen = scene.world.npcList.find(npc => npc?.exists && npc.key === 'rs:unnamed_2897')!;
                reen.haltRandomMovement();
                await put(new Position(reen.position.x, reen.position.y - 1, 0));
                const lines = told(player);
                await hero.clicks('Talk-to', called('Father Reen'));
                const talk = (
                    await new Conversation(hero.channel, time).through(offered ? ["I'll let you know if I see him."] : [], 60)
                ).join(' ');
                return `${talk} ${lines.join(' ')}`;
            };
            const without = (quest: 'rs:the_golem' | 'rs:demon_slayer') => (is: boolean) =>
                Object.assign(player.getQuest(quest), { progress: is ? 0 : 'complete', complete: !is });
            const lacks: [string, (is: boolean) => unknown][] = [
                ['I can see you have many mighty adventures ahead of you.', without('rs:demon_slayer')],
                ['when they do, we might need your help!', without('rs:the_golem')],
                ['You need a Crafting level of 30 to begin Shadow of the Storm.', is => player.skills.setLevel('crafting', is ? 29 : 40)],
            ];
            set(0);
            for (const [words, lacking] of lacks) {
                lacking(true);
                const heard = await asks();
                expect(heard).toContain(words);
                expect(stage()).toBe(0);
                lacking(false);
            }
            expect(await asks(true)).toContain("I'll let you know if I see");
        },
        PLAY,
    );

    it(
        'is as it was at every stage for who logs in again, but for the demon, who has gone home',
        async () => {
            for (const progress of [0, 10, 20, 30, 40, 50, 60, 70, 80, 100, 110, 120, 124, 'complete'] as const) {
                set(progress, ALL_BACK);
                await hero.isTakenOut();
                await hero.comesBack();
                const now = progress === 120 ? 110 : progress;
                expect(stage()).toBe(now);
                expect((await hero.channel.varp(602)).value & 127).toBe(now === 'complete' ? 125 : now);
                expect(stateOf(hero.player)).toEqual({ ...AT_FIRST, ...ALL_BACK });
            }
        },
        PLAY,
    );

    it(
        'has whoever leaves as Dave takes them in find Denath there again, with everything still to be said',
        async () => {
            set(20, { words: [], reen: 0 });
            hero.player.inventory.clear();
            gives(BLACK);
            for (const [slot, key] of [
                [0, 'rs:black_wizard_hat'],
                [4, 'rs:black_robe'],
            ] as const) {
                hero.player.equipment.set(slot, { itemId: gameId(key), amount: 1 });
            }
            await put(new Position(2721, 4908, 0));
            await hero.clicks('Talk-to', called('Evil Dave'));
            await talksUntil(() => hero.player.lock.has('cutscene'), ['I want to join your group.', "I'm evil!"]);
            await time.advance(10);
            await hero.isTakenOut();
            await hero.comesBack();
            expect(hero.stands()).toMatchObject({ x: THE_DOOR.x, y: THE_DOOR.y, level: 0, shared: true, held: false });
            expect([stage(), stateOf(hero.player).reen]).toEqual([30, 1]);
            await goesIn();
            expect(names()).toEqual(['denath', 'eric', 'jennifer', 'matthew', 'patrick', 'tanya']);
            await put(new Position(2720, 4907, 2));
            await hero.clicks('Talk-to', called('Denath'));
            await talksUntil(() => stage() === 40, ['What do I have to do?']);
            expect(stateOf(hero.player).words).toHaveLength(5);
        },
        PLAY,
    );

    it(
        'pulls whoever keeps away back to his side, and is whole again when another weapon strikes last',
        async () => {
            set(110, ALL_BACK);
            await arms();
            await goesIn();
            expect(names()).toEqual(['badden', 'dave', 'golem', 'jennifer', 'matthew', 'patrick', 'reen']);
            await put(new Position(HEAD_OF_THE_CIRCLE.x, HEAD_OF_THE_CIRCLE.y - 2, HEAD_OF_THE_CIRCLE.level));
            await hero.channel.openTab(INVENTORY_TAB);
            await time.advance(1);
            await hero.channel.click(`item:${hero.player.inventory.findIndex(gameId(SIGIL))}`, 'Chant');
            await time.advance(2);
            expect(await new Conversation(hero.channel, time).text()).toContain('You should take your place in the circle first.');
            await callsDemon();
            const graphics: number[] = [];
            const plays = hero.player.playGraphics.bind(hero.player);
            hero.player.playGraphics = graphic => {
                graphics.push(typeof graphic === 'object' ? graphic.id : graphic);
                plays(graphic);
            };
            await put(new Position(2720, 4912, 2));
            await until(() => graphics.includes(409), 30);
            const near = Math.max(
                Math.abs(hero.player.position.x - demon().position.x),
                Math.abs(hero.player.position.y - demon().position.y),
            );
            expect(near).toBeLessThanOrEqual(3);

            hero.player.equipment.set(3, { itemId: gameId('rs:rune_scimitar'), amount: 1 });
            setHitpoints(demon(), 1);
            await fightsUntil(() => hitpointsOf(demon()) === maxHitpointsOf(demon()));
            expect([stage(), demon().exists]).toEqual([120, true]);
        },
        PLAY,
    );

    it(
        'has the demon gone for whoever leaves the fight, however they leave it, and the ritual to be said once more',
        async () => {
            const ways: Record<string, () => Promise<void>> = {
                'by the portal': slipsOut,
                'by a spell': () => hero.teleports(),
                'by death': () => hero.dies(),
                'out of the world': async () => {
                    await hero.isTakenOut();
                    await hero.comesBack();
                },
            };
            for (const [way, leaves] of Object.entries(ways)) {
                set(110, ALL_BACK);
                await arms();
                await goesIn();
                await callsDemon();
                const { exists } = demon();
                await leaves();
                expect({ way, exists, stage: stage(), room: !!roomOf(hero.player), held: hero.stands().held }).toEqual({
                    way,
                    exists: true,
                    stage: 110,
                    room: false,
                    held: false,
                });
                hero.heal();
            }
        },
        PLAY,
    );

    it(
        'asks for the skill again of whoever left the choice, and gives what was picked once',
        async () => {
            set(110, ALL_BACK);
            await arms();
            await goesIn();
            await callsDemon();
            setHitpoints(demon(), 1);
            await fightsUntil(() => stage() === 124);
            expect(hero.player.equipment.has('rs:darklight')).toBe(true);
            await hero.isTakenOut();
            await hero.comesBack();
            expect([stage(), stateOf(hero.player).skill]).toEqual([124, undefined]);
            // The golem went home as the demon fell, and is there (The Golem's varbit 348)
            expect(golemStateOf(hero.player).clay).toBe(4);
            // And speaks as after his own quest, no more of the storm
            const golem = scene.world.npcList.find(npc => npc?.exists && npc.key === 'rs:unnamed_1907')!;
            golem.haltRandomMovement();
            await put(new Position(golem.position.x, golem.position.y - 1, 0));
            await hero.clicks('Talk-to', ({ type, name }) => type === 'npc' && /clay golem/i.test(name ?? ''));
            const spoken = (await new Conversation(hero.channel, time).through([], 40)).join(' ');
            expect(spoken).toContain('A golem can have no greater satisfaction than knowing that its task is complete.');
            const before = hero.player.skills.ranged.exp;
            await goesIn();
            await talksUntil(() => stage() === 'complete', ['--- More ---', '* Ranged *']);
            expect(hero.player.skills.ranged.exp - before).toBe(10_000);
            await hero.isTakenOut();
            await hero.comesBack();
            expect(golemStateOf(hero.player).clay).toBe(4);
            expect(hero.player.equipment.has('rs:darklight')).toBe(true);
        },
        PLAY,
    );

    it(
        'asks for the skill though the demon strikes in the very turn he falls in',
        async () => {
            set(110, ALL_BACK);
            await arms();
            await goesIn();
            await callsDemon();
            const falling = demon();
            // His blow is on its way as he falls, and lands in the player's turn, which comes after his
            queueHit(falling, { source: hero.player, damage: maxHitpointsOf(falling), kind: 'hit', combatType: 'melee', delay: 1 });
            queueHit(hero.player, { source: falling, damage: 0, kind: 'miss', combatType: 'melee', delay: 1 });
            // Both by the world's clock: each actor has another of its own
            const sword: number[] = [];
            const boxes: number[] = [];
            const { interfaceState } = hero.player;
            const opens = interfaceState.openWidget.bind(interfaceState);
            interfaceState.openWidget = (...args: Parameters<typeof opens>) => {
                boxes.push(scene.world.currentTick);
                return opens(...args);
            };
            const wears = hero.player.equipment.set.bind(hero.player.equipment);
            hero.player.equipment.set = (...args: Parameters<typeof wears>) => {
                sword.push(scene.world.currentTick);
                return wears(...args);
            };
            await fightsUntil(() => stage() === 124);
            // The box in the tick of the blow (572 t1419, 3333 t2490), and still there after it
            expect(boxes).toContain(sword[0]);
            await time.advance(1);
            expect(hero.player.interfaceState.widgetOpen('chatbox')).toBeTruthy();
            await talksUntil(() => stage() === 'complete', ['--- More ---', '* Ranged *']);
        },
        PLAY,
    );

    it(
        'lets go at the menu of words whoever would leave, and holds them while one is said',
        async () => {
            set(80);
            await goesIn();
            hero.player.inventory.clear();
            hero.player.giveItem(SIGIL);
            const { player } = hero;
            const atMenu = () => !!player.interfaceState.widgetOpen('chatbox') && !player.lock.has('cutscene');
            const chants = async () => {
                await put(new Position(2718, 4902, 2));
                await hero.channel.openTab(3);
                await time.advance(1);
                await hero.channel.click(`item:${player.inventory.findIndex(gameId(SIGIL))}`, 'Chant');
                await until(atMenu);
            };
            await chants();
            expect(player.lock.logoutRefusal()).toBeNull();
            const talk = new Conversation(hero.channel, time);
            await talk.until('Caldar');
            await talk.answer('Caldar');
            await until(() => player.lock.has('cutscene'), 4);
            expect(player.lock.logoutRefusal()).not.toBeNull();
            await until(atMenu, 6);
            // Away from it: broken off, and to be begun again
            player.interfaceState.closeAllSlots();
            await time.advance(4);
            expect([player.lock.locked, player.camera.active, stage()]).toEqual([false, false, 80]);
            await chants();
            player.interfaceState.closeAllSlots();
            await time.advance(2);
        },
        PLAY,
    );

    it(
        'lays the sigils there again that were left, and has Jennifer give another mould to who has lost it',
        async () => {
            set(100, { dave: 3, hasDenaths: false, hasTanyas: false });
            hero.player.inventory.clear();
            await goesIn();
            const lies = async () => (await hero.channel.look(20)).groundItems.filter(({ id }) => id === gameId(SIGIL)).length;
            await put(new Position(2720, 4897, 2));
            expect(await lies()).toBe(1);
            await put(new Position(2720, 4899, 2));
            await hero.clicks('Talk-to', called('Jennifer'));
            await talksUntil(() => hero.player.inventory.has(gameId(MOULD)), ['Do you have the demonic sigil mould?']);
            await put(THE_DOOR);
            await time.advance(3);
            expect(await lies()).toBe(1);
        },
        PLAY,
    );

    it(
        'has Denath tell the words again to who has forgotten them, once the ritual is called',
        async () => {
            set(80);
            await goesIn();
            await put(new Position(2720, 4902, 2));
            const heard: string[] = [];
            const talk = new Conversation(hero.channel, time);
            await hero.clicks('Talk-to', called('Denath'));
            const isTold = () => heard.some(line => line.includes('Ignoramus!'));
            for (let step = 0; step < 40 && !isTold(); step++) {
                const shown = await talk.text();
                heard.push(shown.join(' '));
                // The answer is said aloud as well, once it is taken: a box that goes on is clicked on
                const next = [CONTINUE, 'I forgot the incantation.'].find(each => shown.includes(each));
                if (next && !isTold()) {
                    await talk.click(next).catch(() => undefined);
                }
                await time.advance(1);
            }
            const all = heard.join(' ');
            expect(all).toContain('Get to your place in the circle, fool!');
            const taught = [...AT_FIRST.words].reverse().map(place => WORDS[place]);
            expect(all.replace(/\s+/g, ' ')).toContain(taught.join(' '));
            expect(stage()).toBe(80);
            hero.player.interfaceState.closeAllSlots();
        },
        PLAY,
    );

    it(
        'has Jennifer give a mould to who is called to the first ritual without a sigil, and none to who has one',
        async () => {
            const asked = 'Do you have the demonic sigil mould?';
            set(80);
            hero.player.inventory.clear();
            await goesIn();
            await put(new Position(2720, 4899, 2));
            await hero.clicks('Talk-to', called('Jennifer'));
            await talksUntil(() => hero.player.inventory.has(gameId(MOULD)), [asked]);
            expect(stage()).toBe(80);
            hero.player.inventory.clear();
            hero.player.giveItem(gameId(SIGIL));
            await put(new Position(2720, 4899, 2));
            await hero.clicks('Talk-to', called('Jennifer'));
            const heard = await new Conversation(hero.channel, time).through([]);
            expect(heard.join(' ')).toContain('your place in the circle');
            expect(heard).not.toContain(asked);
            expect(hero.player.inventory.has(gameId(MOULD))).toBe(false);
        },
        PLAY,
    );

    it(
        'has two players in rooms of their own at once, neither seeing who is in the other',
        async () => {
            set(40);
            set(110, ALL_BACK, them());
            await goesIn();
            them().teleport(THE_DOOR.copy());
            await time.advance(3);
            const door = (await other.look(12)).entities.find(theDoor)!;
            await other.click(door.ref, 'Enter');
            await until(() => !!roomOf(them()));
            await time.advance(3);
            const seen = async (channel: PlayerChannel) => (await channel.look(30)).entities.filter(({ type }) => type === 'player').length;
            expect([await seen(hero.channel), await seen(other)]).toEqual([0, 0]);
            expect(roomOf(them())!.has('denath')).toBe(false);
            expect(names()).toContain('denath');
        },
        PLAY,
    );
});
