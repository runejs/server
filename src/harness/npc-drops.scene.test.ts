import { findItem, findNpc } from '@engine/config/config-handler';
import { sharedDropTables } from '@engine/config/drop-tables';
import type { DropTable } from '@engine/config/npc-config';
import { Position } from '@engine/world/position';
import { die } from '@plugins/combat/core/death';
import { levelNames, levels } from '@plugins/minigames/treasure-trails/scrolls';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * NPCs given their loot by the drop imports, killed ten times each by a player with a seeded roll: 2004scape's read
 * from its drop scripts (`npm run npcs:drops-2004scape`: a goblin, hill giant, lesser demon, blue dragon, dark
 * wizard and black knight, whose twenty hand-written drops each rolled on their own), one copied from its 2004scape twin of the same name and level (a later goblin), and the OSRS wiki's for an
 * NPC 2004scape does not have (`npm run npcs:drops-osrs`: a Skeletal Wyvern). Everything that lands is something the
 * NPC's table can give (its own drops, or a shared table's it names, as the herb or gem table), and the kills give
 * more than the drops that always come. Before the imports these NPCs dropped their bones and nothing else.
 * The bloodveld and those after it had no table at all until 23 December 2026: theirs are tip.it's items of October 2006 at
 * OSRS's rates.
 */
const AT = { x: 3222, y: 3218 };
const KILLS = 10;
const MOST_KILLS = 60;
const SAMPLE = [
    'rs:goblin',
    'rs:hill_giant',
    'rs:lesser_demon',
    'rs:blue_dragon',
    'rs:dark_wizard:0',
    'rs:goblin:1769',
    'rs:skeletal_wyvern',
    'rs:black_knight',
    'rs:bloodveld',
    'rs:desert_lizard',
    'rs:dagannoth:2456',
    'rs:soldier:1065',
    'rs:giant_skeleton',
    'rs:tortoise',
];

/** What each maker a table names can make: a clue scroll of its own level, and of no other. */
const MADE = new Map(levelNames.map(level => [`rs:clue_scroll_${level}`, levels[level].scrolls.map(({ scroll }) => scroll)]));

/** The items a table can give, through the shared tables and the makers it names. */
const itemsOf = (drops: DropTable[], seen = new Set<string>()): Set<number> => {
    const items = new Set<number>();
    for (const drop of drops) {
        if (drop.itemKey) {
            items.add(findItem(drop.itemKey)!.gameId);
        } else if (drop.maker) {
            for (const item of MADE.get(drop.maker) ?? []) items.add(item);
        } else if (drop.table && !seen.has(drop.table)) {
            seen.add(drop.table);
            for (const item of itemsOf(sharedDropTables()[drop.table].drops, seen)) items.add(item);
        }
    }
    return items;
};

describe('NPCs with imported loot', () => {
    let scene: Scene;
    let time: Lockstep;
    const landed = new Map<string, number[][]>();

    beforeAll(async () => {
        scene = await Scene.create({ seed: 61 });
        scene.placePlayer({ at: AT, skills: { hitpoints: 99, defence: 99 } });
        ({ time } = await scene.begin());
        const me = scene.world.findPlayer(scene.username)!;
        for (const key of SAMPLE) {
            const kills: number[][] = [];
            const drops = (findNpc(key)!.dropTable ?? []).filter(drop => drop.frequency === 'always').length;
            // A goblin gives nothing but its bones every other time, and may ten times running
            for (let kill = 0; kill < KILLS || (kill < MOST_KILLS && kills.every(({ length }) => length <= drops)); kill++) {
                const npc = await scene.world.spawnNpc(key, new Position(AT.x + 3, AT.y), 'WEST', 0, null, { respawn: false });
                await time.advance(1);
                // What lies on the tile it dies on as the server keeps it, each drop its own item where the client
                // shows one a tile. An aggressive NPC may have stepped towards the player in its first turn
                const tile = npc.position.clone();
                const lying = () => npc.instance.getTileModifications(tile).mods.worldItems.filter(item => !item.removed);
                const before = new Set(lying());
                void die(npc, me);
                // Its death runs its ticks, then what it drops lies where it fell
                await time.advance(12);
                kills.push(
                    lying()
                        .filter(item => !before.has(item))
                        .map(item => item.itemId),
                );
            }
            landed.set(key, kills);
        }
    }, 600_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it.each(SAMPLE)('%s drops only what its table gives, and more than its always drops', key => {
        const table = findNpc(key)!.dropTable ?? [];
        const possible = itemsOf(table);
        const always = new Set(
            table.filter(drop => drop.frequency === 'always' && drop.itemKey).map(drop => findItem(drop.itemKey!)!.gameId),
        );
        const kills = landed.get(key)!;
        expect(kills.flat().filter(item => !possible.has(item))).toEqual([]);
        // Every kill gives its always drops, and the ten together give something from the rest of the table
        for (const kill of kills) {
            expect([...always].filter(item => !kill.includes(item))).toEqual([]);
        }
        expect(kills.flat().some(item => !always.has(item))).toBe(true);
    });

    // Its twenty hand-written drops each rolled on their own, so a kill could give several; 2004scape's table is one roll
    it('gives a black knight one roll of its table a kill: its bones and at most one thing more', () => {
        const bones = findItem('rs:bones')!.gameId;
        for (const kill of landed.get('rs:black_knight')!) {
            expect(kill.filter(item => item !== bones).length).toBeLessThanOrEqual(1);
        }
    });
});
