import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The Gnome Stronghold's, Yanille's and King Lathas's training camp's folk talk as their sources have them (review
 * npc-talk-coverage.md), where they had nothing to say.
 */
describe('Gnome Stronghold, Yanille and training camp talk', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.amount(findItem(key)!.gameId);

    const talkTo = async (npc: Npc, choices: string[]): Promise<{ said: string; shop: boolean }> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices);
        await time.advance(2);
        return { said, shop: self().interfaceState.screenWidget !== null };
    };

    const SPAWNS: [string, string, number, number][] = [
        ['hatChild', 'rs:gnome_child', 3219, 3220],
        ['blueChild', 'rs:gnome_child:160', 3225, 3220],
        ['greenChild', 'rs:gnome_child:161', 3219, 3216],
        ['troop', 'rs:gnome_troop:480', 3225, 3216],
        ['trainer', 'rs:gnome_trainer', 3220, 3222],
        ['gulluck', 'rs:gulluck', 3224, 3222],
        ['heckel', 'rs:heckel_funch', 3220, 3214],
        ['barman', 'rs:barman:849', 3224, 3214],
        ['frenita', 'rs:frenita', 3218, 3218],
        ['magic', 'rs:magic_store_owner', 3226, 3218],
        ['cageGuard', 'rs:guard:5', 3222, 3223],
        ['crossbowGuard', 'rs:guard:6', 3222, 3213],
        ['campKeeper', 'rs:shop_keeper:561', 3227, 3220],
    ];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 78 });
        for (const [name, key, x, y] of SPAWNS) {
            npcs[name] = await scene.spawnNpc(key, { x, y }, 'SOUTH');
        }
        scene.placePlayer({
            at: { x: 3222, y: 3218 },
            skills: { hitpoints: 99 },
            inventory: [{ itemId: findItem('rs:coins')!.gameId, amount: 25 }],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has the gnome children answer each their own greeting', async () => {
        for (const [child, hello] of [
            [npcs.hatChild, 'Hello.'],
            [npcs.blueChild, 'Hi.'],
            [npcs.greenChild, 'Hi there.'],
        ] as const) {
            const { said } = await talkTo(child, []);
            expect(said).toContain(hello);
            expect(said).not.toContain('Nothing interesting happens.');
        }
    });

    it('has a gnome troop and the gnome trainer answer', async () => {
        expect((await talkTo(npcs.troop, [])).said).toMatch(/Khazard|fight along side us|win a battle/);
        expect((await talkTo(npcs.trainer, [])).said).toMatch(/training area|essential skill|make some cocktails|Go! Go! Go!/);
    });

    it('has Gulluck growl at a refusal and Heckel Funch open his shop', async () => {
        expect((await talkTo(npcs.gulluck, ['No thanks.'])).said).toContain('Grrrr!');
        expect((await talkTo(npcs.heckel, ["I'll have a look."])).shop).toBe(true);
    });

    it('has the Grand Tree barman sell a lemon for 20 coins', async () => {
        await talkTo(npcs.barman, ['Can I buy some ingredients?', 'A lemon']);
        expect(held('rs:lemon')).toBe(1);
        expect(held('rs:coins')).toBe(5);
    });

    it("has Yanille's shopkeepers open their shops", async () => {
        expect((await talkTo(npcs.frenita, ['Yes please.'])).shop).toBe(true);
        expect((await talkTo(npcs.magic, ['Yes please.'])).shop).toBe(true);
    });

    it("has the training camp's guards and shop keeper answer", async () => {
        expect((await talkTo(npcs.cageGuard, [])).said).toContain("they've eaten four of our children this week alone.");
        expect((await talkTo(npcs.crossbowGuard, [])).said).toContain('Fight! Fight! Fight!');
        expect((await talkTo(npcs.campKeeper, ['What do you have?'])).shop).toBe(true);
    });
});
