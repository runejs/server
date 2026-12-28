import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { hideInTheDark } from '@engine/interface/fade';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { takeOne } from '@plugins/items/take-one';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { Sound, onObstacle, walkOverTo } from '@plugins/skills/agility/obstacles';
import { BY_THE_MANHOLE, opensManholeFromBelow } from '@plugins/world/west-ardougne/manhole';
import { edmondSpeaker } from './speakers';
import { Item, Stage, comesTo, isDone, notes, stageOf, wearsMask } from './stages';

/** The pipe that comes up in West Ardougne, and the grill on it. The movements and the rope's sound are the 435's, by Jagex's names. */
export const BY_THE_PIPE = new Position(2514, 9739, 0);
const PULLS_ALONE = 3192;
/** 179 cycles, so it is over within the sixth tick. */
const PULLS_ALONE_TICKS = 6;
const TIES_ROPE = 3191;
/** 104 cycles. */
const TIES_ROPE_TICKS = 4;
const TIE_SOUND = 'rs:sound/plague_attach';
/** plaguecity_human_doublepipesqueeze: it lifts the player over the rim, and stands them up again inside the pipe, unseen in the dark. */
const INTO_PIPE = 3195;
const DARK_FOR = 2;

const facesPipe = async (player: Player): Promise<void> => {
    if (!player.position.equals(BY_THE_PIPE)) {
        await walkOverTo(player, BY_THE_PIPE);
    }
    player.face(new Position(BY_THE_PIPE.x, BY_THE_PIPE.y - 1, 0), false, false, false);
};
const isBeforeGrill = (player: Player): boolean => stageOf(player) >= Stage.dugThrough && stageOf(player) < Stage.openedPipe;

export const triesGrill: objectInteractionActionHandler = async ({ player }) => {
    if (!isBeforeGrill(player)) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    await onObstacle(player, async () => {
        await facesPipe(player);
        player.playAnimation(PULLS_ALONE);
        await waitsThere(player, PULLS_ALONE_TICKS - 1);
    });
    if (!player.inWorld) {
        return;
    }
    notes(player, { triedGrill: true });
    await dialogue([player], [text => `The grill is too secure.\nYou can't pull it off alone.`]);
};

export const tiesRope: itemOnObjectActionHandler = async ({ player }) => {
    if (stageOf(player) !== Stage.dugThrough) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    let isThere = false;
    await onObstacle(player, async () => {
        await facesPipe(player);
        player.playAnimation(TIES_ROPE);
        player.playSound(TIE_SOUND);
        isThere = await waitsThere(player, TIES_ROPE_TICKS - 1);
    });
    if (!isThere || stageOf(player) !== Stage.dugThrough || !takeOne(player, Item.rope)) {
        return;
    }
    comesTo(player, Stage.tiedRope);
    await dialogue([player], [item => [Item.rope, `You tie the end of the rope to the sewer pipe's grill.`]]);
};

export const climbsPipe: objectInteractionActionHandler = async ({ player }) => {
    if (isBeforeGrill(player)) {
        await dialogue([player], [text => `There is a grill blocking your way.`]);
        return;
    }
    if (stageOf(player) < Stage.openedPipe) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    if (!wearsMask(player)) {
        await dialogue(
            [player, edmondSpeaker(player)],
            isDone(player)
                ? [text => `You should wear your gas mask before entering West Ardougne.`]
                : [edmond => [Mood.neutral, `I can't let you enter the city without your gasmask on.`]],
        );
        return;
    }
    await onObstacle(player, async () => {
        await facesPipe(player);
        player.playAnimation(INTO_PIPE);
        player.playSound(Sound.SQUEEZE_IN);
        player.sendMessage('You climb up through the sewer pipe.');
        await hideInTheDark(player, DARK_FOR, () => {
            player.stopAnimation();
            player.teleport(BY_THE_MANHOLE.copy());
            opensManholeFromBelow(player);
        });
    });
};
