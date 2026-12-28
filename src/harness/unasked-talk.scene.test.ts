import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { LOST_ON_KARAMJA, lostOnKaramja } from '@plugins/npcs/talk/citizens';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/**
 * People who stood in the world and said nothing to Talk-to, and nothing asked why (clicks:check does now): each spoken to by a click, most
 * of them called to the player's side one at a time, the market of Zanaris where it is.
 */
describe('those nobody had asked', () => {
    const [SHOP] = [300];
    const BESIDE = new Position(3224, 3218, 0);

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let conversation: Conversation;
    let npc: Npc;
    const chat: string[] = [];
    const self = () => scene.world.findPlayer(scene.username)!;
    const has = (key: string): number => self().inventory.amount(gameId(key));
    const ticks = async (count: number): Promise<void> => void (await time.advance(count));

    const call = async (key: string): Promise<void> => {
        self().interfaceState.closeAllSlots();
        npc = await scene.world.spawnNpc(key, BESIDE, 'WEST', 0, null, { respawn: false });
        await ticks(2);
        await clickInView(player, time, `npc:${npc.worldIndex}`, 'Talk-to');
    };
    const talk = async (key: string, ...choices: string[]): Promise<string> => {
        await call(key);
        const said = (await conversation.through(choices, 120)).join(' ');
        await ticks(1);
        npc.kill(false);
        await ticks(1);
        return said;
    };
    /** What they say when what they say is up to chance: the last answer offered is taken, until there is none. */
    const talkAtRandom = async (key: string): Promise<string> => {
        await call(key);
        const heard: string[] = [];
        for (let menus = 0; menus < 4; menus++) {
            const said = await conversation.through([], 40).catch(() => null);
            if (said) {
                heard.push(...said);
                break;
            }
            const shown = await conversation.text();
            heard.push(...shown);
            await conversation.answer(shown[shown.length - 1]);
        }
        npc.kill(false);
        await ticks(2);
        return heard.join(' ');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2244 });
        await scene.spawnNpc('rs:lunderwin', { x: 2475, y: 4465 });
        await scene.spawnNpc('rs:fairy:567', { x: 2486, y: 4470 });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        // Every line told, in a talk's own ticks too
        const advance = time.advance.bind(time);
        time.advance = async (count?: number) => {
            const result = await advance(count);
            for (const { type, message } of result.observations) {
                if (type === 'message.ReceiveChatboxMessage') {
                    chat.push(String(message));
                }
            }
            return result;
        };
        conversation = new Conversation(player, time);
        await ticks(2);
    }, 240_000);
    afterAll(() => scene.destroy());
    beforeEach(() => {
        chat.length = 0;
        self().inventory.clear();
    });

    it("Burthorpe's people", async () => {
        for (const key of ['rs:breoca', 'rs:ceolburg', 'rs:hild', 'rs:hygd', 'rs:ocga', 'rs:penda']) {
            expect([key, await talk(key)]).toEqual([key, expect.stringContaining('Hi!')]);
        }
        expect(await talk('rs:eadburg')).toContain("What's cooking, good looking?");
        expect(await talk('rs:servant')).toContain('ask Eohric, the Head Servant.');
        expect(await talk('rs:white_knight:1092')).toContain('Oh...er...nothing!');
        await call('rs:guard:1076');
        await ticks(4);
        npc.kill(false);
        expect(chat).toContain("The guard won't talk whilst on duty.");
    }, 300_000);

    it('the man lost on Karamja, and Gabooty of his two shops', async () => {
        const cries = lostOnKaramja.flat().map(line => (line as (npc: string) => [number, string])('npc')[1]);
        const said = await talk(LOST_ON_KARAMJA);
        expect(cries.filter(cry => said.includes(cry))).toHaveLength(1);
        const told = await talk(
            'rs:gabooty',
            'What do you do here?',
            'What are trading sticks?',
            'You run a shop?',
            'Why do you only take one sort of Gnome cocktail?',
            'Can I take a look at what you have to sell?',
            'The Drinks Store',
        );
        expect(told).toContain("it's the Tai Bwo cooperative... catchy name huh!");
        expect(told).toContain('makes for an interesting tipple!');
        expect((await player.look(0)).interfaces.screen).toBe(SHOP);
        const again = await talk('rs:gabooty', 'What do you do here?', 'I want to ask another question.', 'Ok, thanks.');
        expect(again).toContain('Sure, what do you want to ask?');
    }, 120_000);

    it('people at their posts', async () => {
        const mineGuard = await talk('rs:guard:3');
        expect(mineGuard).toContain('Goblins! They wander everywhere');
        expect(mineGuard).toContain("Alright, I'll leave you alone now.");
        expect(await talk('rs:guard:2705', "No-one, there's no-one here.")).toContain('Maybe you should leave him alone now.');
        expect(await talk('rs:black_knight_captain')).toContain('what are you doing out of uniform?');
        expect(await talk('rs:ruantun', 'Can I use your anvil?')).toContain('Of courssse you may...');
        expect(await talk('rs:bedabin_nomad_fighter', 'What is this place?', 'Where is the Shantay Pass?', 'Okay, thanks')).toContain(
            'across the trackless desert',
        );
        expect(await talk('rs:lucy')).toContain("Coming right up sir! That's two gold please.");
        expect(has('rs:beer')).toBe(0);
        self().giveItem({ itemId: gameId('rs:coins'), amount: 2 });
        await talk('rs:lucy');
        expect([has('rs:coins'), has('rs:beer')]).toEqual([0, 1]);
    }, 300_000);

    it('mages, one of whom sends an intruder off', async () => {
        const gloves = ['What do you do here?', 'Can you make me some?', 'Okay, how much do I need?'];
        expect(await talk('rs:wizard:1263', ...gloves)).toContain('4 pieces of each for a top.');
        expect(await talk('rs:malignius_mortifer', 'Can you teach me something about magic?')).toContain('speak to the Duke of Lumbridge');
        const melzar = ['Who are you and what are you doing here?', 'What happened to Melzar?', "Thanks, I'll be off now."];
        expect(await talk('rs:malignius_mortifer', ...melzar)).toContain('his mind broke');
        expect(await talk('rs:zandar_horfyre', "No, I think I'll stay for a bit.")).toContain('Zamorak curse that mage!');
        expect([self().position.x, self().position.y]).toEqual([3217, 3177]);
        self().teleport(new Position(3222, 3218, 0));
        await ticks(3);
        await talk('rs:robe_store_owner', 'Yes please.');
        expect((await player.look(0)).interfaces.screen).toBe(SHOP);
    }, 300_000);

    it('the desert, and Martin by the market', async () => {
        expect(await talk('rs:monkey:2301')).toContain('Ukkuk oook!');
        await talk('rs:ugthanki');
        expect(chat.join(' ')).toMatch(/The camel (tries to stamp|turns its head|spits at you)/);
        self().giveItem({ itemId: gameId('rs:coins'), amount: 1000 });
        expect(await talk('rs:ali_the_carter', "Ok, I'll buy some!")).toContain('You buy a full waterskin for 1000 coins!');
        expect([has('rs:coins'), has('rs:waterskin_4')]).toEqual([0, 1]);
        expect(await talk('rs:martin_the_master_gardener')).toContain('This is a Skillcape of Farming');
    }, 300_000);

    it('two old men, each with more than one thing to say', async () => {
        for (const key of ['rs:weird_old_man', 'rs:strange_old_man']) {
            const heard = new Set<string>();
            for (let times = 0; times < 12; times++) {
                heard.add((await talkAtRandom(key)).slice(0, 60));
            }
            expect(heard.has('')).toBe(false);
            expect(heard.size).toBeGreaterThan(2);
        }
    }, 600_000);

    it("Zanaris' market: cabbages sold, and out by the ring, asked of the fairy or of the ring itself", async () => {
        const put = async (x: number, y: number) => {
            self().teleport(new Position(x, y, 0));
            await ticks(4);
        };
        const click = async (id: number, type: string, option: string) => {
            const { ref } = (await player.look(12)).entities.find(entity => entity.type === type && entity.id === id)!;
            await clickInView(player, time, ref, option);
        };
        await put(2476, 4463);
        for (let cabbage = 0; cabbage < 3; cabbage++) {
            self().giveItem('rs:cabbage');
        }
        await click(565, 'npc', 'Talk-to');
        await conversation.through(['Yes, I will sell you all my cabbages.'], 60);
        // Each cabbage takes its time, and then a last word
        expect((await conversation.through([], 60)).join(' ')).toContain('Business good doing with you!');
        expect([has('rs:cabbage'), has('rs:coins')]).toEqual([0, 300]);

        await put(2484, 4470);
        await click(567, 'npc', 'Talk-to');
        expect((await conversation.through(["I think I'll stay down here a bit longer."])).join(' ')).toContain('As you wish.');
        await click(12003, 'object', 'Use');
        await conversation.through(["Yes, I'm ready to leave."]);
        await ticks(6);
        expect([self().position.x, self().position.y]).toEqual([3260, 3171]);
    }, 300_000);
});
