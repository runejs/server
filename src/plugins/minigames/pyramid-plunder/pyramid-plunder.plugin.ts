import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { areaContains } from '@engine/world/map/area';
import { CHAMBERS_FLOOR, TOMB, isOver, leavesTomb, shutsBehind } from './game';
import { URNS, charmsSnake, looksForSnakes, opensSarcophagus, searchesChest, searchesOpen, searchesUrn } from './holds';
import { OUTER_DOORS, searchesDoor } from './pyramid';
import {
    ANY_SCEPTRE,
    sceptreOnMummy,
    sceptreOnSimon,
    sceptreOnTarik,
    startsAtOnce,
    talksToMummy,
    talksToTarik,
    treasureOnSimon,
    treasureOnTarik,
} from './talk';
import { TREASURES } from './treasures';
import { DOORS, asksToLeave, passesSpears, triesDoor } from './ways';

const MUMMY = 'rs:guardian_mummy';
const TARIK = 'rs:tarik:4478';
const SIMON = 'rs:simon_templeton';
const SPEARS = 'rs:object/16517';
/** Out of the chambers, and out of the mummy's tomb and the empty ones, where nobody asks whether one is sure. */
const CHAMBERS_WAY_OUT = 'rs:object/16458';
const TOMBS_WAY_OUT = 'rs:object/16459';
const CHEST = 'rs:object/16537';
const SARCOPHAGUS = 'rs:object/16547';

/** To a quest that speaks through them. */
const GIVES_WAY = { priority: -20, mayPass: true };
const PLUNDER = TREASURES.map(key => gameId(key));
const SCEPTRE_IDS = ANY_SCEPTRE.map(key => gameId(key));

const goesOut: objectInteractionActionHandler = ({ player }) => leavesTomb(player);

/** Whoever left the world in the tomb is outside it when they come back, and their game over. */
const comesBack: playerInitActionHandler = ({ player }) => {
    player.onLogout(() => isOver(player));
    if (areaContains(TOMB, player.position)) {
        leavesTomb(player);
    }
};

export default {
    pluginId: 'rs:pyramid_plunder',
    hooks: [
        { type: 'object_interaction', objectIds: OUTER_DOORS, options: ['search', 'enter'], walkTo: true, handler: searchesDoor },
        { type: 'npc_interaction', npcs: MUMMY, options: 'talk-to', walkTo: true, ...GIVES_WAY, handler: talksToMummy },
        { type: 'npc_interaction', npcs: MUMMY, options: 'start-minigame', walkTo: true, handler: startsAtOnce },
        { type: 'item_on_npc', npcs: MUMMY, itemIds: SCEPTRE_IDS, walkTo: true, handler: sceptreOnMummy },
        { type: 'npc_interaction', npcs: TARIK, options: 'talk-to', walkTo: true, ...GIVES_WAY, handler: talksToTarik },
        { type: 'item_on_npc', npcs: TARIK, itemIds: PLUNDER, walkTo: true, handler: treasureOnTarik },
        { type: 'item_on_npc', npcs: TARIK, itemIds: SCEPTRE_IDS, walkTo: true, handler: sceptreOnTarik },
        { type: 'item_on_npc', npcs: SIMON, itemIds: PLUNDER, walkTo: true, handler: treasureOnSimon },
        { type: 'item_on_npc', npcs: SIMON, itemIds: SCEPTRE_IDS, walkTo: true, handler: sceptreOnSimon },
        { type: 'object_interaction', objectIds: SPEARS, options: 'pass', walkTo: true, handler: passesSpears },
        { type: 'object_interaction', objectIds: DOORS, options: ['pick-lock', 'enter'], walkTo: true, handler: triesDoor },
        { type: 'object_interaction', objectIds: URNS, options: 'search', walkTo: true, handler: searchesUrn },
        { type: 'object_interaction', objectIds: URNS, options: 'check for snakes', walkTo: true, handler: looksForSnakes },
        { type: 'object_interaction', objectIds: URNS, options: 'charm snake', walkTo: true, handler: charmsSnake },
        { type: 'object_interaction', objectIds: CHEST, options: 'search', walkTo: true, handler: searchesChest },
        { type: 'object_interaction', objectIds: SARCOPHAGUS, options: 'open', walkTo: true, handler: opensSarcophagus },
        { type: 'object_interaction', objectIds: SARCOPHAGUS, options: 'search', walkTo: true, handler: searchesOpen },
        {
            type: 'object_interaction',
            objectIds: CHAMBERS_WAY_OUT,
            options: 'leave tomb',
            walkTo: true,
            handler: ({ player }) => asksToLeave(player),
        },
        { type: 'object_interaction', objectIds: TOMBS_WAY_OUT, options: 'leave tomb', walkTo: true, handler: goesOut },
        // However they go, by a spell or the sceptre too, whose first landing is before the mummy: the window shuts as they land (552, t5358)
        { type: 'area_leave', areas: CHAMBERS_FLOOR, handler: ({ player }) => isOver(player) },
        { type: 'area_leave', areas: TOMB, handler: ({ player }) => shutsBehind(player) },
        { type: 'player_death_rules', handler: ({ player }) => isOver(player) },
        { type: 'player_init', handler: comesBack },
    ],
} satisfies ContentPlugin;
