import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { KHARYRLL } from '@plugins/buttons/ancient-teleports.plugin';
import { Teleports, landingOf, teleportForTablet, teleportQuestLocked } from '@plugins/buttons/magic-teleports.plugin';
import type { CombatSpell } from '@plugins/combat/core/spells';
import { landByTeleport } from '@plugins/items/teleports/crossing';
import { takeItems } from '@plugins/travel/fare';
import { homeOf, ownHomeOf } from './home';
import { kindOf } from './owned-house';
import { piecesOf } from './rooms';
import { TELEPORT_SOUND } from './visits';

/**
 * A house's portal chamber: frames that are directed at a place by the focus between them, for a hundred times the runes of the spell that goes there
 * and five times its experience, and then take whoever walks in there for nothing (Jagex's manual, article 2570, 2 November 2006). "All requirements to
 * use the teleports apply to directing the portals", Kharyrll's from any spellbook (the RuneScape wiki's Portal chamber, 24 July 2008).
 *
 * UNVERIFIED (MF-136): every line and question, and that it is done in building mode only, are 2009scape's; the refusals of level and quest are the
 * spells' own. A film of 2006-07 of a portal directed would settle them.
 *
 * Not here: the scrying pool's Scry, which looks at a place without going there.
 */
const RUNES = 100;
const EXPERIENCE = 5;

interface Destination {
    label: string;
    /** What the spell asks for, and its experience: read once it is wanted, as it needs the server's config. */
    spell: () => { cast: CombatSpell; experience: number };
    landing: () => Position;
    /** The quest that keeps the spell from the player keeps the portal from them. */
    locked: (player: Player) => boolean;
}
const bySpell = (label: string, spell: Teleports): Destination => ({
    label,
    spell: () => teleportForTablet(spell),
    landing: () => landingOf(spell),
    locked: player => teleportQuestLocked(player, spell),
});
/** By the names the data has the frames' looks under; the labels are the portals' own names in the cache, "Kharyll" and all. */
const DESTINATIONS: Record<string, Destination> = {
    varrock: bySpell('Varrock Portal', Teleports.Varrock),
    lumbridge: bySpell('Lumbridge Portal', Teleports.Lumbridge),
    falador: bySpell('Falador Portal', Teleports.Falador),
    camelot: bySpell('Camelot Portal', Teleports.Camelot),
    ardougne: bySpell('Ardougne Portal', Teleports.Ardougne),
    watchtower: bySpell('Yanille Portal', Teleports.Watchtower),
    kharyrll: { label: 'Kharyll Portal', spell: () => KHARYRLL, landing: KHARYRLL.landing, locked: () => false },
};
const FIRST_PAGE = 3;
const PORTALS = ['portal_1', 'portal_2', 'portal_3'];

/** Has the player choose one of these, or null. */
const oneOf = async (player: Player, title: string, offers: [label: string, key: string][]): Promise<string | null> => {
    let chosen: string | null = null;
    const rows = offers.flatMap(([label, key]): [string, DialogueTree] => [label, [execute(() => (chosen = key))]]);
    await dialogue([player], [options => titled(title, rows)]);
    return chosen;
};

const whereTo = async (player: Player): Promise<string | null> => {
    const all = Object.entries(DESTINATIONS).map(([key, { label }]): [string, string] => [label, key]);
    const MORE = 'more';
    const first = await oneOf(player, 'Select one.', [...all.slice(0, FIRST_PAGE), ['More...', MORE]]);
    return first === MORE ? oneOf(player, 'Select one.', all.slice(FIRST_PAGE)) : first;
};

const direct: objectInteractionActionHandler = async ({ player, object }) => {
    const home = ownHomeOf(player);
    const room = home?.roomOf(object);
    if (!home || !room) {
        return;
    }
    if (!home.building) {
        player.sendMessage('You can currently only do this in building mode.');
        return;
    }
    const spot = await oneOf(
        player,
        'Select a portal',
        PORTALS.map((key, at) => [`Portal ${at + 1}`, key]),
    );
    if (!spot) {
        return;
    }
    if (!room.pieces[spot]) {
        player.sendMessage('You must build a portal frame first!');
        return;
    }
    const place = await whereTo(player);
    if (!place) {
        return;
    }
    const { spell, locked } = DESTINATIONS[place];
    const { cast, experience } = spell();
    if (player.skills.magic.level < cast.level) {
        player.sendMessage('Your Magic level is not high enough for this spell.');
        return;
    }
    if (locked(player)) {
        player.sendMessage('You do not have the requirements to direct the portal there.');
        return;
    }
    const runes = Object.entries(cast.runes).map(([rune, amount]): [number, number] => [gameId(rune), amount * RUNES]);
    if (runes.some(([rune, amount]) => player.inventory.amount(rune) < amount)) {
        player.sendMessage('You do not have the required runes to build this portal.');
        return;
    }
    // The house may have changed while the questions stood
    if (ownHomeOf(player) !== home || !home.building || !home.house.rooms.includes(room) || !room.pieces[spot]) {
        return;
    }
    // The runes gone, the portal directed and the experience: one step, so a save has all of it or none
    runes.forEach(([rune, amount]) => void takeItems(player, rune, amount));
    room.directed = { ...room.directed, [spot]: place };
    player.skills.addExp('magic', experience * EXPERIENCE);
    home.showSpot(room, kindOf(room).spots.find(({ key }) => key === spot)!);
};

/** Where each portal leads, by its object. */
const leads = new Map(
    piecesOf('portal_chamber', PORTALS[0]).flatMap(({ looks = {} }) =>
        Object.entries(looks).flatMap(([place, ids]) => ids.map(id => [id, place] as const)),
    ),
);

const enter: objectInteractionActionHandler = ({ player, object }) => {
    if (!homeOf(player) || player.delayManager.isDelayed()) {
        return;
    }
    player.playSound(TELEPORT_SOUND);
    landByTeleport(player, DESTINATIONS[leads.get(object.objectId)!].landing());
};

export default {
    pluginId: 'rs:house_portal_chamber',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: piecesOf('portal_chamber', 'focus').flatMap(({ objects }) => objects),
            options: 'direct-portal',
            walkTo: true,
            handler: direct,
        },
        { type: 'object_interaction', objectIds: [...leads.keys()], options: 'enter', walkTo: true, handler: enter },
    ],
} satisfies ContentPlugin;
