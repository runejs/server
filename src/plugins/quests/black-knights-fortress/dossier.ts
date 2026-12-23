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
 * exploding_dossier (4551), the explosion dossier_explosion_spotanim (770). The timing is 2009scape's BKFortressPlugin:
 * the reading and the box a tick after Read, the explosion four ticks later, the cooling hands two after that as the
 * box goes. The box's words are the Dossier transcript's (2009scape ends them "3...2...ARG!").
 *
 * The Dossier page: "If the dialogue begins, from reading the dossier, clicking away to move will cancel the paper's
 * destruction." A player who walks off before the explosion keeps it. No sound is known for any of it.
 */
const READING = 4549;
const EXPLOSION = 770;
const COOLING_HANDS = 4551;

// UNVERIFIED (CQ-39): the three waits, 2009scape's alone. A video or a recording of the dossier read would settle them.
const READS_AFTER = 1;
const EXPLODES_AFTER = 4;
const COOLED_AFTER = 2;

const SELF_DESTRUCT = `Infiltrate fortress... sabotage secret weapon... self destruct in 3...2...1...`;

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
        void dialogue([player], [text => SELF_DESTRUCT]);
        await activeWorld.ticks(EXPLODES_AFTER);
        const slot = player.inventory.findIndex(gameId(DOSSIER));
        if (walkedAway || slot === -1) {
            return;
        }
        player.removeItem(slot);
        player.playGraphics({ id: EXPLOSION, height: 0 });
        await activeWorld.ticks(COOLED_AFTER);
        if (player.interfaceState.chatboxWidget) {
            player.interfaceState.closeWidget('chatbox');
        }
        if (!walkedAway) {
            player.playAnimation(COOLING_HANDS);
        }
    } finally {
        watching.unsubscribe();
    }
};
