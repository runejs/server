import type { ItemRef } from '@engine/action/hook/hook-refs';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { commandActionHandler } from '@engine/action/pipe/player-command.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { AXES } from '@plugins/skills/woodcutting/woodcutting.constants';
import { openSkillGuide } from '../skill-guides/skill-guides.plugin';
import {
    COMPOST_ITEMS,
    cures,
    digsOut,
    farmOf,
    harvests,
    inspects,
    plantsSeed,
    rakes,
    showsAll,
    showsChanges,
    standsScarecrow,
    timePassesElsewhere,
    treats,
    waters,
} from './acts';
import { hums } from './amulet-of-nature.plugin';
import { crops, hasten, places } from './farm';
import { CANS } from './shed';
import {
    EMPTY_POT,
    POTTING,
    SAPLINGS,
    SECATEURS,
    checks,
    chops,
    digsUpRoots,
    fillsPot,
    picksFruit,
    plantsSapling,
    potsGrow,
    prunes,
} from './trees';

/** Farming's patches (plans/server/review/farming.md): the patches, what is used on them, and time, which goes by for each player's own. */
const PATCHES = [...places.keys()];
const GUIDE = 142;
/** What the cache calls the picking of each fruit, and of berries and spines. */
const PICKS = ['apple', 'banana', 'orange', 'leaf', 'pineapple', 'fruit', 'coconut', 'from', 'spine'].map(what => `pick-${what}`);
/** So often a player's patches are looked over. */
const LOOKS_OVER_TICKS = 10;

const looksAfter = async (player: Player): Promise<void> => {
    let isHere = true;
    player.onLogout(() => {
        isHere = false;
    });
    // What the client is told as it is still logging in may be lost
    await activeWorld.ticks(1);
    if (isHere) {
        hums(player, showsAll(player));
        potsGrow(player, Date.now());
        timePassesElsewhere(player, true);
    }
    while (isHere) {
        await activeWorld.ticks(LOOKS_OVER_TICKS);
        if (isHere) {
            hums(player, showsChanges(player));
            potsGrow(player, Date.now());
            timePassesElsewhere(player, false);
        }
    }
};

/** Whichever object the patch looks like now, by the one that is on the map. */
const patchAt = (objectId: number): string => `rs:object/${objectId}`;

const atPatch =
    (act: (player: Player, patch: string) => Promise<void> | void): objectInteractionActionHandler =>
    ({ player, object }) =>
        act(player, patchAt(object.objectId));

/** Those that go straight into the ground. */
const seeds = new Map([...crops].filter(([, { pot }]) => !pot).map(([name, { seed }]) => [seed, name]));

const used =
    (act: (player: Player, patch: string, item: string) => Promise<void> | void, item: ItemRef): itemOnObjectActionHandler =>
    ({ player, object }) =>
        void act(player, patchAt(object.objectId), String(item));

const TOOLS: [items: ItemRef[], act: (player: Player, patch: string, item: string) => Promise<void> | void][] = [
    [['rs:rake'], rakes],
    [[...seeds.keys()], (player, patch, seed) => plantsSeed(player, patch, seeds.get(seed)!)],
    [COMPOST_ITEMS, treats],
    [CANS, waters],
    [['rs:plant_cure'], cures],
    [['rs:spade'], (player, patch) => digsOut(player, patch, crop => digsUpRoots(player, crop))],
    [[...SAPLINGS.keys()], plantsSapling],
    [[EMPTY_POT], fillsPot],
    [SECATEURS, prunes],
    [AXES.map(({ itemId }) => itemId), chops],
    [['rs:scarecrow'], standsScarecrow],
];

/** `::grow <minutes>`: the operator's own patches are that much further on. */
const grow: commandActionHandler = ({ player, args, isConsole }) => {
    const minutes = Number(args.minutes);
    hasten(farmOf(player), minutes);
    hums(player, showsChanges(player));
    player.sendLogMessage(`Your patches are ${minutes} minutes further on.`, isConsole);
};

export default {
    pluginId: 'rs:farming',
    hooks: [
        { type: 'player_init', handler: ({ player }) => void looksAfter(player) },
        { type: 'object_interaction', objectIds: PATCHES, options: 'inspect', walkTo: true, handler: atPatch(inspects) },
        {
            type: 'object_interaction',
            objectIds: PATCHES,
            options: 'guide',
            walkTo: false,
            handler: ({ player }) => openSkillGuide(player, GUIDE),
        },
        { type: 'object_interaction', objectIds: PATCHES, options: ['harvest', 'pick'], walkTo: true, handler: atPatch(harvests) },
        { type: 'object_interaction', objectIds: PATCHES, options: 'check-health', walkTo: true, handler: atPatch(checks) },
        { type: 'object_interaction', objectIds: PATCHES, options: PICKS, walkTo: true, handler: atPatch(picksFruit) },
        { type: 'object_interaction', objectIds: PATCHES, options: ['chop down', 'chop-down'], walkTo: true, handler: atPatch(chops) },
        ...POTTING.map(potting => ({ type: 'item_on_item' as const, ...potting })),
        ...TOOLS.flatMap(([items, act]) =>
            items.map(item => ({
                type: 'item_on_object' as const,
                objectIds: PATCHES,
                itemIds: item,
                walkTo: true,
                // Two ticks after the last step, at once from beside it: all of 23 recorded in OSRS
                scriptArriveDelay: true,
                handler: used(act, item),
            })),
        ),
        {
            type: 'player_command',
            commands: ['grow'],
            args: [{ name: 'minutes', type: 'number', defaultValue: 5 }],
            handler: grow,
        },
    ],
} satisfies ContentPlugin;
