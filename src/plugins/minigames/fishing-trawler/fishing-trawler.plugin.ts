import type { ObjectRef } from '@engine/action/hook/hook-refs';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { plainTalk } from '@plugins/npcs/talk/plain-talk';
import { setNoEventsRule } from '@plugins/random-events/core/events';
import { CATCH, inspectCatch, takeFromCatch } from './catch';
import { atTheHelm, onThePier } from './murphy';
import { planks } from './pier';
import { Murphy, Thing, isByTheWreck, isOnBoard } from './places';
import { BUCKET, bailWith, climbShipsLadder, emptyBucket, fillLeak, inspectNet, pasteOnLeak, ropeOnNet } from './work';
import { climbOnBarrel } from './wreck';

/**
 * The Fishing Trawler of Port Khazard: ten minutes at sea on Murphy's leaking boat, for a share of the catch (Jagex's manual, article 1980, 16 October 2006). Written by
 * plans/server/review/place-fishing-trawler.md; what no source knows is marked where it is.
 */
const objects = (...ids: number[]): ObjectRef[] => ids.map((id): ObjectRef => `rs:object/${id}`);
const NETS = objects(...Thing.nets, ...Thing.rippedNets);

// Nobody comes for those at sea or in the water; while the boat waits at the pier they do (Lost City 377, macro_events.rs2, from film 7-gUR40Nr8M)
setNoEventsRule('fishing-trawler', player => isOnBoard(player) || isByTheWreck(player));

const plugin: ContentPlugin = {
    pluginId: 'rs:fishing_trawler',
    hooks: [
        ...planks,
        plainTalk(Murphy.ashore, onThePier),
        {
            type: 'npc_interaction',
            npcs: [Murphy.dry, Murphy.flooded],
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: atTheHelm,
        },
        {
            type: 'object_interaction',
            objectIds: objects(Thing.ladderUp, Thing.ladderDown),
            options: ['climb-up', 'climb-down'],
            walkTo: true,
            scriptArriveDelay: true,
            handler: climbShipsLadder,
        },
        {
            type: 'object_interaction',
            objectIds: objects(Thing.leak),
            options: 'fill',
            walkTo: true,
            scriptArriveDelay: true,
            handler: fillLeak,
        },
        {
            type: 'item_on_object',
            objectIds: objects(Thing.leak),
            itemIds: 'rs:swamp_paste',
            walkTo: true,
            scriptArriveDelay: true,
            handler: pasteOnLeak,
        },
        { type: 'object_interaction', objectIds: NETS, options: 'inspect', walkTo: true, handler: inspectNet },
        { type: 'item_on_object', objectIds: NETS, itemIds: 'rs:rope', walkTo: true, handler: ropeOnNet },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: BUCKET.empty, options: 'bail-with', handler: bailWith },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: BUCKET.full, options: 'empty', handler: emptyBucket },
        { type: 'object_interaction', objectIds: objects(...Thing.barrels), options: 'climb-on', walkTo: true, handler: climbOnBarrel },
        { type: 'object_interaction', objectIds: objects(Thing.catch), options: 'inspect', walkTo: true, handler: inspectCatch },
        { type: 'item_interaction', widgets: CATCH, options: ['withdraw-1', 'withdraw-all'], handler: takeFromCatch },
    ],
};

export default plugin;
