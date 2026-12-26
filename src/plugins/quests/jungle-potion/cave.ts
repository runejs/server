import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';

/**
 * The cave in the northern cliffs where the rogue's purse grows, open to anybody: every line and tick of the way in and out is recorded (OSRS,
 * 73 t2634 to t2703 and 75 from t1203), with no movement, no sound and no fade; to stay outside is Lost City 377's.
 */
const IN_THE_CAVE = new Position(2830, 9520, 0);
const BY_THE_CLIFF = new Position(2823, 3120, 0);

const takes = (player: Player, to: Position) => execute(() => player.teleport(to.copy()));

export const searchRocks: objectInteractionActionHandler = async ({ player }) => {
    await dialogue(
        [player],
        [
            text => 'You search the rocks... You find an entrance into some caves.',
            options =>
                titled('Would you like to enter the caves?', [
                    `Yes, I'll enter the cave.`,
                    [
                        text => 'You decide to enter the caves. You climb down several steep rock faces into the cavern below.',
                        takes(player, IN_THE_CAVE),
                    ],
                    `No thanks, I'll give it a miss.`,
                    [text => 'You decide to stay where you are!'],
                ]),
        ],
    );
};

export const climbHandHolds: objectInteractionActionHandler = async ({ player }) => {
    await dialogue([player], [text => 'You attempt to climb the rocks back out.', takes(player, BY_THE_CLIFF)]);
};
