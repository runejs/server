import { gameId } from '@engine/config/item-keys';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { questOnFoot } from './util/quest-on-foot';
import { type Transcript, transcript } from './util/transcript';

/**
 * What the walk through Priest in Peril (priest-in-peril.scene.test.ts) cannot show, as its player is strong and has not done Rune
 * Mysteries: research/QUESTS-SHOULD-BE-SO.md, 23, rows 12, 19 and 40.
 */
describe('Priest in Peril as it was', () => {
    const QUEST = 'rs:priest_in_peril';
    const SPELLBOOK = 192;
    const MAGIC_TAB = 6;
    const WIND_STRIKE = 0;
    const HOODED_MONK = 1046;
    const MONKS = [1044, 1045, HOODED_MONK];
    const GUARDIAN = 1047;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let read: Transcript;
    const { server, stage, talkTo, npcSeen, rowsOf, hear } = questOnFoot(() => ({ scene, player, time, read }), {
        id: QUEST,
        name: 'Priest in Peril',
    });

    const begin = async (at: { x: number; y: number }, progress: number, runeMysteries = false) => {
        scene = await Scene.create({ seed: 211, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: { ...at, level: 0 },
            skills: { hitpoints: 60 },
            quests: { [QUEST]: progress, ...(runeMysteries ? { 'rs:rune_mysteries': 'complete' } : {}) },
            inventory: ['rs:air_rune', 'rs:mind_rune'].map(rune => ({ itemId: gameId(rune), amount: 20 })),
        });
        ({ player, time } = await scene.begin());
        read = transcript(time);
        await time.advance(2);
    };
    const strikes = (seen: Observation[], ids: number[]) =>
        seen.filter(each => each.type === 'npc.animation' && ids.includes(Number(each.id)));

    afterEach(async () => {
        await scene.destroy();
    });

    it('has a guardian of level 30 that begins no fight, and that no spell touches', async () => {
        await begin({ x: 3405, y: 9902 }, 2);
        expect(await rowsOf('Temple guardian')).toContain('level-30');
        expect(strikes((await time.advance(20)).observations, [GUARDIAN])).toEqual([]);
        await player.openTab(MAGIC_TAB);
        await time.advance(1);
        const spell = `widget:${(SPELLBOOK << 16) | WIND_STRIKE}`;
        await player.scroll(spell);
        await player.click(spell);
        await player.click((await npcSeen('Temple guardian'))!.ref, 'Cast');
        await hear('Your spells do not seem to affect it.');
        expect(server().inventory.amount(gameId('rs:mind_rune'))).toBe(20);
        expect(stage()).toBe(2);
    }, 300_000);

    it('has monks of Zamorak in the temple who attack, the hooded ones of level 30', async () => {
        await begin({ x: 3412, y: 3488 }, 4);
        const seen = (await time.advance(25)).observations;
        expect(strikes(seen, MONKS).length).toBeGreaterThan(0);
        expect(await rowsOf(HOODED_MONK)).toContain('level-30');
    }, 300_000);

    it('has the player who did Rune Mysteries think of the essence', async () => {
        await begin({ x: 3438, y: 9893 }, 8, true);
        const idea = await talkTo('Drezel');
        expect(idea).not.toContain('I have only one idea');
        // Nhgp_fe9Ld4 (9 March 2013), 12:24 to 12:30
        expect(
            read.lacks([
                'Hmmm. I think I may have an idea. Would a type of rock that absorbs magic easily be of any use in getting this evil magic out of the river somehow?',
                'Well, should these essences be all that you say they are, it would take around fifty of them I would estimate to cleanse the river and keep it pure.',
            ]),
        ).toEqual([]);
        expect(stage()).toBe(10);
    }, 300_000);
});
