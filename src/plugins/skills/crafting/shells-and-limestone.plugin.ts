import type { ItemOnItemActionHook, itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { statRandom } from '@engine/world/skill-util/stat-random';

/**
 * A chisel on a snail's shell or on limestone, one piece a use (Lost City 289's `craft_snelm` and
 * `craft_limestonebrick`; its 377 has neither).
 */

/** Each blamish shell and the snelm it makes, the round ones and then the pointed (Lost City's `next_obj_stage`). */
export const SHELLS: ReadonlyArray<{ shell: string; snelm: string }> = [
    { shell: 'rs:blamish_myre_shell', snelm: 'rs:myre_snelm' },
    { shell: 'rs:blamish_red_shell', snelm: 'rs:blood_n_tar_snelm' },
    { shell: 'rs:blamish_ochre_shell', snelm: 'rs:ochre_snelm' },
    { shell: 'rs:blamish_blue_shell', snelm: 'rs:bruise_blue_snelm' },
    { shell: 'rs:blamish_bark_shell', snelm: 'rs:broken_bark_snelm' },
    { shell: 'rs:blamish_myre_shell:3355', snelm: 'rs:myre_snelm:3337' },
    { shell: 'rs:blamish_red_shell:3357', snelm: 'rs:blood_n_tar_snelm:3339' },
    { shell: 'rs:blamish_ochre_shell:3359', snelm: 'rs:ochre_snelm:3341' },
    { shell: 'rs:blamish_blue_shell:3361', snelm: 'rs:bruise_blue_snelm:3343' },
];

/** Level and experience are Tip.It's of 11 October 2006 too; the line, animation and sound are recorded. */
const SNELM = { level: 15, xp: 32.5, animation: 1280, sound: 'rs:sound/chisel' };

/**
 * The level, both experiences and the failing below 40 are the OSRS wiki's. The odds are drawn through its two points, a
 * third failing at level 12 and none at 40.
 *
 * UNVERIFIED (CR-2): the lines, Lost City 289's without a source of its own, and silence, for which neither source names a
 * sound. A recording or a 2005-07 video of limestone chiselled would settle both.
 */
const LIMESTONE = { level: 12, xp: 6, smashedXp: 1.5, animation: 1309, odds: [136, 440] } as const;

/** The piece comes the tick after the use reaches the game (OSRS cap1846 t6068/6069, cap90 t6003/6004). */
const PIECE_TICKS = 1;

const theTickAfter = async (player: Player, held: number): Promise<boolean> => {
    try {
        await player.tickQueue.requestTicks({ ticks: PIECE_TICKS, type: QueueType.WEAK });
    } catch {
        return false;
    }
    return player.removeFirstItem(held) !== -1;
};

const chiselShell =
    ({ shell, snelm }: (typeof SHELLS)[number]): itemOnItemActionHandler =>
    async ({ player }) => {
        if (player.skills.getLevel('crafting') < SNELM.level) {
            player.sendMessage(`You need a Crafting level of ${SNELM.level} to craft the shell into a helmet.`);
            return;
        }
        if (!(await theTickAfter(player, gameId(shell)))) {
            return;
        }
        player.giveItem(snelm);
        player.sendMessage('You chisel the shell into a helmet.');
        player.playAnimation(SNELM.animation);
        player.playSound(SNELM.sound);
        player.skills.addExp('crafting', SNELM.xp);
    };

const chiselLimestone: itemOnItemActionHandler = async ({ player }) => {
    const level = player.skills.getLevel('crafting');
    if (level < LIMESTONE.level) {
        void player.sendMessage(`You need a Crafting level of ${LIMESTONE.level} to carve limestone bricks.`, true);
        return;
    }
    if (!(await theTickAfter(player, gameId('rs:limestone')))) {
        return;
    }
    player.playAnimation(LIMESTONE.animation);
    if (statRandom(level, ...LIMESTONE.odds)) {
        player.sendMessage('You use the chisel on the limestone and carve it into a building block.');
        player.giveItem('rs:limestone_brick');
        player.skills.addExp('crafting', LIMESTONE.xp);
    } else {
        player.sendMessage("You're too heavy handed and smash the limestone into bits.");
        player.giveItem('rs:rock');
        player.skills.addExp('crafting', LIMESTONE.smashedXp);
    }
};

const pair = (item: string) => ({ item1: 'rs:chisel', item2: item });

export default {
    pluginId: 'rs:crafting_shells_and_limestone',
    hooks: [
        ...SHELLS.map(each => ({ type: 'item_on_item', items: [pair(each.shell)], handler: chiselShell(each) }) as ItemOnItemActionHook),
        { type: 'item_on_item', items: [pair('rs:limestone')], handler: chiselLimestone } as ItemOnItemActionHook,
    ],
} as ContentPlugin;
