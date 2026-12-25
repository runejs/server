import type { areaEnterActionHandler } from '@engine/action/pipe/area-enter.action';
import type { areaLeaveActionHandler } from '@engine/action/pipe/area-leave.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerDeathRulesActionHandler } from '@engine/action/pipe/player-death-rules.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { revive } from '@plugins/combat/core/death';
import { showRedSkull } from '@plugins/combat/core/skull';
import { onObstacle, walkOverTo } from '@plugins/skills/agility/obstacles';
import { DEFEATED } from './defeated';
import { falls, goesOut, keepTime, leavesWorld, settleWith } from './fight-pit';
import {
    CITY_DOOR,
    DOOR_TO_CITY,
    DOOR_TO_PIT,
    ORB,
    PIT,
    PIT_DOOR,
    WAITING_ROOM,
    inPit,
    inWaitingRoom,
    somewhereInWaitingRoom,
} from './pit-places';
import { ORB_PANEL, lookFrom, lookIntoOrb, showNoView, stopViewing } from './viewing-orb';

/** Once they stand in the waiting room. */
const PAID_AFTER_LOGIN = 2;

/** Through a vent door, a tile at a time, to its other side. */
const throughDoor = async (player: Player, to: Position): Promise<void> => {
    player.face(to);
    await onObstacle(player, () => walkOverTo(player, to));
};

const cityDoor: objectInteractionActionHandler = ({ player }) =>
    throughDoor(player, inWaitingRoom(player) ? CITY_DOOR.city : CITY_DOOR.room);

const pitDoor: objectInteractionActionHandler = ({ player }) => {
    if (inPit(player)) {
        return throughDoor(player, PIT_DOOR.room);
    }
    // UNVERIFIED (TZ-12): the words are 2009scape's: one is taken in, "you will be summoned" (Mej-Kah). A film of one trying would settle it
    player.sendMessage('This vent is too hot for you to pass!');
};

const deathRules: playerDeathRulesActionHandler = ({ player, rules }) => {
    if (falls(player)) {
        // "If you die during this minigame, you will retain all of your items" (Jagex's manual, article 1990)
        rules.dropItems = false;
        rules.respawnAt = somewhereInWaitingRoom(player);
        rules.says = DEFEATED;
        // UNVERIFIED (TZ-12): that the winner of a fight is told nothing: no such line is seen in the two films' 200 seconds of fighting
        rules.tellKiller = false;
    }
};

const comesIn: areaEnterActionHandler = () => {
    void keepTime();
};

const leavesPit: areaLeaveActionHandler = ({ player }) => goesOut(player);

/** Nobody comes into the world in the pit: one who left it there is in the waiting room, whole, a champion paid what they had won. */
const onLogin: playerInitActionHandler = ({ player }) => {
    player.onLogout(() => {
        leavesWorld(player);
        showRedSkull(player, false);
    });
    if (inPit(player) && hitpointsOf(player) === 0) {
        revive(player);
    }
    showNoView(player);
    settleWith(player, PAID_AFTER_LOGIN);
    void schedule(1).then(() => {
        if (inPit(player)) {
            player.teleport(somewhereInWaitingRoom(player));
        }
        if (inWaitingRoom(player)) {
            void keepTime();
        }
    });
};

export default {
    pluginId: 'rs:tzhaar_fight_pit',
    hooks: [
        // Before a death saved halfway is finished: one in the pit costs nothing
        { type: 'player_init', priority: 100, handler: onLogin },
        { type: 'area_enter', areas: WAITING_ROOM, handler: comesIn },
        { type: 'area_leave', areas: PIT, handler: leavesPit },
        { type: 'object_interaction', objectIds: DOOR_TO_CITY, options: 'pass', walkTo: true, handler: cityDoor },
        { type: 'object_interaction', objectIds: DOOR_TO_PIT, options: 'pass', walkTo: true, handler: pitDoor },
        { type: 'player_death_rules', handler: deathRules },
        { type: 'object_interaction', objectIds: ORB, options: 'look-into', walkTo: true, handler: ({ player }) => lookIntoOrb(player) },
        {
            type: 'button',
            widgetId: ORB_PANEL.widgetId,
            buttonIds: ORB_PANEL.views,
            handler: ({ player, buttonId }) => lookFrom(player, buttonId),
        },
        {
            type: 'button',
            widgetId: ORB_PANEL.widgetId,
            buttonIds: ORB_PANEL.stop,
            handler: ({ player }) => stopViewing(player),
        },
    ],
} satisfies ContentPlugin;
