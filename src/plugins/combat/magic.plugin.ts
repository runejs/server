import type { magiconnpcActionHandler } from '@engine/action/pipe/magic-on-npc.action';
import type { magicOnPlayerActionHandler } from '@engine/action/pipe/magic-on-player.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { attackRefused } from './core/attack-rules';
import { startCombat } from './core/combat-loop';
import { npcDetailsOf } from './core/npc-details';
import { mayAttackNpc } from './core/npc-rules';
import { pvpStrategy } from './core/pvp';
import { canAttackPlayer } from './core/pvp-terms';
import { spellAnswerOf, withstandsCrumbling } from './core/spell-targets';
import { spellbookOf } from './core/spellbook';
import { ANCIENT_SPELLBOOK_WIDGET, SPELLBOOK_WIDGET, canCast, spellByButton } from './core/spells';
import { magic } from './core/strategies/magic';
import { isTeleblocked } from './core/teleblock';

/**
 * A combat spell cast on an NPC from the spellbook: the same single-way rules as a swing, then one cast.
 */
const cast: magiconnpcActionHandler = ({ player, npc, widgetId, buttonId }) => {
    const spell = spellByButton(buttonId, widgetId);
    // Only from the book the player has: the client shows no other, but a packet can name any
    if (!spell || (spell.book ?? 'standard') !== spellbookOf(player)) {
        return;
    }
    // Tele Block: the client offers it on an NPC too (its click mask, 10, has both NPCs and players)
    // UNVERIFIED (CB-38): the line. It is the RuneScape wiki's, written there in October 2021 of the game of that day. A film of the
    // spell tried on a monster before 2007 would settle it.
    if (spell.playersOnly) {
        player.sendMessage("You can't use that against an NPC.");
        return;
    }
    const answer = spellAnswerOf(npc);
    if (answer) {
        answer(player, npc, spell);
        return;
    }
    if (attackRefused(player, npc, 'magic') || !mayAttackNpc(player, npc) || !canCast(player, spell, npc)) {
        return;
    }
    if (spell.undeadOnly && (!npcDetailsOf(npc)?.combat?.undead || withstandsCrumbling(npc))) {
        player.sendMessage('This spell only affects skeletons, zombies, ghosts and shades.');
        return;
    }
    startCombat(player, npc, magic(spell));
};

/**
 * A combat spell cast on another player: the rules of where they stand, then one cast under them.
 */
const castOnPlayer: magicOnPlayerActionHandler = ({ player, otherPlayer, widgetId, buttonId }) => {
    const spell = spellByButton(buttonId, widgetId);
    if (
        !spell ||
        (spell.book ?? 'standard') !== spellbookOf(player) ||
        attackRefused(player, otherPlayer, 'magic') ||
        !canCast(player, spell, otherPlayer) ||
        !canAttackPlayer(player, otherPlayer, 'magic')
    ) {
        return;
    }
    // One already blocked takes no other block until theirs wears off, so none is cast (the words on film: 1A_AITzasxE,
    // 7 October 2005, 3:46)
    if (spell.teleblock && isTeleblocked(otherPlayer)) {
        player.sendMessage('That player is already being affected by this spell.');
        return;
    }
    startCombat(player, otherPlayer, pvpStrategy(player, otherPlayer, magic(spell)));
};

const plugin: ContentPlugin = {
    pluginId: 'rs:combat_magic',
    hooks: [
        { type: 'magic_on_npc', widgetIds: [SPELLBOOK_WIDGET, ANCIENT_SPELLBOOK_WIDGET], handler: cast },
        { type: 'magic_on_player', widgetIds: [SPELLBOOK_WIDGET, ANCIENT_SPELLBOOK_WIDGET], handler: castOnPlayer },
    ],
};

export default plugin;
