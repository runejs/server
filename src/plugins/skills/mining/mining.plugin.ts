import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { equipmentIndices } from '@engine/config/item-config';
import { colors } from '@engine/util/colors';
import { randomBetween } from '@engine/util/num';
import { colorText } from '@engine/util/strings';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { QueueType } from '@engine/world/actor/tick-queue';
import { type HarvestTool, getBestPickaxe } from '@engine/world/config/harvest-tool';
import { type IHarvestable, getAllOreIds, getOreFromRock, selectWeightedItem } from '@engine/world/config/harvestable-object';
import { soundIds } from '@engine/world/config/sound-ids';
import { objectStillThere } from '@engine/world/map/object-presence';
import { checkForGemBoost } from '@engine/world/skill-util/glory-boost';
import { rollGemType } from '@engine/world/skill-util/harvest-roll';
import { statRandom } from '@engine/world/skill-util/stat-random';
import type { LandscapeObject } from '@runejs/filestore';
import { canMine } from './chance';
import { type Rock, pluginRockFor, pluginRockIds } from './rocks';

/**
 * One swing of the pickaxe every three ticks.
 */
export const MINE_CYCLE_TICKS = 3;

const GEM_ROCK = 2111;

const isGemRock = (rock: LandscapeObject): boolean => rock.objectId === GEM_ROCK;

const hasChargedGlory = (player: Player): boolean => {
    const neckItem = player.equipment.items[equipmentIndices.neck];
    if (!neckItem) {
        return false;
    }
    const itemConfig = findItem(neckItem.itemId);
    return !!itemConfig && itemConfig.key.startsWith('rs:amulet_of_glory:charged_');
};

/**
 * A gem rock's odds scale with the player's level from 28 to 70, and a charged glory triples them.
 */
const gemMiningChance = (player: Player, rock: LandscapeObject, ore: IHarvestable): number => {
    if (!isGemRock(rock)) {
        return ore.baseChance;
    }

    const chance = ore.baseChance + ((player.skills.mining.level - ore.level) * (70 - 28)) / (99 - 40);
    return hasChargedGlory(player) ? chance * 3 : chance;
};

/**
 * The tool level the roll uses. An iron pickaxe or hatchet counts as level 2, as the original plugin had it.
 */
const toolLevelFor = (tool: HarvestTool): number => (tool.itemId === 1349 || tool.itemId === 1267 ? 2 : tool.level - 1);

const oreName = (ore: IHarvestable): string => {
    const itemConfigId = typeof ore.items === 'string' ? ore.items : selectWeightedItem(ore.items);
    const item = findItem(itemConfigId);
    if (!item) {
        throw new Error(`Could not find item with ID ${itemConfigId}`);
    }
    return item.name.toLowerCase().replace(' ore', '');
};

/**
 * Swing after swing, three ticks apart, until the inventory fills, the rock is mined out, or something
 * interrupts the player. Every swing rolls for ore.
 */
const mine = async (player: Player, rock: LandscapeObject, ore: IHarvestable | Rock, tool: HarvestTool): Promise<void> => {
    const own = 'odds' in ore ? ore : null;
    const targetName = oreName(ore);

    while (objectStillThere(player, rock)) {
        if (!player.skills.hasLevel(Skill.MINING, ore.level)) {
            player.sendMessage(`You need a Mining level of ${ore.level} to mine this rock.`, true);
            break;
        }

        if (!player.inventory.has(tool.itemId)) {
            player.sendMessage('You do not have a pickaxe for which you have the level to use.');
            break;
        }

        if (!player.inventory.hasSpace()) {
            player.sendMessage(`Your inventory is too full to hold any more ${targetName}.`, true);
            player.playSound(soundIds.inventoryFull);
            break;
        }

        player.playSound(soundIds.pickaxeSwing, 7, 0);
        player.playAnimation(tool.animation);

        const level = player.skills.mining.level;
        const success = own
            ? statRandom(level, own.odds[0], own.odds[1])
            : canMine({ ...ore, baseChance: gemMiningChance(player, rock, ore) }, toolLevelFor(tool), level);
        if (success) {
            if (!own?.noGems && randomBetween(1, checkForGemBoost(player)) === 1) {
                player.sendMessage(colorText('You found a rare gem.', colors.red));
                player.giveItem(rollGemType());
            } else {
                player.sendMessage(own?.message ?? `You manage to mine some ${targetName}.`);
                const better = own?.better && level >= own.better.level ? own.better.items : null;
                player.giveItem(better ?? (typeof ore.items === 'string' ? ore.items : selectWeightedItem(ore.items)));
            }

            player.skills.addExp(Skill.MINING, ore.experience);

            if (!own?.permanent && randomBetween(0, 100) <= ore.break) {
                player.playSound(soundIds.oreDepeleted);
                const replacement = ore.objects.get(rock.objectId);
                if (replacement) {
                    player.instance.replaceGameObject(replacement, rock, randomBetween(ore.respawnLow, ore.respawnHigh));
                }
                break;
            }
        }

        try {
            await player.tickQueue.requestTicks({ ticks: MINE_CYCLE_TICKS, type: QueueType.WEAK });
        } catch {
            break;
        }
    }

    player.stopAnimation();
};

/**
 * The tick between deciding to mine and the first swing (2004Scape's p_oploc(1) in mining_firstswing).
 */
const FIRST_SWING_DELAY_TICKS = 1;

const action: objectInteractionActionHandler = async details => {
    const { player, object: rock, position } = details;
    const ore = pluginRockFor(rock.objectId) ?? getOreFromRock(rock.objectId);

    if (!ore) {
        player.sendMessage('There is current no ore available in this rock.');
        player.playSound(soundIds.oreEmpty, 7, 0);
        return;
    }

    if (!player.skills.hasLevel(Skill.MINING, ore.level)) {
        player.sendMessage(`You need a Mining level of ${ore.level} to mine this rock.`, true);
        return;
    }

    const tool = getBestPickaxe(player);
    if (!tool) {
        player.sendMessage('You do not have a pickaxe for which you have the level to use.');
        return;
    }

    // The first swing comes a tick after the checks: 2004Scape's mining_firstswing sets the skill clock and queues the
    // op again (p_oploc(1)), so the swing is two ticks after a walk ends and one when the player already stands there
    try {
        await player.tickQueue.requestTicks({ ticks: FIRST_SWING_DELAY_TICKS, type: QueueType.WEAK });
    } catch {
        return;
    }
    player.sendMessage('You swing your pick at the rock.');
    player.face(position);
    await mine(player, rock, ore, tool);
};

export default {
    pluginId: 'rs:mining',
    hooks: [
        {
            type: 'object_interaction',
            options: ['mine'],
            objectIds: [...getAllOreIds(), ...pluginRockIds()],
            walkTo: true,
            handler: action,
        },
    ],
};
