import { findNpc } from '@engine/config/config-handler';
import { Scene } from './scene';
import { talkThrough } from './talk';

/**
 * Gnome troops (plans/server/review/combat-npcs.md rows 12, 31, 47): a Stronghold troop spoken to answers with one of
 * its three exchanges (2004scape and LC 377 gnome_troop.rs2); every gnome that shoots does so from six tiles; the
 * Battlefield's troops have their ranged bonus (2) and ranged defence (4).
 */
const AT = { x: 3222, y: 3218 };
const EXCHANGES = [
    ['Hello.', 'Death to Khazard, and all who serve him.'],
    ['Hi.', 'Draw your sword warrior, and fight along side us.'],
    ['Hello.', "I can't talk now, can't you see we're trying to win a battle here."],
];

describe('a Stronghold gnome troop', () => {
    let scene: Scene;
    let said: string;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 593 });
        scene.placePlayer({ at: AT });
        await scene.spawnNpc('rs:gnome_troop', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        const troop = (await player.look(3)).entities.find(entity => entity.type === 'npc' && entity.name === 'Gnome troop')!;
        await player.click(troop.ref, 'Talk-to');
        said = await talkThrough(player, time, [], 30);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('answers with one of its three exchanges', () => {
        expect(EXCHANGES.some(([mine, theirs]) => said.includes(mine) && said.includes(theirs))).toBe(true);
    });

    it('and every gnome that shoots does so from six tiles; the Battlefield troops with their ranged bonus and defence', () => {
        const shooters = [
            'rs:gnome_troop',
            'rs:gnome_troop:480',
            'rs:gnome_troop:2247',
            'rs:gnome_troop:2248',
            'rs:gnome:2249',
            'rs:gnome:2251',
            'rs:gnome_archer',
        ];
        expect(shooters.map(key => findNpc(key).combat?.attackRange)).toEqual(shooters.map(() => 6));
        expect(
            ['rs:gnome_troop:2247', 'rs:gnome_troop:2248'].map(key => [
                findNpc(key).offensiveStats?.ranged,
                findNpc(key).defensiveStats?.ranged,
            ]),
        ).toEqual([
            [2, 4],
            [2, 4],
        ]);
    });
});
