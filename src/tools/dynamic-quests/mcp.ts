import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { AdminClient } from '../../harness/live';
import { outputStream } from '../item-config/output';

/**
 * `runejs-quests`: the dynamic quests' game-master and keeper tools for Claude seats, one tool per `dq_*` admin op
 * of a running game server. All logic lives in the server's quest service; this only forwards. See
 * docs/DYNAMIC-QUESTS.md#mcp-tools.
 *
 * The server's admin channel must be open (`adminPort` in its config). The port comes from `RUNEJS_ADMIN_PORT`
 * (default 43590) and the host from `RUNEJS_ADMIN_HOST` (default loopback).
 *
 *   claude mcp add runejs-quests -e RUNEJS_ADMIN_PORT=43590 -- npm --prefix /path/to/server run -s quests:mcp
 */

const json = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] });

const GAME_MASTER =
    'You are a game master for a dynamic quest: players reach frontiers (an option or an action nobody has written a beat for), and you write the beat. ';

/** Sends one admin op and returns its result. */
export type AdminCall = (op: string, params?: Record<string, unknown>) => Promise<unknown>;

export const createQuestServer = (adminCall: AdminCall): McpServer => {
    const server = new McpServer({ name: 'runejs-quests', version: '0.1.0' });
    const call = async (op: string, params: Record<string, unknown> = {}) => json(await adminCall(op, params));

    server.registerTool(
        'dq_next_frontier',
        {
            description: `${GAME_MASTER}Claims the most urgent open frontier (a player waiting first, then prefetches, oldest first), for one player or any, and returns it with its context pack: the saga, the player's state and path, the beat it follows, its neighbours, the flags in use, the beat schema and the rules. Returns null when nothing is open. Answer with dq_stage_beat, or give it back with dq_defer.`,
            inputSchema: { player: z.string().optional() },
        },
        ({ player }) => call('dq_next', player ? { player } : {}),
    );

    server.registerTool(
        'dq_context',
        {
            description: 'The context pack for one frontier, as dq_next_frontier returns it, without claiming it.',
            inputSchema: { frontier: z.string() },
        },
        ({ frontier }) => call('dq_context', { frontier }),
    );

    server.registerTool(
        'dq_stage_beat',
        {
            description:
                "Stages one beat (JSON matching the context's schema) as the answer to a frontier. The server checks that it answers exactly that frontier, holds for the player, moves the quest at most one act, and validates with the rest of the quest; on any problem nothing is staged and the errors say what to fix. A staged beat plays for that player at once; the keeper decides whether it becomes canon for everyone.",
            inputSchema: { frontier: z.string(), beat: z.record(z.string(), z.unknown()) },
        },
        ({ frontier, beat }) => call('dq_stage', { frontier, beat }),
    );

    server.registerTool(
        'dq_defer',
        {
            description:
                'Gives a frontier back without a beat, with the reason: for example the story needs a mechanic the beat vocabulary lacks (say which), or it cannot be answered without contradicting the saga. The cast member keeps deflecting until someone answers it. It comes back to a game master after 30 minutes, then 2 hours, 8 hours and a day each time it is given back again, and at once when the quest changes (a merge, a superseded beat, an item, a reload that changed it) or the player moves on in the quest. If you know what it waits for, say so with until: "after act 2" (it comes back only once the player is in act 2) or a time (an ISO date), which replaces the wait.',
            inputSchema: { frontier: z.string(), reason: z.string(), until: z.string().optional() },
        },
        ({ frontier, reason, until }) => call('dq_defer', until ? { frontier, reason, until } : { frontier, reason }),
    );

    server.registerTool(
        'dq_frontiers',
        {
            description:
                "Lists frontiers, optionally for one player or in one status: queued, claimed, staged, deferred, or ruling (waiting on the keeper's decision about another player's staged beat that answers it). Only those of quests loaded now; parked: true lists instead those of quests a reload dropped, which wait out of every queue until their quest loads again.",
            inputSchema: {
                player: z.string().optional(),
                status: z.enum(['queued', 'claimed', 'staged', 'deferred', 'ruling']).optional(),
                parked: z.boolean().optional(),
            },
        },
        ({ player, status, parked }) =>
            call('dq_frontiers', { ...(player ? { player } : {}), ...(status ? { status } : {}), ...(parked ? { parked } : {}) }),
    );

    server.registerTool(
        'dq_plant',
        {
            description:
                'Plants a story in one object near a cast member (one of the context pack\'s `nearby` objects): a beat whose entry is { "on": { "object": <id>, "at": { "x", "y", "level" }, "option": "Search" }, "acts": [...], "when": [...] }, with text or player lines only (no cast member is there). It is staged for that player and goes to the keeper like any beat. Plant rarely: only where the story you are writing points (Lancelot\'s dragon tale and the bookcase beside him), never to make the world busier. Objects never make frontiers; an unplanted object stays ordinary.',
            inputSchema: { quest: z.string(), player: z.string(), beat: z.record(z.string(), z.unknown()) },
        },
        ({ quest, player, beat }) => call('dq_plant', { quest, player, beat }),
    );

    server.registerTool(
        'dq_supersede',
        {
            description:
                'Keeper: replaces a canon beat with a new version, written straight into canon. The new beat names the old in `supersedes`, keeps its entry, and keeps the option ids that already lead somewhere; use it to add an option players would plainly want ("What\'s a horse?" in a tale that mentions one) or to fix a line. Later players get the new version; a conversation in the old one carries on.',
            inputSchema: { quest: z.string(), beat: z.record(z.string(), z.unknown()) },
        },
        ({ quest, beat }) => call('dq_supersede', { quest, beat }),
    );

    server.registerTool(
        'dq_observations',
        {
            description:
                'Keeper: what players did in the quest\'s areas, recorded and never answered on the spot. Returns `world` (the areas), `signals` (the interactions you have not seen yet, and players standing just outside an area in several sessions: why the director woke you) and `recorded` (the busiest of everything else, most sessions first). Each entry has a `key`, `kind` (npc, object, use, pickup, drop, kill, pass, visit), what it was done to, `sessions`, `players`, the quest `acts` they were in, and `inside`: false means just outside an area. An NPC outside the cast signals on every interaction, so weigh each: if it points somewhere the story could go, propose it (a cast change goes to the user). Every object interaction signals too: decide which objects matter, and mark the ordinary ones "uninteresting" with dq_settle so they stay quiet. Players repeatedly just outside an area mean the area should grow (dq_area). Settle every signal with dq_settle, or it will be raised again.',
            inputSchema: { quest: z.string(), limit: z.number().int().positive().optional() },
        },
        ({ quest, limit }) => call('dq_observations', { quest, ...(limit ? { limit } : {}) }),
    );

    server.registerTool(
        'dq_settle',
        {
            description:
                'Keeper: marks a signal from dq_observations as looked at, with a one-line note of why: "ignored" or "acted" (quiet until the next interaction), or, for an object or item only, "uninteresting" (that object, in that area, never signals again, whatever is done to it). NPCs cannot be marked uninteresting: they always signal.',
            inputSchema: { quest: z.string(), key: z.string(), verdict: z.enum(['ignored', 'acted', 'uninteresting']), note: z.string() },
        },
        ({ quest, key, verdict, note }) => call('dq_settle', { quest, key, verdict, note }),
    );

    server.registerTool(
        'dq_area',
        {
            description:
                'Keeper: adds an area to the quest\'s world, or redraws the one with the same id: { "id", "description", "from": { "x", "y" } (south-west corner), "to": { "x", "y" } (north-east corner), "levels"?: [0, 1, 2] }. Corners are inclusive; keep them on 8-tile chunk edges (from a multiple of 8, to one less than a multiple of 8). Grow an area when signals show players going just outside it; shrink one whose parts nobody visits. At most 192 tiles across. Written to world.json at once; commit it like a merged beat.',
            inputSchema: { quest: z.string(), area: z.record(z.string(), z.unknown()) },
        },
        ({ quest, area }) => call('dq_area', { quest, area }),
    );

    server.registerTool(
        'dq_world',
        {
            description:
                "Keeper: the saga's places, the quest's world (areas and homes), and every cast member as they stand in the shared world: `standing` (their tile), `home` (the one you gave them, or null where the game spawned them) and `around` (the names of objects within six tiles). Use it to see whether each cast member stands somewhere their beats and the saga fit.",
            inputSchema: { quest: z.string() },
        },
        ({ quest }) => call('dq_world', { quest }),
    );

    server.registerTool(
        'dq_home',
        {
            description:
                'Keeper: moves a cast member to where the story says they belong, for everyone, at once: { "at": { "x", "y", "level" }, "radius"?: tiles they wander (0 to 10), "reason": what in the saga or beats puts them there }. `home` omitted sends them back where the game spawned them. The tile must be inside one of the quest\'s areas and open floor; prefer a saga place or a spot beside the objects their beats name. Use it when a cast member plainly stands in the wrong place (the knight who waters the chapel lilies standing by the Round Table), not to rearrange the world. Written to world.json at once; commit it like a merged beat.',
            inputSchema: {
                quest: z.string(),
                role: z.string(),
                home: z
                    .object({
                        at: z.object({ x: z.number().int(), y: z.number().int(), level: z.number().int() }),
                        radius: z.number().int().optional(),
                        reason: z.string(),
                    })
                    .optional(),
            },
        },
        ({ quest, role, home }) => call('dq_home', { quest, role, ...(home ? { home } : {}) }),
    );

    server.registerTool(
        'dq_item',
        {
            description:
                'Keeper: adds one of the quest\'s own items to the saga, or changes one (by `id`): a copy of an existing item, with its own name, examine, colours and options, so only the quest hands it out and only it counts (any steel helm is not Lancelot\'s grail). { "id", "clone": an item key such as rs:steel_med_helm, "name"?, "examine"?, "colours"?: [[from, to]] 16-bit HSL pairs replacing the clone\'s, "options"?: five inventory options with null for none, "value"?, "stackable"?, "weight"?, "wearable"?: false for a wearable clone only to be carried, "replaces"?: { "item": the plain item an earlier version of the quest gave, "acts": [..], "when"?: [conditions] } so a player still holding it and owed this one has it swapped once at login, "equipment"?: stats over those of the clone { requirements: { skills }, offensive: { stab, slash, crush, magic, ranged, speed }, defensive, skill: { strength, prayer, ranged_strength, magic_damage }, weapon: { style, animations: { attack, block }, attack_range } }, within what the items of the game in that slot have (above the best of them comes back as a warning, your call), "as": what it is in the story }. No new models: pick a clone that looks right and recolour it. It exists at once for everyone, with a permanent id; an item\'s clone cannot change once it exists (declare a new one). Beats give it by its id. Written to saga.json and ids.json at once; commit both like a merged beat.',
            inputSchema: {
                quest: z.string(),
                item: z.object({
                    id: z.string(),
                    clone: z.string(),
                    name: z.string().optional(),
                    examine: z.string().optional(),
                    colours: z.array(z.tuple([z.number().int(), z.number().int()])).optional(),
                    options: z.array(z.string().nullable()).optional(),
                    value: z.number().int().optional(),
                    stackable: z.boolean().optional(),
                    weight: z.number().optional(),
                    wearable: z.boolean().optional(),
                    replaces: z
                        .object({
                            item: z.string(),
                            acts: z.array(z.number().int()),
                            when: z.array(z.record(z.string(), z.unknown())).optional(),
                        })
                        .optional(),
                    equipment: z
                        .object({
                            requirements: z.object({ skills: z.record(z.string(), z.number().int()) }).optional(),
                            offensive: z.record(z.string(), z.number().int()).optional(),
                            defensive: z.record(z.string(), z.number().int()).optional(),
                            skill: z.record(z.string(), z.number().int()).optional(),
                            weapon: z
                                .object({
                                    style: z.string().optional(),
                                    animations: z.record(z.string(), z.unknown()).optional(),
                                    attack_range: z.number().int().optional(),
                                })
                                .optional(),
                        })
                        .optional(),
                    as: z.string(),
                }),
            },
        },
        ({ quest, item }) => call('dq_item', { quest, item }),
    );

    server.registerTool(
        'item_edit',
        {
            description:
                'Keeper or operator: changes a static item (rs:, or one added live, <namespace>:) on the running server, for everyone, at once. { key, edit }: edit is a part of the item config, laid over it, fields given replacing what an earlier edit said: examine, weight, tradable, equipment_data (stats; the slot stays), cache { name, value, members, inventory_options (five, null for none), ground_options, colours ([[from, to]] HSL pairs), model (inventory model id and camera), wear (worn model ids) }. Models must already exist; noting, stack sizes and stackable cannot change live (a new item is item_add). Weapon data is checked: the style must be a combat style, animations ones the game has, special_attack.key a special the server performs; whoever wields it gets the new combat tab. Clients see the new look at once; stats apply to anyone wearing it. Kept in item-edits.json beside the quests: commit it like a merged beat (canon.sh pull); a developer folds it into the item files with items fold-edits.',
            inputSchema: { key: z.string(), edit: z.record(z.string(), z.unknown()) },
        },
        ({ key, edit }) => call('item_edit', { key, edit }),
    );

    server.registerTool(
        'item_edit_remove',
        {
            description:
                'Keeper or operator: takes back a live edit of a static item; it is its committed self again, for everyone, at once.',
            inputSchema: { key: z.string() },
        },
        ({ key }) => call('item_edit_remove', { key }),
    );

    server.registerTool('item_edits', { description: 'Every live edit of a static item, by key.', inputSchema: {} }, () =>
        call('item_edits'),
    );

    server.registerTool(
        'item_add',
        {
            description:
                "Keeper or operator: adds a new item on the running server, live only, keyed <namespace>:<slug> (promises:hennings_whip) so it stays apart from the game's own rs: items. namespace is the mod's, a content author or pack named like a GitHub account, given outright: lower case letters and digits with _ or - inside (rs, dq and a few other names are reserved); slug is snake case. It is kept in item-additions.json beside the quests and becomes committed item data only if a developer runs items fold-additions (into added/<namespace>.json). " +
                '{ namespace, slug, clone, edit?, by? } copies an existing item (rs:abyssal_whip) whole and lays edit over the copy, in item config form as for item_edit (examine, weight, equipment_data, cache { name, value, inventory_options, ground_options, colours, model, wear }); ' +
                '{ namespace, slug, config, by? } takes a full item config instead. by says who made it, for the record. ' +
                "Models must already exist; a noted item gets its note too; stack sizes cannot be made live. Stats must lie within what the game's items in that slot have (an error), and a warning says when they total above the best one. " +
                'It can be given, worn, banked and saved at once, and clients see it at once; change it afterwards with item_edit. Returns its key and id.',
            inputSchema: {
                namespace: z.string(),
                slug: z.string(),
                clone: z.string().optional(),
                edit: z.record(z.string(), z.unknown()).optional(),
                config: z.record(z.string(), z.unknown()).optional(),
                by: z.string().optional(),
            },
        },
        request => call('item_add', request),
    );

    server.registerTool(
        'item_rename',
        {
            description:
                "Keeper or operator: gives an item added live (not folded) a new key, <namespace>:<slug>: { from, namespace, slug }. Its ids stay, so whoever holds it keeps it; its old key and its note's become aliases, so a save that names them still loads it; its live edit moves with it.",
            inputSchema: { from: z.string(), namespace: z.string(), slug: z.string() },
        },
        request => call('item_rename', request),
    );

    server.registerTool(
        'item_additions',
        {
            description:
                'Every item added live and not folded yet, by key: id, note id, who made it and when, the file a fold would put it in, config.',
            inputSchema: {},
        },
        () => call('item_additions'),
    );

    server.registerTool(
        'items_reload',
        {
            description:
                'Reads the item config files, the live additions and the live edits again: after files changed under the server (a developer machine), or a canon pull or push. Items that came out different change for everyone at once; a new item is refused (it needs an id and a cache build, a restart).',
            inputSchema: {},
        },
        () => call('items_reload'),
    );

    server.registerTool(
        'dq_reload',
        {
            description:
                'Reads the quest folders and boss files again, so hand edits or commits pulled from elsewhere take effect without restarting the server.',
            inputSchema: {},
        },
        () => call('dq_reload'),
    );

    server.registerTool(
        'dq_staged',
        {
            description:
                "Keeper: every staged beat that is not canon yet, with the player it was written for, the frontier it answers, and `wantedBy`: other players standing at the same point, waiting for your decision. Those come first; decide them first. Read each against the saga's premise, tone and rules, and merge or reject it.",
            inputSchema: {},
        },
        () => call('dq_staged'),
    );

    server.registerTool(
        'dq_merge',
        {
            description:
                "Keeper: makes a staged beat canon, written into the quest's folder, so it plays for every player who reaches that frontier. Fails, with the errors, when it no longer validates against canon.",
            inputSchema: { quest: z.string(), player: z.string(), beat: z.string() },
        },
        ({ quest, player, beat }) => call('dq_merge', { quest, player, beat }),
    );

    server.registerTool(
        'dq_cutscene',
        {
            description:
                'Cutscenes, `cutscenes/<id>.json` beside the saga: a timeline of camera moves, actors walking, emoting and speaking, objects and items, played for one player who is held until it ends. A beat plays one with the effect {"cutscene": "<id>"} (no options on that beat; put it before a fight to introduce the fight). Game master: action "stage" with your player and the cutscene JSON; it is validated against the game (NPCs, objects, animations, open floor, walks that fit their tick budgets) and belongs to your player at once: it plays when a beat staged for them names it. Keeper: "merge" makes a staged cutscene canon (merge it before any beat that names it), "reject" takes it out of play with a reason. "list" shows canon\'s cutscenes and what is staged. The schema is the cutscene part of dq_context\'s schema; see docs/CUTSCENES.md#steps for the step kinds.',
            inputSchema: {
                action: z.enum(['stage', 'merge', 'reject', 'list']),
                quest: z.string(),
                player: z.string().optional(),
                cutscene: z.record(z.string(), z.unknown()).optional(),
                id: z.string().optional(),
                reason: z.string().optional(),
            },
        },
        args => call('dq_cutscene', args),
    );

    server.registerTool(
        'dq_reject',
        {
            description:
                'Keeper: takes a staged beat out of play, with the reason. The player it was written for keeps it in their history; its frontier goes back to the queue with the reason, for the next game master.',
            inputSchema: { quest: z.string(), player: z.string(), beat: z.string(), reason: z.string() },
        },
        ({ quest, player, beat, reason }) => call('dq_reject', { quest, player, beat, reason }),
    );

    return server;
};

if (require.main === module) {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
        process.on(signal, () => process.exit(0));
    }

    const port = Number(process.env.RUNEJS_ADMIN_PORT ?? 43590);
    const host = process.env.RUNEJS_ADMIN_HOST ?? '127.0.0.1';
    // A connection per call: calls are rare, and a game server that restarted between two calls just works.
    const adminCall: AdminCall = async (op, params = {}) => {
        const client = await AdminClient.connect(port, host);
        try {
            return await client.call(op, params);
        } finally {
            client.close();
        }
    };

    createQuestServer(adminCall)
        .connect(new StdioServerTransport(process.stdin, outputStream()))
        .catch(error => {
            process.stderr.write(`${error?.stack || error}\n`);
            process.exit(1);
        });
}
