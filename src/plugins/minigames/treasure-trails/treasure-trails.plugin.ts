import { PASS } from '@engine/action/hook/action-hook';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { NpcInteractionActionHook, npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { PlayerInitAction } from '@engine/action/pipe/player-init.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { wrapText } from '@engine/util/strings';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { setDropMaker } from '@plugins/combat/core/drop-makers';
import { setPickupRule } from '@plugins/items/item-rules';
import { Mood } from '@plugins/quests/mesanim';
import { filter } from 'rxjs/operators';
import { opens } from '../../../../data/config/furniture.json';
import { askChallenge, askPuzzle } from './challenges';
import { forgetGuardian, guarded, guardianHook } from './guardian';
import { lockHooks } from './locks';
import { type Challenge, type Scroll, carriedScroll, drawScroll, isTrailItem, levelNames, levels, onTrail, scrollOf } from './scrolls';
import { hasTools } from './tools.plugin';
import { REWARD_SCREEN, digUp, solve, takeRewards } from './trail';

/**
 * Treasure Trails: a scroll some creatures drop says or shows where to search, dig or ask, and there lies the next one, until the last
 * casket opens on the rewards. Lost City 377's game_trail, with what films, Jagex's manual and the RuneScape wiki's guide of late
 * 2006 have; the scrolls and rewards, with where each is from, are in data/config/treasure-trails.json, and the whole list
 * in plans/server/review/treasure-trails.md.
 */

/** The parchment, and the eight lines on it. */
const PARCHMENT = 345;
const FIRST_LINE = 1;
const LINES = 8;
/** split_init(…, 235, 8, q8_full) */
const LINE_WIDTH = 235;
const QUILL = 497;

const DIG = 830;
const DIG_SOUND = 'rs:sound/digspade';
/** A tile beside the spot will do. */
const DIG_REACH = 1;

/** The lines as they stand on the parchment, in its middle: a single one on the fourth (on film: video Yb53SKVt7z8, 16 August 2006, at 2:06). */
export const onParchment = (lines: string[]): string[] => {
    const above = Math.floor((LINES - lines.length) / 2);
    return Array.from({ length: LINES }, (_, line) => lines[line - above] ?? '');
};

const all = levelNames.flatMap(level => levels[level].scrolls);
/** The questions some people have, by the scroll each is on. */
const challenges = new Map<number, Challenge>(
    all.flatMap(({ talk }) => (talk?.challenge ? [[talk.challenge.scroll, talk.challenge]] : [])),
);

const read: itemInteractionActionHandler = ({ player, itemId }) => {
    const { map, text = [] } = scrollOf(itemId)?.scroll ?? challenges.get(itemId)!;
    if (map === undefined) {
        onParchment(text.flatMap(line => wrapText(line, LINE_WIDTH, QUILL))).forEach((line, index) =>
            player.modifyWidget(PARCHMENT, { childId: FIRST_LINE + index, text: line }),
        );
    }
    player.interfaceState.openWidget(map ?? PARCHMENT, { slot: 'screen', multi: false });
};

// UNVERIFIED (MF-97): "another clue!" is on films of 26 November 2006 (yH6YaavzuMc at 0:56, YT_tGdVMjGs at 2:04) and in OSRS; Lost City 377 has
// "another clue scroll!" here too. An older film of a casket opened would settle it.
const openCasket: itemInteractionActionHandler = ({ player, itemId }) =>
    solve(player, scrollOf(itemId)!, itemId, `You've found another clue!`);

const dig: itemInteractionActionHandler = ({ player }) => {
    const trail = carriedScroll(player);
    const { dig: spot, casket, scroll, sextant, guardian } = trail?.scroll ?? {};
    const { x, y, level } = player.position;
    if (!spot || level !== spot.level || Math.max(Math.abs(x - spot.x), Math.abs(y - spot.y)) > DIG_REACH) {
        return PASS;
    }
    // Without the three of them the spade finds nothing (Lost City 377's spade.rs2)
    if (sextant && !hasTools(player)) {
        return PASS;
    }
    player.walkingQueue.clear();
    player.playAnimation(DIG);
    player.playSound(DIG_SOUND);
    if (guardian && guarded(player, scroll!, guardian)) {
        return;
    }
    forgetGuardian(player);
    return digUp(player, scroll!, casket!);
};

const carries = (player: Player, { scroll }: Scroll): boolean => player.inventory.has(scroll);

const searchFor =
    (scroll: Scroll): objectInteractionActionHandler =>
    ({ player }) =>
        carries(player, scroll) ? solve(player, scrollOf(scroll.scroll)!, scroll.scroll, `You've found another clue scroll!`) : PASS;

const askFor =
    (scroll: Scroll): npcInteractionActionHandler =>
    ({ player, npc }) => {
        if (!carries(player, scroll)) {
            return PASS;
        }
        const { mood, line, box, challenge, puzzle } = scroll.talk!;
        if (puzzle) {
            return askPuzzle(player, npc, scroll);
        }
        if (challenge) {
            return askChallenge(player, npc, scroll);
        }
        return (async () => {
            if (
                line !== undefined &&
                !(await dialogue([player, { npc, key: 'them' }], [them => [Mood[mood as keyof typeof Mood], line]]))
            ) {
                return;
            }
            await solve(player, scrollOf(scroll.scroll)!, scroll.scroll, box);
        })();
    };

/** A chest or drawers standing open is another object; the chests give up what is in them as they are opened. */
const searchHook = (scroll: Scroll): ObjectInteractionActionHook => {
    const { object, x, y, level, beside = [] } = scroll.search!;
    const chest = opens.chests.find(({ closed }) => closed === object);
    const drawers = opens.drawers.find(({ closed }) => closed === object);
    return {
        type: 'object_interaction',
        objectIds: [chest ? object : undefined, chest?.open, drawers?.open, chest || drawers ? undefined : object].flatMap(id =>
            id === undefined ? [] : [`rs:object/${id}` as const, ...beside.map(other => `rs:object/${other.object}` as const)],
        ),
        options: chest ? ['open', 'search'] : 'search',
        at: [{ x, y, level }, ...beside.map(other => ({ x: other.x, y: other.y, level }))],
        walkTo: true,
        first: true,
        handler: searchFor(scroll),
    };
};

const talkHook = (scroll: Scroll): NpcInteractionActionHook => ({
    type: 'npc_interaction',
    npcs: scroll.talk!.npc,
    options: 'talk-to',
    walkTo: true,
    first: true,
    handler: askFor(scroll),
});

const loggedIn = ({ player }: PlayerInitAction): void => {
    takeRewards(player);
    player.interfaceState.closed
        .pipe(filter(({ widget }) => widget?.widgetId === REWARD_SCREEN.widgetId))
        .subscribe(() => takeRewards(player));
};

// UNVERIFIED (MF-96): the line is OSRS's. That a second is refused is Jagex's own (manual 1989, 5 November 2006). A film of one would settle it.
setPickupRule('treasure-trails', (player, itemId) =>
    isTrailItem(itemId) && onTrail(player) ? ['You already have a clue scroll.'] : undefined,
);

for (const level of levelNames) {
    setDropMaker(`rs:clue_scroll_${level}`, killer =>
        onTrail(killer) ? null : { itemId: drawScroll(killer, level, random).scroll, amount: 1 },
    );
}

const plugin: ContentPlugin = {
    pluginId: 'rs:treasure_trails',
    hooks: [
        {
            type: 'item_interaction',
            itemIds: [...all.map(({ scroll }) => scroll), ...challenges.keys()],
            widgets: widgets.inventory,
            options: 'read',
            handler: read,
        },
        {
            type: 'item_interaction',
            itemIds: all.flatMap(({ casket }) => casket ?? []),
            widgets: widgets.inventory,
            options: 'open',
            handler: openCasket,
        },
        // Ahead of whatever else a spade digs for, which gets every dig that is not on the spot
        {
            type: 'item_interaction',
            itemIds: 'rs:spade',
            widgets: widgets.inventory,
            options: 'dig',
            priority: 2,
            mayPass: true,
            handler: dig,
        },
        ...all.filter(({ search }) => search && !search.lock && !search.opens).map(searchHook),
        ...lockHooks(all),
        guardianHook(player => carriedScroll(player)?.scroll.scroll),
        ...all.filter(({ talk }) => talk).map(talkHook),
        { type: 'player_init', handler: loggedIn },
    ],
};

export default plugin;
