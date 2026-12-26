import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/** Lumbridge Castle's, the Wilderness's and the Fishing Trawler's winches, which do nothing (Lost City 377, OSRS wiki). */
const jammed: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage("It seems the winch is jammed - I can't move it.");
};

/** How far off a workman sees the winch touched (Lost City's `npc_find(coord, digworkman1, 10, 0)`). */
const WORKMAN_SEES = 10;
const WORKMAN = 613;

/**
 * The Dig Site's two winches before the archaeological expert's permit, which is always until The Dig Site is built: a
 * workman steps in, or the sign says it (Lost City 377's `digworkman1_intervene_winch`).
 */
const privateWinch: objectInteractionActionHandler = async ({ player }) => {
    const [workman] = activeWorld.findNearbyNpcsById(player.position, WORKMAN, WORKMAN_SEES * 2 + 1, player.instance.instanceId);
    if (workman) {
        await dialogue(
            [player, { npc: workman, key: 'workman' }],
            [
                workman => [
                    Mood.neutral,
                    "Sorry, this area is private. The only way you'll get to use these is by impressing the archaeological expert up at the centre.",
                ],
                workman => [Mood.bored, 'Find something worthwhile and he might let you use the winches. Until then, get lost!'],
            ],
        );
        return;
    }
    player.sendMessage('There is a sign on the winch.');
    await player.delayManager.applyDelay(1);
    player.sendMessage('Private area - invitation only.');
};

export default {
    pluginId: 'rs:winches',
    hooks: [
        { type: 'object_interaction', objectIds: ['rs:object/255'], options: ['operate'], walkTo: true, handler: jammed },
        {
            type: 'object_interaction',
            objectIds: ['rs:object/2350', 'rs:object/2351'],
            options: ['operate'],
            walkTo: true,
            handler: privateWinch,
        },
    ],
} as ContentPlugin;
