import type { SkillTurn } from '@engine/action/pipe/skill-turn.action';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { bringEvent, eventOver } from '@plugins/random-events/core/events';
import type { LandscapeObject } from '@runejs/filestore';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { leaveRoom } from './util/leave-room';
import { oneByOne } from './util/one-by-one';
import { quester } from './util/quester';

/**
 * Every option, button and picture of the random events that their other scenes click only by chance or not at all, clicked with the mouse once: the
 * certers' letters, the seven snacks, the strange box's sides, the mime's eight emotes and the Matrix' four levers; and what there is to be used, talked
 * to and tried in the rooms, on the rock and on the Ent.
 */
describe('the random events, click by click', () => {
    const FIELD = new Position(3222, 3218, 0);
    const [ROCK, TREE] = [2090, 1276];
    const SMOKING_ROCK = 2119;
    const VARROCK = (192 << 16) | 12;
    const RUNES = { 'rs:law_rune': 1, 'rs:air_rune': 3, 'rs:fire_rune': 1 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;
    let q: ReturnType<typeof quester>;
    let rock: LandscapeObject;
    let tree: LandscapeObject;

    const inTheWorld = (): boolean => q.me().instance === scene.world.globalInstance;
    const until = async (done: () => boolean, ticks: number): Promise<void> => {
        await q.until(done, ticks);
        expect(done()).toBe(true);
    };
    /** Home, with nothing and nobody left of the event before. */
    const startsAnew = async (): Promise<void> => {
        await leaveRoom(q.me(), time);
        eventOver(q.me());
        q.me().interfaceState.closeAllSlots();
        q.me().inventory.clear();
        await time.advance(4);
        q.me().interfaceState.closeAllSlots();
        q.me().teleport(FIELD.copy());
        setHitpoints(q.me(), 50);
        q.me().skills.setLevel('magic', 70);
        await time.advance(3);
    };
    const comes = async (key: string, turn?: SkillTurn): Promise<void> => {
        await startsAnew();
        expect(bringEvent(q.me(), key, turn)).toBe(true);
    };
    const taken = async (key: string): Promise<void> => {
        await comes(key);
        await until(() => !inTheWorld(), 14);
        await time.advance(3);
    };
    const visitor = (prefix: string): Npc =>
        scene.world.npcList.find(npc => npc?.exists && npc.scripted && npc.key.startsWith(prefix) && npc.visibleTo(q.me()))!;
    const clicksNpc = (npc: Npc, option: string): Promise<void> => clickInView(player, time, `npc:${npc.worldIndex}`, option);
    const presses = async (window: number, child: number): Promise<void> => {
        await time.advance(1);
        await player.click(`widget:${(window << 16) | child}`);
        await time.advance(2);
    };
    const isOpen = (slot: 'screen' | 'chatbox', window: number): boolean => q.me().interfaceState.widgetOpen(slot, window);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2241 });
        scene.placePlayer({
            at: FIELD,
            skills: { hitpoints: 50, magic: 70, mining: 50, woodcutting: 50 },
            settings: { autoRetaliateEnabled: false },
        });
        rock = scene.spawnObject({ id: ROCK, at: { x: FIELD.x, y: FIELD.y + 1 } });
        tree = scene.spawnObject({ id: TREE, at: { x: FIELD.x + 1, y: FIELD.y } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
        q = quester(scene, player, time);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('hears each of the certers’ letters and each of the seven snacks', async () => {
        const { tries, judged } = oneByOne();
        for (const letter of [8, 9, 10]) {
            await tries(`the certers' ${letter}`, async () => {
                await comes('certers');
                await time.advance(3);
                const certer = ['rs:niles', 'rs:miles', 'rs:giles'].map(visitor).find(npc => npc)!;
                await clicksNpc(certer, 'Talk-to');
                await until(() => isOpen('screen', 184), 12);
                await presses(184, letter);
                expect(isOpen('screen', 184)).toBe(false);
            });
        }
        for (let snack = 1; snack <= 7; snack++) {
            await tries(`the tray's ${snack}`, async () => {
                await comes('sandwich lady');
                await time.advance(3);
                await clicksNpc(visitor('rs:sandwich_lady'), 'Talk-to');
                await talk.until('You look hungry to me.', 10);
                await talk.answer('Click here to continue');
                await until(() => isOpen('screen', 297), 4);
                await presses(297, snack);
                expect(isOpen('screen', 297)).toBe(false);
            });
        }
        judged();
    }, 600_000);

    it('hears each side of the strange box', async () => {
        const { tries, judged } = oneByOne();
        for (const side of [7, 8, 9]) {
            await tries(`side ${side}`, async () => {
                await startsAnew();
                q.give({ 'rs:strange_box': 1 });
                await time.advance(1);
                await q.clicksItem('rs:strange_box', 'Open');
                await until(() => isOpen('screen', 190), 4);
                await presses(190, side);
                expect(isOpen('screen', 190)).toBe(false);
            });
        }
        judged();
    }, 240_000);

    it('has the player do each of the mime’s eight emotes', async () => {
        const { tries, judged } = oneByOne();
        await startsAnew();
        for (const [name, emote] of [
            ['Think', 857],
            ['Cry', 860],
            ['Laugh', 861],
            ['Dance', 866],
            ['Climb Rope', 1130],
            ['Lean on air', 1129],
            ['Glass Wall', 1128],
            ['Glass Box', 1131],
        ] as const) {
            await tries(name, async () => {
                // Four of them right, by luck, and they are home: before this one, or as it is waited for
                for (let round = 0; round < 2 && !isOpen('chatbox', 188); round++) {
                    if (inTheWorld()) {
                        await taken('mime');
                        await talk.until("You need to copy the mime's performance", 8);
                        await talk.answer('Click here to continue');
                    }
                    await until(() => isOpen('chatbox', 188) || inTheWorld(), 40);
                }
                await talk.answer(name);
                const { observations } = await time.advance(2);
                expect(observations.filter(({ type }) => type === 'self.animation').map(({ id }) => Number(id))).toContain(emote);
            });
        }
        judged();
    }, 600_000);

    it('hears each of the Matrix’ four levers', async () => {
        const { tries, judged } = oneByOne();
        for (const [id, x, y] of [
            [8994, 2339, 4747],
            [8995, 2338, 4748],
            [8996, 2336, 4747],
            [8997, 2338, 4745],
        ]) {
            await tries(`lever ${id}`, async () => {
                await startsAnew();
                q.give(RUNES);
                const runes = Object.entries(RUNES).map(([key, amount]) => ({ itemId: gameId(key), amount }));
                expect(bringEvent(q.me(), 'lost and found', { work: 'spells', teleport: { runes } })).toBe(true);
                await player.openTab(6);
                await time.advance(1);
                await player.click(`widget:${VARROCK}`);
                await until(() => !inTheWorld(), 10);
                await time.advance(3);
                await clickInView(player, time, `object:${id}@${x},${y}`, 'Operate');
                // The odd one sends them on, and any other costs ten levels of Magic
                await until(() => inTheWorld() || q.me().skills.magic.level === 60, 12);
            });
        }
        judged();
    }, 400_000);

    it('answers for everything else in the rooms', async () => {
        const { tries, judged } = oneByOne();
        await tries('Sergeant Damien, asked again', async () => {
            await taken('drill demon');
            await talk.until('Move yourself private!', 8);
            await talk.answer('Click here to continue');
            await talk.until('on that mat', 8);
            await talk.answer('Click here to continue');
            await clicksNpc(visitor('rs:sergeant_damien'), 'Talk-to');
            await talk.until('on that mat', 10);
        });
        await tries('a pheasant used on the forester', async () => {
            await taken('forester');
            q.me().interfaceState.closeAllSlots();
            q.give({ 'rs:raw_pheasant': 1 });
            await time.advance(1);
            await q.uses('rs:raw_pheasant', `npc:${visitor('rs:freaky_forester').worldIndex}`);
            await until(() => q.me().interfaceState.widgetOpen('chatbox') || inTheWorld(), 12);
        });
        await tries('a suspect grabbed by hand', async () => {
            await taken('evil twin');
            q.me().jumpTo(new Position(1868, 5136, 0));
            await time.advance(3);
            await clicksNpc(visitor('rs:suspect'), 'Grab');
            await talk.until('You need to use the', 10);
        });
        for (const troll of ['rs:tilt', 'rs:flippa']) {
            await tries(`${troll} asked what to do`, async () => {
                await taken('pinball');
                await talk.until('tagging the flashing pillars.', 8);
                await talk.through([]);
                await clicksNpc(visitor(troll), 'Talk-To');
                await talk.until('what am I supposed to do here again?', 15);
            });
        }
        await tries('the maze: a plain wall, and its chest once it is open', async () => {
            await taken('maze');
            await talk.until('You need to reach the maze centre', 10);
            await talk.answer('Click here to continue');
            q.me().jumpTo(new Position(2890, 4598, 0));
            await time.advance(2);
            await clickInView(player, time, 'object:3635@2890,4599', 'Open');
            await talk.until("You've found", 10);
            await talk.answer('Click here to continue');
            await clickInView(player, time, 'object:3636@2890,4599', 'Search');
            await talk.until("Awww, it's empty!", 6);
            await talk.answer('Click here to continue');
            const { x, y } = q.me().position;
            const [wall] = (await player.look(4)).entities
                .filter(({ type, id }) => type === 'object' && id === 3626)
                .sort((a, b) => Math.hypot(a.at.x - x, a.at.y - y) - Math.hypot(b.at.x - x, b.at.y - y));
            await clickInView(player, time, wall.ref, 'Open');
            await talk.until("I can't open that!", 12);
        });
        await tries("Prison Pete's doors, and a key used on him", async () => {
            await comes('prison pete', { work: 'spells' });
            await until(() => !inTheWorld(), 14);
            await time.advance(3);
            q.me().interfaceState.closeAllSlots();
            q.me().jumpTo(new Position(2096, 4436, 0));
            await time.advance(3);
            await clickInView(player, time, 'object:10818@2096,4437', 'Open');
            await talk.until("we'll be using the exit that's over here.", 12);
            await talk.answer('Click here to continue');
            q.me().jumpTo(new Position(2089, 4429, 0));
            await time.advance(2);
            q.give({ 'rs:prison_key:6966': 1 });
            await q.uses('rs:prison_key:6966', `npc:${visitor('rs:prison_pete').worldIndex}`);
            await until(() => q.held('rs:prison_key:6966') === 0 || q.me().interfaceState.widgetOpen('chatbox'), 20);
        });
        await tries("Evil Bob's cooked fish, eaten", async () => {
            await comes('evil bob', { work: 'spells' });
            await until(() => !inTheWorld(), 14);
            await time.advance(2);
            await talk.through([]);
            q.give({ 'rs:fishlike_thing': 1 });
            await time.advance(1);
            await q.clicksItem('rs:fishlike_thing', 'Eat');
            await talk.until("You're not eating that!", 5);
            expect(q.held('rs:fishlike_thing')).toBe(1);
        });
        judged();
    }, 900_000);

    it('answers on the rock that smokes and on the Ent', async () => {
        const { tries, judged } = oneByOne();
        const smokes = async (): Promise<void> => {
            await startsAnew();
            q.give({ 'rs:bronze_pickaxe': 1 });
            expect(bringEvent(q.me(), 'smoking rock', { work: 'mining', object: rock })).toBe(true);
            await time.advance(1);
            q.me().interrupt('movement');
            await time.advance(1);
        };
        await tries('the rock prospected', async () => {
            await smokes();
            await clickInView(player, time, `object:${SMOKING_ROCK}@${rock.x},${rock.y}`, 'Prospect');
            expect(await q.told(8)).toContain('This rock contains copper.');
        });
        await tries('the rock mined', async () => {
            await time.advance(60);
            await smokes();
            await clickInView(player, time, `object:${SMOKING_ROCK}@${rock.x},${rock.y}`, 'Mine');
            expect((await q.told(5)).some(line => line.startsWith('You swing your pick'))).toBe(true);
        });
        await tries('the Ent chopped', async () => {
            await time.advance(60);
            await startsAnew();
            q.give({ 'rs:bronze_axe': 1 });
            expect(bringEvent(q.me(), 'ent', { work: 'woodcutting', object: tree })).toBe(true);
            await time.advance(1);
            q.me().interrupt('movement');
            await time.advance(2);
            await clicksNpc(visitor('rs:tree:1719'), 'Chop down');
            expect(await q.told(5)).toContain('You swing your axe at the tree.');
        });
        judged();
    }, 400_000);
});
