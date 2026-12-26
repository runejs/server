import { gameId } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { bringEvent, eventOver, eventWith } from '@plugins/random-events/core/events';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { atFeet, fillPack } from './util/full-pack';
import { leaveRoom } from './util/leave-room';

/**
 * Evil Bob's two ways with a player (plans/server/review/random-events.md, part 8): his island, with a fish from the wrong side among the
 * right ones, and the prison, with a wrong key. A full pack and a logout cost the player nothing in either.
 */
const FIELD = new Position(3222, 3218, 0);
const PORTAL = '8987@2523,4777';
const POT = '8985@2524,4779';
const NET_AT = new Position(2520, 4786, 0);
/** A spot on each side, and where one stands to fish it. */
const SIDES = [
    { spot: '8986@2527,4791', from: new Position(2527, 4790, 0), camera: [2527, 4783] },
    { spot: '8986@2543,4777', from: new Position(2542, 4777, 0), camera: [2535, 4776] },
    { spot: '8986@2525,4764', from: new Position(2525, 4765, 0), camera: [2524, 4770] },
    { spot: '8986@2510,4775', from: new Position(2511, 4775, 0), camera: [2517, 4776] },
];
const LEVER = '10817@2089,4430';
const PICTURES: Record<number, string> = {
    10749: 'rs:balloon_animal',
    10750: 'rs:balloon_animal:3120',
    10751: 'rs:balloon_animal:3121',
    10752: 'rs:balloon_animal:3122',
};

describe('ScapeRune', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const inTheWorld = (): boolean => me().instance === scene.world.globalInstance;
    const about = (key: string): Npc[] =>
        scene.world.npcList.filter(npc => npc?.exists && npc.scripted && npc.key === key && npc.instance === me().instance);
    const until = async (done: () => boolean, ticks: number): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks && !done(); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(done()).toBe(true);
        return seen;
    };
    const clickNpc = async (npc: Npc, option: string): Promise<void> => {
        const seen = (await player.look(20)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
    };
    /** Uses the first of an item in the pack on something. */
    const uses = async (key: string, ref: string): Promise<void> => {
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${me().inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const { menu } = await player.menuFor(ref);
        await player.click(ref, menu.find(({ option }) => option.startsWith('Use'))!.option);
    };
    const taken = async (key: string, cry: string): Promise<void> => {
        const forced = jest.spyOn(me(), 'forceChat');
        expect(bringEvent(me(), key, { work: 'spells' })).toBe(true);
        await until(() => !inTheWorld(), 14);
        expect(forced).toHaveBeenCalledWith(cry);
        forced.mockRestore();
        await time.advance(2);
    };
    const wentHome = (): void => {
        expect(me().position.equals(FIELD)).toBe(true);
        expect(eventWith(me())).toBeUndefined();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2219 });
        scene.placePlayer({ at: FIELD, skills: { hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
    }, 300_000);

    beforeEach(async () => {
        await leaveRoom(me(), time);
        eventOver(me());
        me().interfaceState.closeAllSlots();
        me().inventory.clear();
        await time.advance(10);
        // A level gained in the test before is shown as soon as nothing else is, and an event waits for it
        me().interfaceState.closeAllSlots();
        me().teleport(FIELD.copy());
        setHitpoints(me(), 50);
        await time.advance(2);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('is an island, until Evil Bob has had two of the fish he likes', async () => {
        fillPack(me(), { 'rs:coins': 700 });
        const jugs = held('rs:jug');
        const magic = me().skills.magic.exp;
        await taken('evil bob', 'No... what? Noooooooo!');
        const said = await talk.through([]);
        expect(said.join(' ')).toContain('I am your leader, you are but a slave!');
        // Room for a net, a fish and another cast: three jugs are put down
        for (let put = 0; put < 3; put++) {
            await player.openTab(3);
            await time.advance(1);
            await player.click(`item:${me().inventory.findIndex(gameId('rs:jug'))}`, 'Drop');
            await time.advance(2);
        }

        const bob = about('rs:evil_bob:2479')[0];
        let wasTold = false;
        /** Which side the servant's camera goes to. */
        const shown = async (): Promise<number> => {
            const moves = jest.spyOn(me().camera, 'moveTo');
            await clickNpc(about('rs:servant:2481')[0], 'Talk-to');
            // All of it once, and after that only where to look
            const pages = wasTold ? 1 : 5;
            await talk.until(wasTold ? 'Look... over t-t-there!' : "I need help, I've been kidnapped by an evil cat!", 30);
            wasTold = true;
            for (let page = 0; page < pages; page++) {
                await talk.answer('Click here to continue');
                await time.advance(1);
            }
            await until(() => moves.mock.calls.length >= 2, 3);
            const { x, y } = moves.mock.calls.at(-1)![0];
            moves.mockRestore();
            await until(() => !me().lock.has('cutscene'), 12);
            return SIDES.findIndex(({ camera }) => camera[0] === x && camera[1] === y);
        };
        const catches = async (side: number): Promise<void> => {
            const { spot, from } = SIDES[side];
            me().jumpTo(from.copy());
            await time.advance(2);
            await clickInView(player, time, `object:${spot}`, 'Net');
            if (held('rs:small_fishing_net:6209') === 0) {
                await talk.until('You need a fishing net to fish here', 6);
                me().jumpTo(NET_AT.copy());
                await time.advance(2);
                const net = (await player.look(3)).groundItems.find(({ id }) => id === gameId('rs:small_fishing_net:6209'))!;
                await clickInView(player, time, net.ref, 'Take');
                await until(() => held('rs:small_fishing_net:6209') === 1, 8);
                await catches(side);
                return;
            }
            await talk.until("it's cooked already??", 16);
            await talk.answer('Click here to continue');
        };
        const uncooks = async (caught: string, raw: string): Promise<void> => {
            me().jumpTo(new Position(2525, 4781, 0));
            await time.advance(2);
            await uses(caught, `object:${POT}`);
            await until(() => held(raw) === 1, 8);
        };
        /** What he says to it, from its first page on. */
        const feeds = async (what: string, answer: string): Promise<string> => {
            me().jumpTo(new Position(2525, 4777, 0));
            await time.advance(2);
            await uses(what, `npc:${bob.worldIndex}`);
            await talk.until(answer, 8);
            return (await talk.through([])).join(' ');
        };

        let side = await shown();
        expect(side).toBeGreaterThanOrEqual(0);
        await catches((side + 1) % 4);
        // Good for one catch
        await clickInView(player, time, `object:${SIDES[(side + 1) % 4].spot}`, 'Net');
        await talk.until("You don't know if this is a good place to go fishing.", 8);
        await talk.through([]);
        await feeds('rs:fishlike_thing:6206', 'Uncook it first!');
        await uncooks('rs:fishlike_thing:6206', 'rs:raw_fishlike_thing:6204');
        await feeds('rs:raw_fishlike_thing:6204', 'That was absolutely disgusting!');
        // Three now, for the wrong one
        for (let fish = 0; fish < 3; fish++) {
            side = await shown();
            await catches(side);
            await uncooks('rs:fishlike_thing', 'rs:raw_fishlike_thing');
            const said = await feeds('rs:raw_fishlike_thing', fish < 2 ? "that's delicious." : 'delicious...');
            expect(said).toContain(fish < 2 ? 'Now get me another one, you no good human!' : 'catnap...');
        }
        await clickInView(player, time, `object:${PORTAL}`, 'Enter');
        await until(inTheWorld, 30);
        wentHome();
        await talk.until('Did any of that really happen?', 4);
        // Taken from their spells
        expect(me().skills.magic.exp - magic).toBe(650);
        expect([held('rs:small_fishing_net:6209'), held('rs:coins')]).toEqual([0, 700]);
        expect(held('rs:jug') + atFeet(me(), 'rs:jug')).toBe(jugs);
    }, 900_000);

    it('is a prison, until three keys have fitted', async () => {
        me().giveItem({ itemId: gameId('rs:coins'), amount: 700 });
        await taken('prison pete', 'Aaaarrrrgh!');
        const pete = about('rs:prison_pete')[0];
        await clickNpc(pete, 'Talk-to');
        await talk.until('What would you like to say?', 12);
        await talk.answer('How do I get out of here?');
        expect((await talk.through([])).join(' ')).toContain("Bring me any keys you get, and I'll try them on the doors.");

        const pulls = async (first: boolean): Promise<string> => {
            await clickInView(player, time, `object:${LEVER}`, 'Pull');
            if (first) {
                await talk.until("That's right, pull it.", 20);
                await talk.answer('Click here to continue');
            }
            // Told by what the client is sent, not by the world: the packet comes some ticks after the window opens
            const shown: number[] = [];
            for (let tick = 0; tick < 25 && shown.length === 0; tick++) {
                const { observations } = await time.advance(1);
                shown.push(...observations.filter(o => o.type === 'message.SetWidgetModel').map(o => Number(o.modelId)));
            }
            return PICTURES[shown[0]];
        };
        const pops = async (kind: string): Promise<void> => {
            me().interfaceState.closeAllSlots();
            await clickNpc(about(kind)[0], 'Pop');
            await talk.until("Great, now you've got a key!", 30);
            expect(held('rs:prison_key:6966')).toBe(1);
            await time.advance(1);
            expect(about(kind)).toHaveLength({ 'rs:balloon_animal': 5, 'rs:balloon_animal:3120': 5 }[kind] ?? 4);
        };
        const returns = async (answer: string): Promise<void> => {
            await player.openTab(3);
            await time.advance(1);
            await player.click(`item:${me().inventory.findIndex(gameId('rs:prison_key:6966'))}`, 'Return');
            await talk.until("Ooh, thanks! I'll see if it's the right one...", 40);
            await talk.answer('Click here to continue');
            await talk.until(answer, 8);
            await talk.through([]);
        };

        const wrong = await pulls(true);
        await pops(Object.values(PICTURES).find(kind => kind !== wrong)!);
        await returns('that was the wrong key!');
        // Before the lever has been pulled again he has a word to say
        await clickNpc(about(wrong)[0], 'Pop');
        await talk.until("You're meant to pull the lever", 30);
        for (let right = 0; right < 3; right++) {
            await pops(await pulls(false));
            await returns(right < 2 ? 'Hooray - you got the right one!' : "YOU'RE MY FRIEND FOREVER!");
        }
        expect(pete.exists).toBe(true);
        await player.walkTo(2086, 4428);
        const seen = await until(inTheWorld, 40);
        expect(seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message))).toEqual(
            expect.arrayContaining(['You quickly escape the prison with Pete...', 'Welcome back to RuneScape.']),
        );
        wentHome();
        expect(held('rs:prison_key:6966')).toBe(0);
        // The line as the way out begins, and home after the dark
        const heard = (words: string): number =>
            seen.filter(o => o.type === 'message.ReceiveChatboxMessage' && String(o.message).startsWith(words)).at(-1)!.tick;
        expect(heard('Welcome back to RuneScape.') - heard('You quickly escape')).toBe(7);
        await talk.until('Here, have a present!', 5);
        // It is theirs as his box closes, and he goes
        const pocket = JSON.stringify(me().inventory.items);
        expect(held('rs:coins')).toBe(700);
        await talk.answer('Click here to continue');
        await talk.until('Thanks! See you around!', 3);
        expect(JSON.stringify(me().inventory.items)).not.toBe(pocket);
        expect(about('rs:prison_pete')).toEqual([]);
        await talk.through([]);
        const got = me().inventory.items.filter(item => item && item.itemId !== gameId('rs:coins'));
        expect(got.length === 1 || held('rs:coins') === 1200).toBe(true);
        expect(held('rs:coins')).toBeGreaterThanOrEqual(700);
        await time.advance(12);
        expect(scene.world.npcList.filter(npc => npc?.exists && npc.scripted && npc.key === 'rs:prison_pete')).toEqual([]);
    }, 900_000);

    it('is an island where a logout changes nothing', async () => {
        await taken('evil bob', 'No... what? Noooooooo!');
        await talk.through([]);
        me().giveItem(gameId('rs:small_fishing_net:6209'));
        me().giveItem(gameId('rs:fishlike_thing'));
        const slavery = JSON.stringify(me().savedMetadata.randomEventRoom.remembers);
        expect(slavery).toContain('shore');
        await scene.relog(time);
        await time.advance(3);
        expect((await player.look(0)).chat.map(({ text }) => text)).toContain('Welcome to ScapeRune.');
        expect([inTheWorld(), held('rs:small_fishing_net:6209'), held('rs:fishlike_thing')]).toEqual([false, 1, 1]);
        expect(JSON.stringify(me().savedMetadata.randomEventRoom.remembers)).toBe(slavery);
        await leaveRoom(me(), time);
        wentHome();
        expect([held('rs:small_fishing_net:6209'), held('rs:fishlike_thing'), me().savedMetadata.welcome]).toEqual([0, 0, undefined]);
    }, 300_000);

    it('is a prison that begins again for one who logs out', async () => {
        await taken('prison pete', 'Aaaarrrrgh!');
        me().giveItem(gameId('rs:prison_key:6966'));
        await scene.relog(time);
        await time.advance(3);
        expect(inTheWorld()).toBe(false);
        expect(about('rs:prison_pete')).toHaveLength(1);
        await leaveRoom(me(), time);
        wentHome();
        expect(held('rs:prison_key:6966')).toBe(0);
    }, 300_000);
});
