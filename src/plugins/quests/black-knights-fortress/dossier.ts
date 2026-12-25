import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Interruption } from '@engine/world/actor/interruption';
import { DOSSIER } from './stages';

/**
 * Reading Sir Amik's dossier (9589): the player reads it, it counts down and explodes in their hands, and they blow on them to cool
 * them down; the dossier is gone (the OSRS wiki's Dossier page, released with the rework on 7 August 2006). The animations are Jagex's
 * reading_dossier (4549, which shows the held dossier 9590 in the player's hand by itself) and exploding_dossier (4551), the explosion
 * dossier_explosion_spotanim (770). The countdown and its ticks are a recording's (OSRS, revision 240), as the TSPS project wrote them down
 * (docs/f2p-falador-parity.md, BlackKnightsFortress.Quest.js at d9d9433).
 *
 * The Dossier page: "If the dialogue begins, from reading the dossier, clicking away to move will cancel the paper's
 * destruction." A player who walks off before the explosion keeps it. No sound is known for any of it.
 */
const READING = 4549;
const EXPLOSION = 770;
const COOLING_HANDS = 4551;

// UNVERIFIED (CQ-39): that it counted down so in 2006. A film of the dossier read would settle it.
/** What the box counts to, and the tick from the reading's beginning at which it does. */
const COUNTDOWN: [number: number, at: number][] = [
    [3, 0],
    [2, 4],
    [1, 6],
];
const EXPLODES_AT = 8;
const BOX_GOES_AT = 9;

const selfDestructIn = (number: number): string => `Infiltrate fortress...\nsabotage secret weapon...\nself destruct in ${number}...`;

/** What takes the player away from the dossier: walking, or clicking something to walk to. */
const WALKING_AWAY: Interruption[] = ['movement', 'interaction'];

export const readDossier: itemInteractionActionHandler = async ({ player }) => {
    let walkedAway = false;
    const watching = player.interrupted$.subscribe(reason => {
        if (WALKING_AWAY.includes(reason)) {
            walkedAway = true;
        }
    });
    let now = 0;
    /** Waits until that tick of the reading: whether the player is still at it, with the dossier. */
    const until = async (tick: number): Promise<boolean> => {
        if (tick > now) {
            await activeWorld.ticks(tick - now);
            now = tick;
        }
        return !walkedAway && player.inventory.has(gameId(DOSSIER));
    };
    try {
        player.playAnimation(READING);
        for (const [number, at] of COUNTDOWN) {
            if (!(await until(at))) {
                return;
            }
            void dialogue([player], [text => selfDestructIn(number)], { held: true });
        }
        if (!(await until(EXPLODES_AT))) {
            return;
        }
        player.removeFirstItem(DOSSIER);
        player.playAnimation(COOLING_HANDS);
        player.playGraphics({ id: EXPLOSION, height: 0, delay: 0 });
        await activeWorld.ticks(BOX_GOES_AT - EXPLODES_AT);
    } finally {
        watching.unsubscribe();
        if (player.interfaceState.chatboxWidget) {
            player.interfaceState.closeWidget('chatbox');
        }
    }
};
