import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Every quest of ours completed, one after the other, and what its scroll opens with as the client is told it: the quest's own
 * jingle, once, in the scroll's tick. Heard on films of February and March 2013, the game of August 2007
 * (plans/server/review/quest-sounds.md); quest-scrolls.test holds that no quest with a scroll is left out.
 */
describe('the jingle of each quest’s scroll', () => {
    const QUEST_SCROLL = 277;
    const JINGLES: { [questId: string]: number } = {
        'rs:black_knights_fortress': 152,
        'rs:cooks_assistant': 152,
        'rs:demon_slayer': 152,
        'rs:dorics_quest': 152,
        'rs:dragon_slayer': 152,
        'rs:druidic_ritual': 152,
        'rs:ernest_the_chicken': 152,
        'rs:fight_arena': 152,
        'rs:imp_catcher': 152,
        'rs:the_restless_ghost': 152,
        'rs:goblin_diplomacy': 153,
        'rs:pirates_treasure': 153,
        'rs:prince_ali_rescue': 153,
        'rs:the_knights_sword': 153,
        'rs:romeo_and_juliet': 154,
        'rs:rune_mysteries': 154,
        'rs:sheep_shearer': 154,
        'rs:shield_of_arrav': 154,
        'rs:vampire_slayer': 154,
        'rs:witchs_potion': 154,
    };
    /** A quiet corner, and levels no reward raises: a level-up has a jingle of its own. */
    const AT = new Position(3222, 3222, 0);
    const MASTERED = 99;
    const SKILLS = [
        'attack',
        'strength',
        'defence',
        'hitpoints',
        'prayer',
        'magic',
        'cooking',
        'crafting',
        'smithing',
        'mining',
        'herblore',
        'thieving',
    ];

    let scene: Scene;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 152 });
        scene.placePlayer({ at: { x: AT.x, y: AT.y }, skills: Object.fromEntries(SKILLS.map(skill => [skill, MASTERED])) });
        ({ time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it.each(Object.entries(JINGLES))(
        '%s: %i',
        async (questId, jingle) => {
            const player = scene.world.findPlayer(scene.username)!;
            player.inventory.clear();
            player.setQuestProgress(questId, 'complete');
            const seen: Observation[] = [];
            for (let tick = 0; tick < 4; tick++) {
                seen.push(...(await time.advance(1)).observations);
            }
            const opened = seen.find(o => o.type === 'message.ShowScreenWidget' && Number(o.widgetId) === QUEST_SCROLL);
            expect(opened).toBeDefined();
            const played = seen.filter(o => o.type === 'message.PlayQuickSong').map(o => [Number(o.songId), o.tick]);
            expect(played).toEqual([[jingle, opened!.tick]]);
            // The scroll, and what a quest has to follow it, as the lesson of the Druidic Ritual: the next one's would wait for it
            for (let tick = 0; tick < 4; tick++) {
                player.interfaceState.closeAllSlots();
                await time.advance(1);
            }
            expect(player.interfaceState.hasAnyOpen()).toBe(false);
        },
        60_000,
    );
});
