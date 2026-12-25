import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Interruption } from '@engine/world/actor/interruption';
import { DOSSIER } from './stages';

/**
 * Reading Sir Amik's dossier (9589): the player reads it, it explodes in their hands, and they blow on them to cool
 * them down; the dossier is gone (the OSRS wiki's Dossier page, released with the rework on 7 August 2006). The
 * animations are Jagex's reading_dossier (4549, which shows the held dossier 9590 in the player's hand by itself) and
 * exploding_dossier (4551), the explosion dossier_explosion_spotanim (770) with BK_explosion. On a film of 12 March 2013
 * (RVpmQL_ZljY, read twice: 1:09.8 and 1:27.3) the box, which cannot be clicked away, stands for seven ticks; as it goes
 * the smoke bursts from the player's hands, and the bang follows 0.57 seconds later.
 *
 * The Dossier page: "If the dialogue begins, from reading the dossier, clicking away to move will cancel the paper's
 * destruction." A player who walks off before the explosion keeps it.
 */
const READING = 4549;
const EXPLOSION = 770;
const EXPLODES = 4551;
const BANG = { sound: 'rs:sound/bk_explosion', delay: 28 };

// UNVERIFIED (CQ-39): 2009scape's alone: that film does not show the click. A recording of the dossier read would settle it.
const READS_AFTER = 1;
const EXPLODES_AFTER = 7;

const SELF_DESTRUCT = `Infiltrate fortress... sabotage secret weapon... self destruct in 3...2...ARG!`;

/** What takes the player away from the dossier: walking, or clicking something to walk to. */
const WALKING_AWAY: Interruption[] = ['movement', 'interaction'];

export const readDossier: itemInteractionActionHandler = async ({ player }) => {
    let walkedAway = false;
    const watching = player.interrupted$.subscribe(reason => {
        if (WALKING_AWAY.includes(reason)) {
            walkedAway = true;
        }
    });
    try {
        await activeWorld.ticks(READS_AFTER);
        if (walkedAway) {
            return;
        }
        player.playAnimation(READING);
        void dialogue([player], [text => SELF_DESTRUCT], { held: true });
        await activeWorld.ticks(EXPLODES_AFTER);
        const slot = player.inventory.findIndex(gameId(DOSSIER));
        if (walkedAway || slot === -1) {
            return;
        }
        player.removeItem(slot);
        if (player.interfaceState.chatboxWidget) {
            player.interfaceState.closeWidget('chatbox');
        }
        player.playGraphics({ id: EXPLOSION, height: 0 });
        player.playAnimation(EXPLODES);
        player.playSound(BANG.sound, 1, BANG.delay);
    } finally {
        watching.unsubscribe();
    }
};
