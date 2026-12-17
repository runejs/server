import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import { findItem } from '@engine/config/config-handler';
import type { DropTable } from '@engine/config/npc-config';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { logger } from '@runejs/common';
import { npcDetailsOf } from './core/npc-details';

/**
 * How long a drop lies on the ground for its owner before anyone else may see it, and then before it goes.
 */
const DROP_EXPIRY_TICKS = 300;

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

const eligible = (drop: DropTable, killer: Player): boolean => {
    if (drop.questRequirement) {
        const quest = killer.getQuest(drop.questRequirement.questId);
        if (quest.progress !== drop.questRequirement.stage) {
            return false;
        }
    }
    return true;
};

/**
 * The drops a kill gives: each ungrouped drop rolled on its own, and one roll per group, landing on the drop whose
 * share of the roll it falls in (nothing when it falls past the group's chances added up).
 */
export const rollDrops = (table: DropTable[], killer: Player, roll: () => number = random): DropTable[] => {
    const dropped: DropTable[] = [];
    const groups = new Map<string, DropTable[]>();
    for (const drop of table) {
        if (!eligible(drop, killer)) {
            continue;
        }
        if (drop.group === undefined) {
            if (roll() < chanceOf(drop.frequency)) dropped.push(drop);
        } else {
            groups.set(drop.group, [...(groups.get(drop.group) ?? []), drop]);
        }
    }
    for (const drops of groups.values()) {
        let at = roll();
        for (const drop of drops) {
            at -= chanceOf(drop.frequency);
            if (at < 0) {
                dropped.push(drop);
                break;
            }
        }
    }
    return dropped;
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
        const item = findItem(drop.itemKey);
        if (!item) {
            logger.error(`Drop table of ${npc.key} names an unknown item ${drop.itemKey}`);
            continue;
        }
        const least = drop.amount ?? 1;
        const amount = randomBetween(least, Math.max(least, drop.amountMax ?? least));
        npc.instance.spawnWorldItem({ itemId: item.gameId, amount }, where, { owner: killer, expires: DROP_EXPIRY_TICKS });
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:npc_death',
    hooks: [{ type: 'npc_death', handler: dropLoot }],
};

export default plugin;
