import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Interruption } from '@engine/world/actor/interruption';
import { isDying } from '@plugins/combat/core/combat-state';
import { DOSSIER } from './stages';

/**
 * Reading Sir Amik's dossier (9589): the player reads it, it explodes in their hands, and they blow on them to cool
 * them down; the dossier is gone (the OSRS wiki's Dossier page, released with the rework on 7 August 2006). The
 * animations are Jagex's reading_dossier (4549, which shows the held dossier 9590 in the player's hand by itself) and
 * exploding_dossier (4551), the explosion dossier_explosion_spotanim (770) with
 * BK_explosion.
 *
 * All of it is on film, BWtNP4NQMhs (17 July 2007): the box with the reading, no "Click here to continue" in it, 3:16.8; the box
 * gone 3:20.7; the explosion and the burnt hands 3:21.65. RVpmQL_ZljY (12 March 2013) has it twice, with the game's sound: the box
 * at 1:09.8 and 1:27.3, gone 4.2 seconds later both times, the bang at 1:14.57 and 1:31.98. OSRS counts down in the box instead, and
 * explodes at the same tick.
 *
 * The Dossier page: "If the dialogue begins, from reading the dossier, clicking away to move will cancel the paper's
 * destruction." A player who walks off before the explosion keeps it.
 */
const READING = 4549;
const EXPLOSION = 770;
const BURNT_HANDS = 4551;
const BANG = 'rs:sound/bk_explosion';

// UNVERIFIED (CQ-39): the wait from the click to the reading, 2009scape's alone. A recording of the dossier read would settle it.
const READS_AFTER = 1;
const BOX_SHUTS_AFTER = 7;
const EXPLODES_AFTER = 8;

/** The cache's box of two lines with nothing to click. */
const BOX = 216;
const SELF_DESTRUCT = ['Infiltrate fortress... sabotage secret weapon... self', 'destruct in 3...2...ARG!'];

/** What takes the player away from the dossier: walking, or clicking something to walk to. */
const WALKING_AWAY: Interruption[] = ['movement', 'interaction'];

export const readDossier: itemInteractionActionHandler = async ({ player }) => {
    let walkedAway = false;
    const { x, y, level } = player.position;
    /** Whether they still stand there to read it: neither walked off nor teleported, dead or out of the world. */
    const reads = (): boolean =>
        !walkedAway &&
        player.inWorld &&
        !isDying(player) &&
        player.position.x === x &&
        player.position.y === y &&
        player.position.level === level;
    const watching = player.interrupted$.subscribe(reason => {
        if (WALKING_AWAY.includes(reason)) {
            walkedAway = true;
        }
    });
    try {
        await activeWorld.ticks(READS_AFTER);
        if (!reads()) {
            return;
        }
        player.playAnimation(READING);
        SELF_DESTRUCT.forEach((text, childId) => player.modifyWidget(BOX, { childId, text }));
        player.interfaceState.openWidget(BOX, { slot: 'chatbox' });
        await activeWorld.ticks(BOX_SHUTS_AFTER);
        if (player.interfaceState.chatboxWidget?.widgetId === BOX) {
            // The client is told too: a box that fills the chat area stays up on it otherwise
            player.interfaceState.closeAllSlots();
        }
        await activeWorld.ticks(EXPLODES_AFTER - BOX_SHUTS_AFTER);
        const slot = player.inventory.findIndex(gameId(DOSSIER));
        if (!reads() || slot === -1) {
            return;
        }
        player.removeItem(slot);
        player.playGraphics({ id: EXPLOSION, height: 0 });
        player.playAnimation(BURNT_HANDS);
        player.playSound(BANG);
    } finally {
        watching.unsubscribe();
    }
};
