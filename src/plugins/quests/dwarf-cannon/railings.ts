import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { dealDamage } from '@plugins/combat/core/hits';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { takeItems } from '@plugins/travel/fare';
import { HAMMER, RAILING, Stage, allAreMended, isMended, mends, stageOf } from './stages';

/** The stockade of the Black Guard's outpost, six of whose railings are broken. */

/** mcannon_hammer_anim, whose three rounds of the hammer are 147 of the client's cycles. */
const HAMMERS = 4190;
const HAMMERS_FOR = 4;
/**
 * Lost City's from Old School's page of the railing, of 256, by the Crafting level.
 *
 * UNVERIFIED (CQ-122): 2009scape has it fail once in five and TSPS once in two; neither names a source. A film of the six being mended would settle it.
 */
const HOLDS = { low: 60, high: 150 };
/** What goes wrong, and what is cried: RuneScape's transcript has the pairs, and 2009scape one of them. */
const MISHAPS = [
    { says: 'Your arm is getting tired.', cries: 'Urrrgh!' },
    { says: 'You cut yourself on the rusty old railing.', cries: 'Oooch!' },
    { says: 'You accidentally crush your hand in the railing.', cries: 'Ow!' },
    { says: 'You wrench your back trying to handle the railings.', cries: 'Gah!' },
];
const HURTS_AT_MOST = 2;

const says = (player: Player, line: string): Promise<boolean> => dialogue([player], [player => [Mood.neutral, line]]);
const allDone = (player: Player): Promise<boolean> => says(player, `I've fixed all these railings now.`);

const goesWrong = (player: Player): void => {
    const { says, cries } = MISHAPS[randomBetween(0, MISHAPS.length - 1)];
    player.sendMessage(says);
    player.forceChat(cries);
    dealDamage(player, { damage: randomBetween(0, HURTS_AT_MOST), unowned: true, atOnce: true });
};

export const inspectsBroken = async ({ player, object }: ObjectInteractionAction | ItemOnObjectAction): Promise<void> => {
    const railing = object.objectId;
    if (isMended(player, railing)) {
        await (allAreMended(player) ? allDone(player) : says(player, `I think I've already fixed this one.`));
        return;
    }
    const isRead = await dialogue([player], [text => `This railing is broken and needs to be replaced.`]);
    if (!isRead || stageOf(player) !== Stage.fixesRailings) {
        return;
    }
    if (!player.inventory.has(RAILING)) {
        await says(player, `I'm not going to be able to fix this without a new railing. Lawgof should have some spare ones.`);
        return;
    }
    // The game's own spelling in Old School's transcript
    player.sendMessage('You attempt to repalce the broken railing...');
    if (!player.inventory.has(HAMMER)) {
        player.sendMessage('You will need a hammer to fix the railings.');
        return;
    }
    player.playAnimation(HAMMERS);
    if (!(await waitsThere(player, HAMMERS_FOR))) {
        return;
    }
    if (!statRandom(player.skills.getLevel('crafting'), HOLDS.low, HOLDS.high)) {
        goesWrong(player);
        return;
    }
    // They lie in the pack as one stack
    if (takeItems(player, gameId(RAILING), 1) === 0) {
        return;
    }
    mends(player, railing);
    player.sendMessage('This railing is now fixed.');
    if (allAreMended(player)) {
        await allDone(player);
    }
};

/** One of the many that never broke. UNVERIFIED (CQ-122): that there is nothing to it before the six are mended; no source has it clicked. */
export const inspectsWhole = async ({ player }: ObjectInteractionAction | ItemOnObjectAction): Promise<void> => {
    if (allAreMended(player)) {
        await allDone(player);
        return;
    }
    player.sendMessage('Nothing interesting happens.');
};

/** A hammer used on one, broken or whole, mends nothing (Old School's wiki, and its transcript). */
export const hammersAt = async ({ player }: ItemOnObjectAction): Promise<void> => {
    await says(player, `That's better, the goblins won't get past this piece of fencing now.`);
};
