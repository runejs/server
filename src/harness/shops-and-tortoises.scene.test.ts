import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Shilo Village's shopkeepers, the Ranging Guild's doorman and its throwing weapons, Ardougne's parrots and its doctor, and
 * the gnomes' tortoise trainer.
 */
describe('shops, parrots and tortoises', () => {
    const SHOP = 300;
    const AT = { x: 3222, y: 3218 };
    const SPAWNS: [string, string, number, number][] = [
        ['obli', 'rs:obli', -3, 2],
        ['fernahei', 'rs:fernahei', 3, 2],
        ['doorman', 'rs:ranging_guild_doorman', -3, -2],
        ['weapons', 'rs:tribal_weapon_salesman', 3, -2],
        ['pete', 'rs:parroty_pete', -2, 4],
        ['orbon', 'rs:doctor_orbon', 2, 4],
        ['trainer', 'rs:trainer_nacklepen', -2, -4],
    ];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;

    const talkTo = async (npc: Npc, choices: string[] = []): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        return talkThrough(player, time, choices, 160);
    };
    const shop = async (): Promise<string> => {
        for (let tick = 0; tick < 8 && (await player.look(0)).interfaces.screen !== SHOP; tick++) {
            await time.advance(1);
        }
        return ((await player.interfaces()).widgets.screen ?? []).map(({ text }) => text ?? '').join(' ');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 132 });
        for (const [name, key, dx, dy] of SPAWNS) {
            npcs[name] = await scene.spawnNpc(key, { x: AT.x + dx, y: AT.y + dy }, 'SOUTH');
        }
        scene.placePlayer({ at: AT });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('opens the three shops to a yes', async () => {
        await talkTo(npcs.obli, ['Yes please!']);
        expect(await shop()).toContain("Obli's General Store");
        expect(await talkTo(npcs.fernahei, ['No, but thanks for the offer.'])).toContain('thanks for your interest.');
        await talkTo(npcs.fernahei, ['Yes please!']);
        expect(await shop()).toContain('Fernahei');
        expect(await talkTo(npcs.weapons, ['Yes I am.'])).toContain('That is a good thing.');
        expect(await shop()).toMatch(/throwing weapons/i);
    });

    it('has the doorman, the parrot keeper and the doctor say theirs', async () => {
        expect(await talkTo(npcs.doorman)).toContain('If you are an experienced archer');
        expect(await talkTo(npcs.pete, ['What do you feed them?'])).toContain('pineapple chunks.');
        expect(await talkTo(npcs.orbon, ['The plague? Tell me more.'])).toContain('then no one can save you.');
    });

    it('has the trainer answer one question after another', async () => {
        const said = await talkTo(npcs.trainer, ['Why tortoises?', 'Where did these tortoises come from?', "I've heard enough."]);
        expect(said).toContain('the perfect mobile armoured field unit?');
        expect(said).toContain('kept one for himself to ride into battle.');
        expect(await player.interfaces().then(({ interfaces }) => interfaces.chatbox)).toBeNull();
    });
});
