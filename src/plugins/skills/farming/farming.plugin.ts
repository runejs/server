import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { commandActionHandler } from '@engine/action/pipe/player-command.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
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
    treats,
    waters,
} from './acts';
import { crops, hasten, places } from './farm';
import { CANS } from './shed';

/** Farming's patches (plans/server/review/farming.md): the patches, what is used on them, and time, which goes by for each player's own. */
const PATCHES = [...places.keys()];
const GUIDE = 142;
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
        showsAll(player);
    }
    while (isHere) {
        await activeWorld.ticks(LOOKS_OVER_TICKS);
        if (isHere) {
            showsChanges(player);
        }
    }
};

/** Whichever object the patch looks like now, by the one that is on the map. */
const patchAt = (objectId: number): string => `rs:object/${objectId}`;

const atPatch =
    (act: (player: Player, patch: string) => Promise<void> | void): objectInteractionActionHandler =>
    ({ player, object }) =>
        act(player, patchAt(object.objectId));

const seeds = new Map([...crops].map(([name, { seed }]) => [seed, name]));

const used =
    (act: (player: Player, patch: string, item: string) => Promise<void> | void, item: string): itemOnObjectActionHandler =>
    ({ player, object }) =>
        void act(player, patchAt(object.objectId), item);

const TOOLS: [items: string[], act: (player: Player, patch: string, item: string) => Promise<void> | void][] = [
    [['rs:rake'], rakes],
    [[...seeds.keys()], (player, patch, seed) => plantsSeed(player, patch, seeds.get(seed)!)],
    [COMPOST_ITEMS, treats],
    [CANS, waters],
    [['rs:plant_cure'], cures],
    [['rs:spade'], digsOut],
    [['rs:scarecrow'], standsScarecrow],
];

/** `::grow <minutes>`: the operator's own patches are that much further on. */
const grow: commandActionHandler = ({ player, args, isConsole }) => {
    const minutes = Number(args.minutes);
    hasten(farmOf(player), minutes);
    showsChanges(player);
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
        ...TOOLS.flatMap(([items, act]) =>
            items.map(item => ({
                type: 'item_on_object' as const,
                objectIds: PATCHES,
                itemIds: item,
                walkTo: true,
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
