import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/**
 * What films of 2006 and 2007 have the game say where ours was silent or had words of its own: the emotes one has not unlocked, the Apothecary's strength
 * potion, the granite maul's bar with nobody to strike, and Barrows armour as it wears.
 */
describe('lines on film', () => {
    const PLAYER = { x: 3222, y: 3218 };
    const Tab = { ATTACK: 0, EMOTES: 12 };
    const EMOTES = 464;
    const CLIMB_ROPE = 26;
    const FLAP = 31;
    const [MAUL_TAB, SPECIAL_BAR] = [76, 8];
    const ARMED_VARP = 301;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;
    let told: jest.SpyInstance;
    let goblin: Npc;
    let apothecary: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const lines = (): string[] => told.mock.calls.map(([line]) => line);
    const held = (key: string): number => self().inventory.amount(gameId(key));
    const clickPart = (widget: number, child: number) => player.click(`widget:${(widget << 16) | child}`);
    const refOf = async (npc: Npc): Promise<string> =>
        (await player.look(10)).entities.find(({ type, index }) => type === 'npc' && index === npc.worldIndex)!.ref;
    const asksForStrength = async (choices: string[] = []): Promise<string> => {
        await clickInView(player, time, await refOf(apothecary), 'Talk-to');
        return (await talk.through(['Can you make a strength potion?', ...choices])).join(' ');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1206 });
        scene.placePlayer({
            at: PLAYER,
            skills: { attack: 70, strength: 70, defence: 70, hitpoints: 99 },
            equipment: { main_hand: gameId('rs:granite_maul'), head: gameId('rs:torags_helm'), legs: gameId('rs:torags_platelegs') },
        });
        scene.removeNpcsInView(PLAYER);
        goblin = await scene.spawnNpc('rs:goblin', { x: PLAYER.x + 1, y: PLAYER.y }, 'WEST', { respawn: false });
        apothecary = await scene.spawnNpc('rs:apothecary', { x: PLAYER.x - 1, y: PLAYER.y }, 'EAST', { respawn: false });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
        told = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
        await time.advance(2);
    }, 240_000);

    beforeEach(() => told.mockClear());

    afterAll(async () => {
        told?.mockRestore();
        await scene?.destroy();
    });

    it.each([
        ["the mime's", CLIMB_ROPE, 'This emote can be unlocked during the mime random event.'],
        ["one of the Stronghold's", FLAP, "You can't use that emote yet."],
    ])('say of an emote that is locked how to have it: %s', async (_whose, emote, line) => {
        await player.openTab(Tab.EMOTES);
        await time.advance(1);
        // Further down the tab than it shows at first
        await player.scroll(`widget:${(EMOTES << 16) | emote}`);
        await clickPart(EMOTES, emote);
        await talk.until(line, 5);
        await talk.answer('Click here to continue');
    });

    it('have the Apothecary name what he needs, and brew four doses for one who has it', async () => {
        expect(await asksForStrength()).toContain("Oh and you'll have to pay me 5 coins.");
        const things: [string, number][] = [
            ['rs:red_spiders_eggs', 1],
            ['rs:limpwurt_root', 1],
            ['rs:coins', 7],
        ];
        things.forEach(([key, amount]) => self().giveItem({ itemId: gameId(key), amount }));
        expect(await asksForStrength(['No thanks.'])).toContain("Well give me them and 5 gold and I'll make you your potion.");
        expect(things.map(([key]) => held(key))).toEqual([1, 1, 7]);
        const said = await asksForStrength(['Yes ok.']);
        expect(said).toContain('I have the root and spiders eggs needed to make it.');
        expect(said).toContain('The Apothecary gives you a strength potion.');
        expect([...things.map(([key]) => held(key)), held('rs:strength_potion_4')]).toEqual([0, 0, 2, 1]);
    }, 120_000);

    it("refuse the granite maul's bar to one who fights nobody", async () => {
        await player.openTab(Tab.ATTACK);
        await time.advance(1);
        await clickPart(MAUL_TAB, SPECIAL_BAR);
        await time.advance(3);
        expect(lines()).toEqual(["You're not fighting anything."]);
        expect((await player.varp(ARMED_VARP)).value).toBe(0);
    });

    it('tell of each Barrows piece as it is worn for the first time', async () => {
        goblin.skills.setLevel('hitpoints', 5000);
        await clickInView(player, time, await refOf(goblin), 'Attack');
        for (let tick = 0; tick < 12 && lines().length < 2; tick++) {
            await time.advance(1);
        }
        expect(lines()).toEqual(["Torag's helmet has degraded slightly!", "Torag's legs have degraded slightly!"]);
    });
});
