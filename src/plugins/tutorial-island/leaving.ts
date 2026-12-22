import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { showAttackStyleTab } from '@plugins/combat/attack-styles.plugin';
import { closeTutorial, showAllTabs } from './instructions';
import { endTutorial } from './progress';

/** By the castle in Lumbridge (Lost City 377's tutorial_complete). */
const LUMBRIDGE = new Position(3222, 3222, 0);

/**
 * What every player leaves the island with, whatever they had on it: RuneHQ's guide of 2005 and Lost City 377 have the
 * same list, and the bank's 25 coins are Lost City's, as on film (bank-and-advisor.ts).
 */
const KIT: [item: string, amount: number][] = [
    ['rs:bronze_axe', 1],
    ['rs:tinderbox', 1],
    ['rs:small_fishing_net', 1],
    ['rs:shrimps', 1],
    ['rs:bucket', 1],
    ['rs:pot', 1],
    ['rs:bread', 1],
    ['rs:bronze_pickaxe', 1],
    ['rs:bronze_dagger', 1],
    ['rs:bronze_sword', 1],
    ['rs:wooden_shield', 1],
    ['rs:shortbow', 1],
    ['rs:bronze_arrow', 25],
    ['rs:air_rune', 25],
    ['rs:mind_rune', 15],
    ['rs:water_rune', 6],
    ['rs:earth_rune', 4],
    ['rs:body_rune', 2],
];
const COINS_IN_BANK = 25;

export const leaveIsland = async (player: Player): Promise<void> => {
    endTutorial(player);
    closeTutorial(player);
    player.interfaceState.closeAllSlots();
    player.teleport(LUMBRIDGE.copy());

    player.inventory.clear();
    player.equipment.clear();
    player.bank.clear();
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    player.equipmentChanged();
    KIT.forEach(([item, amount]) => player.giveItem({ itemId: gameId(item), amount }));
    player.bank.add({ itemId: gameId('rs:coins'), amount: COINS_IN_BANK });

    // Every stat back to what its experience gives (stat_reset_all)
    player.skills.values.forEach(({ exp }, skill) => {
        const level = player.skills.getLevelForExp(exp);
        player.skills.setLevel(skill, level);
        player.outgoingPackets.updateSkill(skill, level, exp);
    });
    showAllTabs(player);
    showAttackStyleTab(player);

    // On film: video Ln_NMq4eQss, 9 April 2007, at 4:41
    await dialogue(
        [player],
        [
            text =>
                `Welcome to Lumbridge! To get more help, simply click on the Lumbridge Guide or one of the Tutors - these can be found by looking for the question mark icon on your mini map. If you find you are lost at any time, look for a signpost or use the Lumbridge Home Port spell.`,
        ],
    );
};
