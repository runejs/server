import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import { Scene } from './scene';
import { Walker } from './util/walker/walker';

/**
 * Imp Catcher as IPV_8q3bxwQ (23 October 2007) shows it before the beads are brought, on foot up the Wizards' Tower, with tip.it's walkthrough
 * of 7 April 2005 and the RuneScape wiki of 30 November 2006. The spell over the beads is in imp-catcher.scene.
 */
describe('Imp Catcher, as it was', () => {
    const QUEST = 'rs:imp_catcher';
    const BEADS = ['rs:red_bead', 'rs:yellow_bead', 'rs:black_bead', 'rs:white_bead'];
    /** Karamja's volcano, where most of them are. */
    const VOLCANO = new Position(2836, 3176, 0);
    const TOWER_STAIRS = { x: 3103, y: 3159 };
    const MOST_IMPS = 60;

    let scene: Scene;
    let walker: Walker;

    const beads = (): number => BEADS.reduce((sum, bead) => sum + walker.count(bead), 0);
    const upToMizgog = async (): Promise<void> => {
        await walker.go(3105, 3160, 1);
        await walker.climb('Climb-up', TOWER_STAIRS);
        await walker.climb('Climb-up', TOWER_STAIRS);
        await walker.go(3104, 3162, 1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 46, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({
            at: { x: 3108, y: 3154 },
            skills: { attack: 60, strength: 60, defence: 60, hitpoints: 60 },
            settings: { runEnabled: true },
        });
        const { player, time } = await scene.begin();
        walker = new Walker(scene, player, time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is given the quest for asking nicely', async () => {
        await upToMizgog();
        const said = await walker.talk('Wizard Mizgog', ['Give me a quest!', 'Give me a quest please.', "I'll try."]);
        const from = said.indexOf('Wizard Mizgog Give me a quest what?');
        expect(said.slice(from, from + 5)).toEqual([
            'Wizard Mizgog Give me a quest what?',
            'Give me a quest please. | Give me a quest or else! | Just stop messing around and give me a quest!',
            'Harness Give me a quest please.',
            'Wizard Mizgog Well seeing as you asked nicely... I could do with some help.',
            "Wizard Mizgog The wizard Grayzag next door decided he didn't like me so he enlisted an army of hundreds of imps.",
        ]);
        expect(said.slice(-3)).toEqual([
            "I'll try. | I've better things to do than chase imps.",
            "Harness I'll try.",
            "Wizard Mizgog That's great, thank you.",
        ]);
        expect(walker.me.getQuest(QUEST).progress).toBe(1);
    }, 240_000);

    it("finds a bead on one of the volcano's imps now and then", async () => {
        walker.me.teleport(VOLCANO);
        await walker.step(3);
        let killed = 0;
        let without = 0;
        for (; killed < MOST_IMPS && (beads() === 0 || without === 0); killed++) {
            const before = beads();
            // One in retreat is gone from sight
            await walker.fight('Imp').catch(() => walker.go(VOLCANO.x, VOLCANO.y, 3));
            await walker.step(2);
            for (const bead of BEADS) {
                await walker.take(bead, 0).catch(() => undefined);
            }
            without += beads() === before ? 1 : 0;
        }
        // The very first may have one, and the next another
        expect([beads() > 0, without > 0]).toEqual([true, true]);
    }, 600_000);

    it('may have the rest from others, and is paid for all four', async () => {
        for (const bead of BEADS.filter(each => walker.count(each) === 0)) {
            expect(findItem(bead)!.tradable).not.toBe(false);
            walker.me.giveItem(findItem(bead)!.gameId);
        }
        walker.me.teleport(new Position(3108, 3154, 0));
        await walker.step(3);
        await upToMizgog();
        const before = { points: walker.me.getQuestPoints(), magic: walker.me.skills.magic.exp };
        const said = await walker.talk('Wizard Mizgog');
        expect(said).toEqual([
            'Wizard Mizgog So how are you doing finding my beads?',
            "Harness I've got all four beads. It was hard work I can tell you.",
            "Wizard Mizgog Give them here and I'll check that they really are MY beads, before I give you your reward. You'll like it, it's an amulet of accuracy.",
            'You give four coloured beads to Wizard Mizgog.',
        ]);
        await walker.outcome();
        expect(walker.chat).toContain('The Wizard hands you an amulet.');
        expect(await walker.screen()).toContain('You have completed the Imp Catcher Quest!');
        expect([walker.me.getQuestPoints() - before.points, walker.me.skills.magic.exp - before.magic]).toEqual([1, 875]);
        await walker.closeScreen();
        await walker.outcome();
        await walker.item('rs:amulet_of_accuracy', 'Wear');
        await walker.step(2);
        expect(walker.me.bonuses.offensive).toMatchObject({ stab: 4, slash: 4, crush: 4, magic: 4, ranged: 4 });
    }, 420_000);
});
