import { questProgressOf, questStageMatches } from '@engine/action/hook/hook-filters';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import { findItem } from '@engine/config/config-handler';
import { type SharedDropTable, sharedDropTables } from '@engine/config/drop-tables';
import type { DropTable } from '@engine/config/npc-config';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { logger } from '@runejs/common';
import { LOOT_LIES_TICKS } from './core/drop-for';
import { dropMaker } from './core/drop-makers';
import { npcDetailsOf } from './core/npc-details';

/**
 * The chance of a drop as written in the table: `always`, or a fraction such as `1/128`.
 */
const chanceOf = (frequency: string): number => {
    if (frequency === 'always') {
        return 1;
    }
    const [numerator, denominator] = frequency.split('/').map(Number);
    if (!numerator || !denominator) {
        logger.warn(`Unreadable drop frequency "${frequency}"`);
        return 0;
    }
    return numerator / denominator;
};

/** The dungeons lie north of this, 6400 tiles from the ground above them. */
const NORTHMOST_ABOVE_GROUND = 6400;

/**
 * Whether the killer may have this drop: at the quest stage(s) it names; for a quest item marked `unlessHeld`, only while they
 * have none carried or banked (2004scape's quest drops, the rat's tail for one); and above or below ground, where it says so.
 */
const eligible = (drop: DropTable, killer: Player): boolean => {
    if (drop.questRequirement && !questStageMatches(questProgressOf(killer, drop.questRequirement.questId), drop.questRequirement)) {
        return false;
    }
    if (drop.unlessHeld && drop.itemKey && (killer.inventory.has(drop.itemKey) || killer.bank.has(drop.itemKey))) {
        return false;
    }
    return drop.ground === undefined || (drop.ground === 'below') === killer.position.y > NORTHMOST_ABOVE_GROUND;
};

/** What the game's drop tables are rolled out of. */
const PARTS = 128;

// Shared tables may name shared tables (the rare drop table names the gem table); a loop among them stops here
const MAX_TABLE_DEPTH = 4;

/**
 * The drops a kill gives: each ungrouped drop rolled on its own, and one roll per group, landing on the drop whose
 * share of the roll it falls in (nothing when it falls past the group's chances added up). A drop that names a
 * shared table gives what a roll of that table gives, so every drop returned names an item or a maker.
 */
export const rollDrops = (
    table: DropTable[],
    killer: Player,
    roll: () => number = random,
    tables: () => Record<string, SharedDropTable> = sharedDropTables,
    depth = 0,
    // How much likelier than written each share of a group's roll is
    denser = 1,
): DropTable[] => {
    const landed: DropTable[] = [];
    const groups = new Map<string, DropTable[]>();
    for (const drop of table) {
        if (!eligible(drop, killer)) {
            continue;
        }
        if (drop.group === undefined) {
            if (roll() < chanceOf(drop.frequency)) landed.push(drop);
        } else {
            groups.set(drop.group, [...(groups.get(drop.group) ?? []), drop]);
        }
    }
    for (const drops of groups.values()) {
        let at = roll();
        for (const drop of drops) {
            at -= chanceOf(drop.frequency) * denser;
            if (at < 0) {
                landed.push(drop);
                break;
            }
        }
    }
    return landed.flatMap(drop => {
        if (drop.table === undefined) {
            return [drop];
        }
        const shared = tables()[drop.table];
        if (!shared || depth >= MAX_TABLE_DEPTH) {
            logger.error(`Drop table ${drop.table} is ${shared ? 'nested too deep' : 'not a shared table'}`);
            return [];
        }
        const { denserFor } = shared;
        const worn = denserFor !== undefined && killer.isItemEquipped(denserFor.worn);
        return rollDrops(shared.drops, killer, roll, tables, depth + 1, worn ? PARTS / denserFor.outOf : 1);
    });
};

/**
 * The NPC's drop table, rolled for whoever dealt it the most damage and dropped where it died.
 */
const dropLoot: npcDeathActionHandler = ({ npc, killer }) => {
    if (!killer || !isPlayer(killer)) {
        return;
    }
    const table = npcDetailsOf(npc)?.dropTable ?? [];
    const where = npc.position.clone();

    for (const drop of rollDrops(table, killer)) {
        if (drop.maker !== undefined) {
            const make = dropMaker(drop.maker);
            if (!make) {
                logger.error(`Drop table of ${npc.key} names an unknown maker ${drop.maker}`);
            }
            const made = make?.(killer);
            if (made) {
                npc.instance.spawnWorldItem(made, where, { owner: killer, expires: LOOT_LIES_TICKS });
            }
            continue;
        }
        const item = drop.itemKey ? findItem(drop.itemKey) : null;
        if (!item) {
            logger.error(`Drop table of ${npc.key} names an unknown item ${drop.itemKey}`);
            continue;
        }
        const least = drop.amount ?? 1;
        const amount = randomBetween(least, Math.max(least, drop.amountMax ?? least));
        npc.instance.spawnWorldItem({ itemId: item.gameId, amount }, where, { owner: killer, expires: LOOT_LIES_TICKS });
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:npc_death',
    hooks: [{ type: 'npc_death', handler: dropLoot }],
};

export default plugin;
