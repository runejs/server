import { setDarkness } from '@engine/interface/fade';
import { eventOver } from './events';
import { throwFar } from './thrown';
import { type Act, visitorTicks, whileThere } from './visitors';

/**
 * A visitor who will not be made a fool of knocks the player out: they fall, all goes dark, and they wake up somewhere else. The sandwich
 * lady's is on film (sandwich-lady.plugin.ts).
 */
const KNOCKED_OUT = 2304;
const LIES_TICKS = 3;
/** All goes dark so soon after the last word. */
const DARK_AFTER = 2;

export const knocksOutWith =
    ({ animation, says }: { animation: number; says?: string }): Act =>
    visit => {
        const { npc, player } = visit;
        visit.over = true;
        visit.done = true;
        npc.interaction.cancel();
        whileThere(visitorTicks(npc, LIES_TICKS + 4).then(() => npc.despawn()));
        void throwFar(player, {
            begins: () => {
                npc.playAnimation(animation);
                player.playAnimation(KNOCKED_OUT);
                if (says) {
                    player.sendMessage(says);
                }
                whileThere(visitorTicks(npc, DARK_AFTER).then(() => setDarkness(player, 4)));
            },
            ticks: LIES_TICKS,
            smoke: false,
            lands: () => {
                player.stopAnimation();
                player.sendMessage('You wake up some time later in a strange place ...');
            },
        }).finally(() => {
            setDarkness(player, 0);
            eventOver(player);
        });
    };
