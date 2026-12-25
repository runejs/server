import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { blockAnimationFor } from '@plugins/combat/core/attack-styles';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { STUNNED_GRAPHIC, Seq, ThievingSound, thievingLevel } from '@plugins/skills/thieving/thieving';

/**
 * The Desert Phoenix by the Ruins of Uzer (11 April 2005), whose tail-feather makes The Golem's pen: a level 25 theft that
 * asks nothing of the quest (Lost City 377's golem_phoenix.rs2). The theft is OSRS capture 3333's, line, animation and sound, and the
 * failure capture 1788's (t4360 to 4363).
 *
 * UNVERIFIED (OO-9): the odds, which Lost City took from a warrior's pocket; and how long it stuns, a warrior's too: the one recorded
 * was over by the eighth tick. Recordings of more failed grabs would settle both.
 */
const FEATHER = 'rs:phoenix_feather';
const PEN = 'rs:phoenix_quill_pen';
const LEVEL = 25;
const XP = 26;
const ODDS = { low: 100, high: 240 };
const STUN_TICKS = 8;
const STUN_DAMAGE = 1;
/** firebird_attack */
const PECK_ANIMATION = 115;
const SQUAWK_SOUND = 'rs:sound/terrorbird_attack';

/** One feather or pen to a player, wherever they keep it. */
const hasOne = (player: Player): boolean => [FEATHER, PEN].some(key => player.inventory.has(gameId(key)) || player.bank.has(gameId(key)));

const grabFeather: npcInteractionActionHandler = async ({ player, npc }) => {
    if (hasOne(player)) {
        player.sendMessage('You already have a phoenix tail-feather.');
        return;
    }
    if (thievingLevel(player) < LEVEL) {
        await dialogue([player], [text => `You need to be a level ${LEVEL} thief to grab the phoenix's tail-feather.`]);
        return;
    }
    player.sendMessage("You attempt to grab the phoenix's tail-feather.");
    await player.delayManager.scriptDelay(0);

    if (statRandom(thievingLevel(player), ODDS.low, ODDS.high)) {
        giveOrDrop(player, { itemId: gameId(FEATHER), amount: 1 });
        player.playAnimation(Seq.PICKPOCKET);
        player.playSound(ThievingSound.PICK);
        player.skills.addExp('thieving', XP);
        player.sendMessage('You grab a tail-feather.');
        return;
    }
    npc.say('Squawk!');
    player.playSound(SQUAWK_SOUND);
    player.sendMessage('You fail to grab the feather.');
    await player.delayManager.scriptDelay(0);
    npc.face(player, false);
    player.playGraphics(STUNNED_GRAPHIC);
    player.playAnimation(blockAnimationFor(player));
    npc.playAnimation(PECK_ANIMATION);
    player.playSound(ThievingSound.STUNNED);
    dealDamage(player, { damage: STUN_DAMAGE, atOnce: true });
    player.sendMessage("You've been stunned!");
    await player.delayManager.applyDelay(STUN_TICKS);
};

const plugin: ContentPlugin = {
    pluginId: 'rs:desert_phoenix',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:desert_phoenix', options: 'grab-feather', walkTo: true, handler: grabFeather }],
};

export default plugin;
