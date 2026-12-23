import type { Npc } from '@engine/world/actor/npc';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { standDown } from '@plugins/combat/core/turn-on';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Port Sarim's, Barbarian Village's and Rimmington's townsfolk talk as their sources have them (review
 * npc-talk-coverage.md), where they said "not interested in talking": Brian, Gerrant, Grum, Peksa, Rommik, and Gunthor
 * the brave, whose words end in a fight.
 */
describe('Port Sarim, Barbarian Village and Rimmington townsfolk talk', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;

    const talkTo = async (npc: Npc, choices: string[]): Promise<{ said: string; shop: boolean }> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices);
        await time.advance(2);
        return { said, shop: self().interfaceState.screenWidget !== null };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 73 });
        npcs.brian = await scene.spawnNpc('rs:brian', { x: 3219, y: 3220 }, 'EAST');
        npcs.gerrant = await scene.spawnNpc('rs:gerrant', { x: 3225, y: 3220 }, 'WEST');
        npcs.grum = await scene.spawnNpc('rs:grum', { x: 3219, y: 3216 }, 'EAST');
        npcs.peksa = await scene.spawnNpc('rs:peksa', { x: 3225, y: 3216 }, 'WEST');
        npcs.rommik = await scene.spawnNpc('rs:rommik', { x: 3220, y: 3222 }, 'SOUTH');
        npcs.gunthor = await scene.spawnNpc('rs:gunthor_the_brave', { x: 3224, y: 3222 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has Brian sell his axes on the first choice', async () => {
        const { said, shop } = await talkTo(npcs.brian, ['So, are you selling something?']);
        expect(said).toContain('Yep, take a look at these great axes!');
        expect(shop).toBe(true);
    });

    it('has Gerrant welcome the player to his fishing shop', async () => {
        const { said } = await talkTo(npcs.gerrant, ["Sorry, I'm not interested."]);
        expect(said).toContain('Welcome! You can buy fishing equipment at my store.');
    });

    it('has Grum throw out the riff-raff', async () => {
        const { said } = await talkTo(npcs.grum, ["No, I'm not that rich."]);
        expect(said).toContain("Get out then! We don't want any riff-raff in here.");
    });

    it('has Peksa open his helmet shop at once', async () => {
        const { shop } = await talkTo(npcs.peksa, ['I could be, yes.']);
        expect(shop).toBe(true);
    });

    it('has Rommik wish a player well', async () => {
        const { said } = await talkTo(npcs.rommik, ["No thanks, I've got all the Crafting equipment I need."]);
        expect(said).toContain('Okay. Fare well on your travels.');
    });

    it('has Gunthor the brave attack the player after his words, whichever of his six sayings it is', async () => {
        // Talked to until the saying with three boxes comes up: the player's "What are you offering?" in it is spoken,
        // not a choice, so there is nothing to click but "Click here to continue"
        let longSaying = '';
        for (let talks = 0; talks < 60 && !longSaying; talks++) {
            const { said } = await talkTo(npcs.gunthor, []);
            expect(combatStateOf(npcs.gunthor).target).toBe(self());
            longSaying = said.includes('What do you want?') ? said : '';
            standDown(npcs.gunthor, self());
            await time.advance(2);
        }
        expect(longSaying).toContain('What are you offering?');
        expect(longSaying).toContain('A fight!');
    }, 120_000);
});
