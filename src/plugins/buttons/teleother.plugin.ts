import type { magiconnpcActionHandler } from '@engine/action/pipe/magic-on-npc.action';
import type { magicOnPlayerActionHandler } from '@engine/action/pipe/magic-on-player.action';
import type { widgetInteractionActionHandler } from '@engine/action/pipe/widget-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { isDying } from '@plugins/combat/core/combat-state';
import { playFightSound } from '@plugins/combat/core/sounds';
import { spellbookOf } from '@plugins/combat/core/spellbook';
import { type CombatSpell, SPELLBOOK_WIDGET, canCast, consumeRunes } from '@plugins/combat/core/spells';
import { landByTeleport } from '@plugins/items/teleports/crossing';
import { type TeleportLook, Teleports, keptFromTeleporting, landingOf, leaveByTeleport } from './magic-teleports.plugin';

/**
 * Teleother (14 March 2005): a spell that asks another player whether they will be teleported. The levels and the runes are the
 * 435 spellbook's, with the experience Jagex's Knowledge Base gives (article 1922, 25 August 2006), and the question is the
 * 435's interface 326. It asks only one who has Accept Aid on (article 2006, 20 December 2006).
 *
 * On film (YouTube, TaeFofClFoM, 22 July 2006): the caster raises their arms as they cast, whatever the other answers, and may
 * cast on one in the middle of a fight; "That player is busy." (2:18) and "That player won't let you teleport them." (1:16);
 * neither costs a rune (eight refusals or more between 5:36 and 7:14, and runes gone for three casts); and two casts came
 * five ticks apart (6:10), where OSRS now has ten between them.
 */
interface Teleother {
    level: number;
    runes: Record<string, number>;
    experience: number;
    place: string;
    to: Teleports;
}

const SPELLS: Record<number, Teleother> = {
    511: {
        level: 74,
        runes: { 'rs:soul_rune': 1, 'rs:law_rune': 1, 'rs:earth_rune': 1 },
        experience: 84,
        place: 'Lumbridge',
        to: Teleports.Lumbridge,
    },
    521: {
        level: 82,
        runes: { 'rs:soul_rune': 1, 'rs:law_rune': 1, 'rs:water_rune': 1 },
        experience: 92,
        place: 'Falador',
        to: Teleports.Falador,
    },
    541: { level: 90, runes: { 'rs:soul_rune': 2, 'rs:law_rune': 1 }, experience: 100, place: 'Camelot', to: Teleports.Camelot },
};
const BUTTONS = Object.keys(SPELLS).map(Number);

const RANGE = 10;
const TICKS_BETWEEN_CASTS = 5;

/** As OSRS records them on NPCs who teleport the player: the Mage of Zamorak and others. */
const CAST = { animation: 1818, graphic: { id: 343, height: 0, delay: 0 }, sound: 199 };
/** The one who goes, recorded on the player: the sound, and the arrival, are any teleport's. */
const LOOK: TeleportLook = { animation: 1816, graphic: { id: 342, height: 92 }, sound: player => player.playSound(200), arriveAt: 3 };

const QUESTION = 326;
const Child = { CASTER: 89, PLACE: 91, ACCEPT: 97, DECLINE: 99 };

/** Where each player has been asked to go. */
const asked = new WeakMap<Player, Teleports>();
const lastCast = new WeakMap<Player, number>();

const busy = (player: Player): boolean =>
    player.interfaceState.hasModalOpen() || player.lock.has('cutscene') || player.delayManager.isDelayed() || isDying(player);

const ask = (player: Player, caster: Player, { place, to }: Teleother): void => {
    player.outgoingPackets.updateWidgetString(QUESTION, Child.CASTER, caster.displayName);
    player.outgoingPackets.updateWidgetString(QUESTION, Child.PLACE, place);
    player.interfaceState.openWidget(QUESTION, { slot: 'screen' });
    asked.set(player, to);
};

const castOn = (player: Player, other: Player, spell: Teleother, button: number): void => {
    const asCast = { key: `teleother:${button}`, level: spell.level, runes: spell.runes } as CombatSpell;
    if (!canCast(player, asCast)) {
        return;
    }
    // Busy before unwilling: on film what looks to be one player was the first, and four seconds later the second
    if (busy(other)) {
        player.sendMessage('That player is busy.');
        return;
    }
    if (!other.settings.acceptAidEnabled) {
        player.sendMessage("That player won't let you teleport them.");
        return;
    }
    consumeRunes(player, asCast);
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    player.skills.addExp(Skill.MAGIC, spell.experience);
    lastCast.set(player, player.tickQueue.currentTick);
    player.face(other);
    player.playAnimation(CAST.animation);
    player.playGraphics(CAST.graphic);
    playFightSound([player, other], CAST.sound);
    ask(other, player, spell);
};

const cast: magicOnPlayerActionHandler = ({ player, otherPlayer, buttonId }) => {
    const spell = SPELLS[buttonId];
    if (!spell || spellbookOf(player) !== 'standard' || player.instance.instanceId !== otherPlayer.instance.instanceId) {
        return;
    }
    player.interact({
        target: { kind: 'actor', actor: otherPlayer },
        approachRange: RANGE,
        arriveDelay: false,
        // Until the last cast is long enough ago
        repeat: true,
        run: () => {
            if (player.tickQueue.currentTick - (lastCast.get(player) ?? Number.NEGATIVE_INFINITY) < TICKS_BETWEEN_CASTS) {
                return true;
            }
            castOn(player, otherPlayer, spell, buttonId);
            return false;
        },
    });
};

// UNVERIFIED (CB-38): the line, as for a Tele Block on an NPC, which the client offers as well
const castOnNpc: magiconnpcActionHandler = ({ player }) => {
    player.sendMessage("You can't use that against an NPC.");
};

/**
 * UNVERIFIED (CW-68): that a Tele Block or the deep Wilderness stops them only as they accept, in the words of their own spells.
 * Jagex's Knowledge Base has it that no teleport but the glory's and the ring of life's goes from past level 20 (article 1700),
 * and that a Tele Block stops every one. A film of either would settle when, and what is said.
 */
const answer: widgetInteractionActionHandler = async ({ player, childId }) => {
    const to = asked.get(player);
    asked.delete(player);
    if (!player.interfaceState.widgetOpen('screen', QUESTION)) {
        return;
    }
    player.interfaceState.closeAllSlots();
    if (childId !== Child.ACCEPT || to === undefined || player.delayManager.isDelayed() || isDying(player)) {
        return;
    }
    const landing = landingOf(to);
    if (!keptFromTeleporting(player, landing) && (await leaveByTeleport(player, LOOK))) {
        landByTeleport(player, landing);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:teleother',
    hooks: [
        { type: 'magic_on_player', widgetIds: [SPELLBOOK_WIDGET], buttonIds: BUTTONS, handler: cast },
        { type: 'magic_on_npc', widgetIds: [SPELLBOOK_WIDGET], buttonIds: BUTTONS, handler: castOnNpc },
        { type: 'widget_interaction', widgetIds: QUESTION, childIds: [Child.ACCEPT, Child.DECLINE], handler: answer },
    ],
};

export default plugin;
