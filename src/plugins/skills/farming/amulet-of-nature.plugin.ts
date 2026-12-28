import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { called, farmOf } from './acts';
import { cropOn, isGrown, patchOf, places } from './farm';

/**
 * The amulet of nature: attuned to one patch at a time, it hums on its wearer's neck whenever what is planted there has grown a stage, is
 * fully grown, or has died, and says how it fares when rubbed (Jagex's manual, 1885, 2 November 2006). That it has to be worn to hum was so
 * until 2023 (the OSRS wiki).
 *
 * The hum's line is on a film of 19 January 2007 (QsoE1191yYY, 0:00).
 *
 * UNVERIFIED (MR-84): its words when rubbed, the OSRS wiki's, some of them of 2018 and 2019; what is said as it is attuned, which is ours; and that it hums
 * at an illness too, which is the wiki's. A film of one rubbed before 2008 would settle them.
 */
const AMULET = 'rs:amulet_of_nature';
/** Jagex's farming_amulet_jingle. */
const HUMS = 'rs:jingle_7';

/** Hums, when the patch it is attuned to is one of those that have changed. */
export const hums = (player: Player, changed: Set<string>): void => {
    const farm = farmOf(player);
    if (farm.attuned && changed.has(farm.attuned) && patchOf(farm, farm.attuned).crop && player.isItemEquipped(AMULET)) {
        player.music.jingle(HUMS);
        player.sendMessage('A low hum resonates from the Amulet of Nature - it seeks audience with you.');
    }
};

const attunes: itemOnObjectActionHandler = ({ player, object }) => {
    const patch = `rs:object/${object.objectId}`;
    farmOf(player).attuned = patch;
    player.sendMessage(`You attune the amulet to the ${called(patch)}.`);
};

const says = (player: Player, attuned: string): string => {
    const patch = patchOf(farmOf(player), attuned);
    const crop = cropOn(patch);
    if (!crop) {
        return 'There is nothing growing in your patch.';
    }
    if (patch.health === 'dead') {
        return 'I am afraid that your patch has died, my friend. I am truly sorry.';
    }
    if (patch.health === 'ill') {
        return 'I am afraid that your patch has succumbed to disease, my friend. You must attend to it immediately, before it dies.';
    }
    return isGrown(patch)
        ? 'Your patch has now grown to fruition, my friend.'
        : `Your patch is growing nicely, free from disease and is at state ${patch.stage + 1}/${crop.stages + 1}.`;
};

const rubbed: itemInteractionActionHandler = async ({ player }) => {
    const { attuned } = farmOf(player);
    if (!attuned || !places.has(attuned)) {
        player.sendMessage('The amulet is not attuned to any of your patches.');
        return;
    }
    await dialogue(
        [player],
        [
            text => `You rub the Amulet of Nature, which says... 'I am bound to your ${called(attuned)} in ${places.get(attuned)!.field}.'`,
            text => says(player, attuned),
        ],
    );
};

export default {
    pluginId: 'rs:amulet_of_nature',
    hooks: [
        { type: 'item_on_object', objectIds: [...places.keys()], itemIds: AMULET, walkTo: true, scriptArriveDelay: true, handler: attunes },
        { type: 'item_interaction', itemIds: AMULET, options: 'rub', handler: rubbed },
    ],
} satisfies ContentPlugin;
