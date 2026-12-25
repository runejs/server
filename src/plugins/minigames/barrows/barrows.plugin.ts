import type { areaEnterActionHandler } from '@engine/action/pipe/area-enter.action';
import type { areaLeaveActionHandler } from '@engine/action/pipe/area-leave.action';
import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { npcDyingActionHandler } from '@engine/action/pipe/npc-dying.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { widgets } from '@engine/config/config-handler';
import { isPlayer } from '@engine/world/actor/util';
import type { Area } from '@engine/world/map/area';
import { asItFalls } from '@plugins/combat/core/death';
import {
    answerPuzzle,
    cameUp,
    climbLadder,
    climbStairs,
    closeChest,
    data,
    dig,
    loggedIn,
    npcFell,
    openChest,
    openDoor,
    searchChest,
    searchSarcophagus,
    underground,
    wentUnderground,
} from './barrows';
import { BROTHERS } from './barrows-run';

const span = (first: number, last: number): number[] => Array.from({ length: last - first + 1 }, (_, index) => first + index);

const { region, tunnel } = data;
const depths: Area[] = [region.cryptLevel, region.tunnelLevel].map(level => ({
    x: region.minX,
    y: region.minY,
    w: region.maxX - region.minX + 1,
    h: region.maxY - region.minY + 1,
    level,
}));

const entered: areaEnterActionHandler = ({ player, from }) => {
    if (!underground(from)) {
        wentUnderground(player);
    }
};

const left: areaLeaveActionHandler = ({ player, to }) => {
    if (!underground(to)) {
        cameUp(player);
    }
};

const dug: itemInteractionActionHandler = ({ player }) => dig(player);
const stairs: objectInteractionActionHandler = ({ player, object }) => climbStairs(player, object.objectId);
const sarcophagus: objectInteractionActionHandler = ({ player, object }) => searchSarcophagus(player, object.objectId);
const ladder: objectInteractionActionHandler = ({ player }) => climbLadder(player);
const door: objectInteractionActionHandler = ({ player, object }) => openDoor(player, object);
const chest: objectInteractionActionHandler = ({ player, option }) => {
    if (option === 'open') {
        return openChest(player);
    }
    if (option === 'search') {
        return searchChest(player);
    }
    closeChest(player);
};
const puzzle: buttonActionHandler = ({ player, buttonId }) => answerPuzzle(player, buttonId);
// Counted as it falls, not as it is gone: 204 of 205 brothers recorded (OSRS 1694, 1846, 4059)
const dying: npcDyingActionHandler = action => {
    const { npc, killer } = action;
    if (killer && isPlayer(killer)) {
        asItFalls(action, () => npcFell(npc, killer));
    }
};
const init: playerInitActionHandler = ({ player }) => loggedIn(player);

const doors = [...span(tunnel.doorLocs.first, tunnel.doorLocs.last), ...span(tunnel.doorLocs.secondFirst, tunnel.doorLocs.secondLast)];

export default {
    pluginId: 'rs:barrows',
    hooks: [
        { type: 'item_interaction', itemIds: 'rs:spade', widgets: widgets.inventory, options: 'dig', handler: dug },
        {
            type: 'object_interaction',
            objectIds: BROTHERS.map(brother => data.brothers[brother].stairs),
            options: 'climb-up',
            walkTo: true,
            handler: stairs,
        },
        {
            type: 'object_interaction',
            objectIds: BROTHERS.map(brother => data.brothers[brother].sarcophagus),
            options: 'search',
            walkTo: true,
            handler: sarcophagus,
        },
        {
            type: 'object_interaction',
            objectIds: tunnel.ladders.map(entry => entry.loc),
            options: 'climb-up',
            walkTo: true,
            handler: ladder,
        },
        { type: 'object_interaction', objectIds: doors, options: 'open', walkTo: true, handler: door },
        { type: 'object_interaction', objectIds: tunnel.chest.loc, options: ['open', 'search', 'close'], walkTo: true, handler: chest },
        { type: 'button', widgetId: data.puzzle.widget, buttonIds: data.puzzle.answers, handler: puzzle },
        { type: 'npc_dying', handler: dying },
        { type: 'area_enter', areas: depths, handler: entered },
        { type: 'area_leave', areas: depths, handler: left },
        { type: 'player_init', handler: init },
    ],
};
