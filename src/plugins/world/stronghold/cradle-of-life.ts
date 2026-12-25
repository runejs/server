import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, Emote, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { unlockEmote } from '@plugins/buttons/player-emotes.plugin';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { hasReward, mayBeRewarded, noteReward } from './rewards';

/**
 * The Cradle of Life, at the end of the last floor: a pair of boots of either style and an emote, a new pair for one who lost theirs, and the
 * other style for one who has them. The words are off TV5Xnaa8Kgg of 14 October 2006 and lR35WRKmLxc of 8 July 2006; the sound and the
 * jingle are recorded (OSRS).
 */
const FLOOR = 'death';
const FANCY_BOOTS = 'rs:fancy_boots';
const FIGHTING_BOOTS = 'rs:fighting_boots';
const BOOTS = [FANCY_BOOTS, FIGHTING_BOOTS];
const CHOIR_SOUND = 'rs:sound/sos_choir';
const JINGLE = 'rs:jingle_158';

const TOUCHED: DialogueTree = [text => 'As your hand touches the cradle, you hear a voice in your head of a million dead adventurers...'];

/** Where the player has a pair, and at what slot. */
const boots = (player: Player) =>
    [player.inventory, player.equipment, player.bank]
        .flatMap(container => BOOTS.map(key => ({ container, key, slot: container.findIndex(gameId(key)) })))
        .find(({ slot }) => slot !== -1);

/** What was chosen, said by the player; undefined when they leave off. */
const choose = async <T>(
    player: Player,
    before: DialogueTree,
    title: string,
    choices: [say: string, choice: T][],
): Promise<T | undefined> => {
    let chosen: T | undefined;
    const finished = await dialogue(
        [player],
        [
            ...before,
            options =>
                titled(
                    title,
                    choices.flatMap(([say, choice]) => [
                        say,
                        [
                            player => [Emote.GENERIC, say],
                            execute(() => {
                                chosen = choice;
                            }),
                        ],
                    ]),
                ),
        ],
    );
    return finished ? chosen : undefined;
};

/**
 * UNVERIFIED (SOS-15): that the other pair takes the place of the first, wherever that is, without another word: 2009scape's. A film of
 * the boots swapped would settle it.
 */
const swap = async (player: Player, { container, key, slot }: NonNullable<ReturnType<typeof boots>>): Promise<void> => {
    const swaps = await choose(player, TOUCHED, 'Would you like to swap your boots to the other style?', [
        ["Yes, I'd like the other pair instead please!", true],
        ["No thanks, I'll keep these!", false],
    ]);
    if (swaps && container.items[slot]?.itemId === gameId(key)) {
        container.set(slot, { itemId: gameId(key === FANCY_BOOTS ? FIGHTING_BOOTS : FANCY_BOOTS), amount: 1 });
        player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
        if (container === player.equipment) {
            player.equipmentChanged();
        }
    }
};

export const searchCradle: objectInteractionActionHandler = async ({ player }) => {
    if (!mayBeRewarded(player)) {
        return;
    }
    player.playSound(CHOIR_SOUND);
    const before = hasReward(player, FLOOR);
    const pair = before ? boots(player) : undefined;
    if (pair) {
        await swap(player, pair);
        return;
    }
    const chosen = await choose(
        player,
        [
            ...TOUCHED,
            ...(before ? [text => 'You appear to have lost your boots!'] : []),
            text => '....welcome adventurer... you have a choice....',
            items => [FANCY_BOOTS, FIGHTING_BOOTS, 'You can choose between these two pairs of boots.'],
            text =>
                'They will both protect your feet exactly the same, however they look very different. You can always come back and get another pair if you lose them, or even swap them for the other style!',
        ],
        'Choose your style of boots',
        [
            ["I'll take the colourful ones!", FANCY_BOOTS],
            ["I'll take the fighting ones!", FIGHTING_BOOTS],
        ],
    );
    if (!chosen) {
        return;
    }
    giveOrDrop(player, { itemId: gameId(chosen), amount: 1 });
    noteReward(player, FLOOR);
    unlockEmote(player, 'STAMP');
    player.music.jingle(JINGLE);
    await dialogue(
        [player],
        [
            text =>
                "Congratulations! You have successfully navigated the Stronghold of Security and learned to secure your account. You have unlocked the 'Stamp Foot' emote. Remember to keep your account secure in the future!",
        ],
    );
};
