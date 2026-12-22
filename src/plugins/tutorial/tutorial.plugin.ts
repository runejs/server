import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { equipmentChangeActionHandler } from '@engine/action/pipe/equipment-change.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { findNpc, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { tabIndex } from '@engine/interface/interface-state';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { defaultPlayerTabWidgets } from '@engine/world/actor/player/player';
import { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { showAttackStyleTab } from '@plugins/combat/attack-styles.plugin';
import { serverConfig } from '@server/game/game-server';
import { Subject } from 'rxjs';
import { take } from 'rxjs/operators';
import { v4 } from 'uuid';
import { harlanDialogueHandler } from './melee-tutor-dialogue';
import { setTutorialProgress, tutorialDialogueAction, tutorialProgress } from './progress';
import { runescapeGuideDialogueHandler } from './runescape-guide-dialogue';
import { tutorialStageHandler } from './stage-handler';

export const tutorialTabWidgetOrder = [
    [tabIndex['settings'], widgets.settingsTab],
    [tabIndex['friends'], widgets.friendsList],
    [tabIndex['ignores'], widgets.ignoreList],
    [tabIndex['emotes'], widgets.emotesTab],
    [tabIndex['music'], widgets.musicPlayerTab],
    [tabIndex['inventory'], widgets.inventory.widgetId],
    [tabIndex['skills'], widgets.skillsTab],
    [tabIndex['equipment'], widgets.equipment.widgetId],
    [tabIndex['combat'], -1],
    // @TODO prayer, magic,
];

export function showTabWidgetHint(
    player: Player,
    tabIndex: number,
    availableTabs: number,
    finalProgress: number,
    helpTitle: string,
    helpText: string,
): void {
    const tabClickEvent = {
        tabIndex,
        event: new Subject<boolean>(),
    };
    player.metadata.tabClickEvent = tabClickEvent;

    dialogue([player], [titled => [helpTitle, helpText]], {
        permanent: true,
    });

    unlockAvailableTabs(player, availableTabs);
    player.outgoingPackets.blinkTabIcon(tabIndex);

    tabClickEvent.event.pipe(take(1)).subscribe(async () => {
        setTutorialProgress(player, finalProgress);
        tabClickEvent.event.complete();
        delete player.metadata.tabClickEvent;
        await tutorialHandler(player);
    });
}

export function unlockAvailableTabs(player: Player, availableTabs?: number): void {
    let doCombatStyleTab = false;

    if (availableTabs === undefined) {
        availableTabs = tutorialTabWidgetOrder.length;
    }
    for (let i = 0; i < availableTabs; i++) {
        if (tutorialTabWidgetOrder[i][1] === -1) {
            doCombatStyleTab = true;
        }
        player.setSidebarWidget(tutorialTabWidgetOrder[i][0], tutorialTabWidgetOrder[i][1]);
    }

    if (doCombatStyleTab) {
        showAttackStyleTab(player);
    }
}

export function npcHint(player: Player, npcKey: string | number): void {
    if (typeof npcKey === 'string') {
        const npc = findNpc(npcKey);
        npcKey = npc.gameId;
    }

    const npc = activeWorld.findNpcsById(npcKey, player.instance.instanceId)[0] || null;

    if (npc) {
        player.outgoingPackets.showNpcHintIcon(npc);
    }
}

export const startTutorial = async (player: Player): Promise<void> => {
    setTutorialProgress(player, 0);

    defaultPlayerTabWidgets().forEach((widgetId: number, tabIndex: number) => {
        if (widgetId !== -1) {
            player.setSidebarWidget(tabIndex, widgetId === widgets.logoutTab ? widgetId : null);
        }
    });

    player.inventory.add('rs:pot');
    player.inventory.add('rs:logs');
    player.inventory.add('rs:bones');
    player.inventory.add('rs:coins');
    player.inventory.add('rs:coins');
    player.inventory.add('rs:coins');
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);

    await dialogue([player], [titled => [`Getting Started`, `\nCreate your character!`]], {
        permanent: true,
    });

    player.interfaceState.openWidget(widgets.characterDesign, {
        slot: 'screen',
    });

    await player.interfaceState.widgetClosed('screen');
};

export async function spawnGoblinBoi(player: Player, spawnPoint: 'beginning' | 'end'): Promise<void> {
    const nearbyGoblins = activeWorld.findNpcsByKey('rs:goblin', player.instance.instanceId);
    if (nearbyGoblins && nearbyGoblins.length > 0) {
        // Goblin is already spawned, do nothing
        return;
    }

    // Spawn the goblin where it needs to be :)
    if (spawnPoint === 'beginning') {
        //const goblin = await world.spawnNpc('rs:goblin', new Position(3219, 3246), 'SOUTH',
        //    0, player.instance.instanceId);
        const goblin = await activeWorld.spawnNpc('rs:goblin', new Position(3221, 3257), 'SOUTH', 0, player.instance.instanceId);

        goblin.pathfinding.walkTo(new Position(3219, 3246), {
            pathingSearchRadius: 16,
            ignoreDestination: false,
        });
    } else {
        await activeWorld.spawnNpc('rs:goblin', new Position(3219, 3246), 'SOUTH', 0, player.instance.instanceId);
    }
}

export async function tutorialHandler(player: Player): Promise<void> {
    const progress = tutorialProgress(player);
    const handler = tutorialStageHandler[progress];

    defaultPlayerTabWidgets().forEach((widgetId: number, tabIndex: number) => {
        if (widgetId !== -1) {
            player.setSidebarWidget(tabIndex, widgetId === widgets.logoutTab ? widgetId : null);
        }
    });

    if (handler) {
        player.outgoingPackets.resetNpcHintIcon();
        await handler(player);
    }
}

function spawnTutors(player: Player): void {
    activeWorld.spawnNpc('rs:runescape_guide', new Position(3230, 3238), 'SOUTH', 2, player.instance.instanceId);
    activeWorld.spawnNpc('rs:melee_combat_tutor', new Position(3219, 3238), 'EAST', 1, player.instance.instanceId);
}

const tutorialInitAction: playerInitActionHandler = async ({ player }) => {
    if (serverConfig.tutorialEnabled && !player.savedMetadata.tutorialComplete) {
        player.instance = new WorldInstance(v4());
        player.metadata.blockObjectInteractions = true;
        spawnTutors(player);
        await tutorialHandler(player);
    } else {
        defaultPlayerTabWidgets().forEach((widgetId: number, tabIndex: number) => {
            if (widgetId !== -1) {
                player.setSidebarWidget(tabIndex, widgetId);
            }
        });
    }
};

const trainingSwordEquipAction: equipmentChangeActionHandler = async ({ player, itemDetails }) => {
    const progress = tutorialProgress(player);

    if (progress === 85) {
        const swordEquipped = player.isItemEquipped(gameId('rs:training_sword'));
        const shieldEquipped = player.isItemEquipped(gameId('rs:training_shield'));

        if ((itemDetails.key === 'rs:training_sword' && shieldEquipped) || (itemDetails.key === 'rs:training_shield' && swordEquipped)) {
            setTutorialProgress(player, 90);
            await tutorialHandler(player);
        }
    }
};

const createCharacterAction: buttonActionHandler = ({ player }): void => {
    player.interfaceState.closeAllSlots();
};

/**
 * The mini tutorial (Tynarus, 2020): a RuneScape Guide and a Melee Combat Tutor in a private copy of Lumbridge, for a
 * new player when `tutorialEnabled` is set. Not a quest: it once borrowed the name Goblin Diplomacy and Demon Slayer's
 * quest-tab line, which the real quests need.
 */
export default {
    pluginId: 'tyn:mini_tutorial',
    hooks: [
        {
            type: 'player_init',
            handler: tutorialInitAction,
        },
        {
            type: 'npc_interaction',
            handler: tutorialDialogueAction(runescapeGuideDialogueHandler, tutorialHandler),
            npcs: 'rs:runescape_guide',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
        },
        {
            type: 'npc_interaction',
            handler: tutorialDialogueAction(harlanDialogueHandler, tutorialHandler),
            npcs: 'rs:melee_combat_tutor',
            options: 'talk-to',
            // Behind his own talk, which passes while the tutorial is on (tutors.plugin.ts)
            priority: -21,
            mayPass: true,
            walkTo: true,
        },
        {
            type: 'equipment_change',
            eventType: 'equip',
            handler: trainingSwordEquipAction,
            itemIds: ['rs:training_sword', 'rs:training_shield'],
        },
        {
            type: 'button',
            widgetId: widgets.characterDesign,
            handler: createCharacterAction,
        },
    ],
};
