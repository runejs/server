import { gameId } from '@engine/config/item-keys';
import { questMap } from '@engine/plugins/loader';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** What Mos Le'Harmless' traders say, with and without the book that makes sense of them, and Mort'ton's afflicted. */
describe("Mos Le'Harmless and Mort'ton", () => {
    const SHOP = 300;
    const CABIN_FEVER = 'rs:cabin_fever';
    const AT = { x: 3222, y: 3218 };
    const SPAWNS: [string, string, number, number][] = [
        ['mama', 'rs:mama', -3, 2],
        ['mike', 'rs:mike', 3, 2],
        ['charley', 'rs:charley', -3, -2],
        ['joe', 'rs:joe:3163', 3, -2],
        ['smith', 'rs:smith', 0, 4],
        ['razmire', 'rs:afflicted_razmire', 0, -4],
    ];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => self().inventory.amount(gameId(key));

    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === npcs[name].worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        return talkThrough(player, time, choices, 300);
    };
    const shop = async (): Promise<string> => {
        for (let tick = 0; tick < 8 && (await player.look(0)).interfaces.screen !== SHOP; tick++) {
            await time.advance(1);
        }
        return ((await player.interfaces()).widgets.screen ?? []).map(({ text }) => text ?? '').join(' ');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 61 });
        for (const [name, key, dx, dy] of SPAWNS) {
            npcs[name] = await scene.spawnNpc(key, { x: AT.x + dx, y: AT.y + dy }, 'SOUTH');
        }
        scene.placePlayer({ at: AT });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        delete questMap[CABIN_FEVER];
        await scene?.destroy();
    });

    it('has each trader open their own shop', async () => {
        expect(await talkTo('mama')).toContain('some sorta problem at the brewery');
        expect(await shop()).toContain('The Other Inn.');
        await talkTo('mike', ['Why does that shirt have a hole in it?', `I'll take a look.`]);
        expect(await shop()).toContain("Dodgy Mike's Second Hand Clothing.");
        await talkTo('charley', ['Yes.']);
        expect(await shop()).toContain("Two Feet Charley's Fish Shop.");
        await talkTo('joe', ['Whadda ya got?']);
        expect(await shop()).toContain("Harpoon Joe's House of 'Rum'.");
        await talkTo('smith', [`Probably, let's see what you have.`]);
        expect(await shop()).toContain("Smithing Smith's Shop.");
    });

    it('tells their stories', async () => {
        expect(await talkTo('mike', ['Where did that pillar come from?'])).toContain("I'd rather not.");
        expect(await talkTo('charley', ['What happened to your legs?'])).toContain('jammed two feet down a shark');
        expect(await talkTo('joe', ['I wanted to know where you got that harpoon hand.'])).toContain('Yer new in town aintcha?');
    });

    it("sells the smith's blades for their price", async () => {
        const HARRYS = ['That depends on if you have any cutlasses.', "Brass Hand Harry's Cutlass.", 'Yes.'];
        expect(await talkTo('smith', HARRYS)).toContain('Come and see me when ye have the coins fer it.');
        self().giveItem({ itemId: gameId('rs:coins'), amount: 1100 });
        expect(await talkTo('smith', HARRYS)).toContain("I've got a load of these left over");
        expect([held('rs:coins'), held('rs:harry_s_cutlass')]).toEqual([60, 1]);
    });

    it("mutters, for Mort'ton's afflicted", async () => {
        expect(await talkTo('razmire')).toContain("This person doesn't make any sense at all.");
    });

    it('is pirate slang to a player without the book once Cabin Fever gives one', async () => {
        questMap[CABIN_FEVER] = { id: CABIN_FEVER } as (typeof questMap)[string];
        expect(await talkTo('mama')).toContain("The powder monkey be takin' a caulk");
        self().giveItem('rs:book_o_piracy');
        expect(await talkTo('joe', ['Nothing! Honest!'])).toContain("Then stop takin' up me floor space!");
    });
});
