import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { bestPickaxe } from '@plugins/skills/mining/pickaxes';
import { bestAxe } from '@plugins/skills/woodcutting/axes';
import { treeFor } from '@plugins/skills/woodcutting/woodcutting.constants';
import { addRandomEvent, eventOver } from './core/events';
import {
    AXE_HANDLE,
    AXE_TOOLS,
    type HeadFlight,
    PICKAXE_HANDLE,
    PICKAXE_TOOLS,
    headFliesOff,
    landingFor,
    mendsWith,
    toolOf,
} from './core/tools';

/**
 * The head of a pickaxe or an axe flies off as it is swung and lands some tiles away: "Just pick up the head, re-attach it, and
 * away you go", though it "is only hidden from other players for a limited time" (Jagex's article, 2 November 2006). It lies where
 * the player can walk to it. The rest is Lost City 377's (macro_event_lost_pickaxe.rs2, macro_event_lost_axe.rs2).
 */
const flies = (player: Player, flight: HeadFlight | undefined): boolean => {
    const lands = flight && landingFor(player);
    if (!flight || !lands) {
        return false;
    }
    void headFliesOff(player, flight, lands).finally(() => eventOver(player));
    return true;
};

addRandomEvent({
    key: 'pickaxe head',
    comesOf: ({ work }) => work === 'mining',
    begin: player => {
        const tool = toolOf(PICKAXE_TOOLS, bestPickaxe(player)?.itemId);
        return flies(
            player,
            // human_mining_pickaxe_handle, pickaxe_travel_spotanim
            tool && { tool, handle: PICKAXE_HANDLE, animation: 642, graphic: 309, says: 'You swing your pick at the rock.' },
        );
    },
});

addRandomEvent({
    key: 'axe head',
    // Jungle is cut with a machete, which stays whole
    comesOf: ({ work, object }) => work === 'woodcutting' && treeFor(object?.objectId ?? -1)?.tool === 'axe',
    begin: player => {
        const tool = toolOf(AXE_TOOLS, bestAxe(player)?.itemId);
        // human_woodcutting_axe_handle, bronze_taxe_launch
        return flies(player, tool && { tool, handle: AXE_HANDLE, animation: 644, graphic: 43, says: 'You swing your axe at the tree.' });
    },
});

export default {
    pluginId: 'rs:random_event_heads_fly_off',
    hooks: [...mendsWith(PICKAXE_HANDLE, PICKAXE_TOOLS), ...mendsWith(AXE_HANDLE, AXE_TOOLS)],
} satisfies ContentPlugin;
