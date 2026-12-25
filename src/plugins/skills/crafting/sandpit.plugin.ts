import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import * as data from '../../../../data/config/water-sources.json';

/** human_fillbucket_sandpit */
const FILL_ANIMATION = 895;
const SAND_BUCKET = 'rs:sound/sand_bucket';

/**
 * A bucket on a sandpit: one a use, as Lost City 377's glass.rs2 has it (`[label,sand_fill]`), the full one in the first free
 * slot, with his animation and line, which OSRS has too, and OSRS's sound (r227/cap75 t20491).
 *
 * UNVERIFIED (WA-3): that it is one a use, and that the sound was there. OSRS fills every bucket held, one every two ticks;
 * but in April 2007 buckets at a well were filled one a use (YouTube, _YOX1OcqCvI at 4:39). A film of 2005-07 at a sandpit
 * would settle it.
 */
const fillWithSand = ({ player }: ItemOnObjectAction): void => {
    if (player.removeFirstItem(gameId('rs:bucket')) === -1) {
        return;
    }
    player.giveItem(gameId('rs:bucket_of_sand'));
    player.playAnimation(FILL_ANIMATION);
    player.playSound(SAND_BUCKET);
    player.sendMessage('You fill the bucket with sand.');
};

export default {
    pluginId: 'rs:sandpit',
    hooks: [
        {
            type: 'item_on_object',
            objectIds: Object.keys(data.sandpits),
            itemIds: 'rs:bucket',
            walkTo: true,
            // Two ticks after the last step, both recorded (OSRS cap75 t20491, cap1098 t16719); water comes at one
            scriptArriveDelay: true,
            handler: fillWithSand,
        },
    ],
} as ContentPlugin;
