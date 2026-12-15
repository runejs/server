import { Emote } from '@engine/world/actor/dialogue';
import { ActorDeclaration, Cutscene } from '@engine/world/actor/player/cutscene/schema';
import { z } from 'zod';

/**
 * The data model of a dynamic quest: a saga (who, where, what, how it can end), its acts, and the beats that grow
 * during play. Everything here is data that the interpreter plays; nothing in it is code. The same schemas check
 * hand-written files at load and, later, what a game-master seat stages.
 *
 * See RuneJS/DYNAMIC-QUESTS-PLAN.md sections 2 and 3.
 */

/** A name local to one quest: a cast role, a place, a saga item, a flag, an ending, a beat, an option. */
export const LocalId = z.string().regex(/^[a-z0-9_]+$/, 'lower case letters, digits and underscores');

/** A server config key such as `rs:bucket`. */
export const ConfigKey = z.string().regex(/^rs:[A-Za-z0-9_:]+$/, 'a config key such as rs:bucket');

export const SkillName = z.enum([
    'attack',
    'defence',
    'strength',
    'hitpoints',
    'ranged',
    'prayer',
    'magic',
    'cooking',
    'woodcutting',
    'fletching',
    'fishing',
    'firemaking',
    'crafting',
    'smithing',
    'mining',
    'herblore',
    'agility',
    'thieving',
    'slayer',
    'farming',
    'runecrafting',
    'construction',
]);

/** An item a beat names: one of the saga's items by its local id, or any configured item by key. */
export const ItemRef = z.union([LocalId, ConfigKey]);

export const Condition = z.union([
    z.strictObject({ flag: LocalId }),
    z.strictObject({ notFlag: LocalId }),
    z.strictObject({ hasItem: ItemRef, count: z.int().positive().optional() }),
    z.strictObject({ lacksItem: ItemRef }),
    z.strictObject({ skill: SkillName, atLeast: z.int().min(1).max(99) }),
    /** The quest ended this way. Lets the cast answer differently after the quest, by how it ended. */
    z.strictObject({ ending: LocalId }),
]);
export type Condition = z.infer<typeof Condition>;

export const Effect = z.union([
    z.strictObject({ setFlag: LocalId }),
    z.strictObject({ clearFlag: LocalId }),
    /** Only the saga's own items can be given: the saga's item list is the quest's whole economy. */
    z.strictObject({ give: LocalId, count: z.int().positive().optional() }),
    z.strictObject({ take: ItemRef, count: z.int().positive().optional() }),
    /** Moves the quest to an act. Act 1 starts the quest. */
    z.strictObject({ act: z.int().min(1) }),
    z.strictObject({ complete: LocalId }),
    /**
     * The cast member the player is dealing with attacks them, first becoming `as` (an NPC that can fight) when it
     * cannot. Beating it is the `defeat` trigger: it yields rather than dies. With `arena` (the default) the fight
     * happens in a private copy of the place, faded into and out of, against a copy of the cast member that nobody
     * else sees; without, the cast member itself turns, in the shared world. With `boss` the player instead fights
     * that boss (data/config/bosses), always in an arena, and the cast member's defeat beat plays when they win.
     */
    z.strictObject({
        fight: z.literal(true),
        as: ConfigKey.optional(),
        arena: z.boolean().optional(),
        boss: z
            .string()
            .regex(/^boss:[a-z0-9_]+$/, 'a boss id such as boss:sir_mordred')
            .optional(),
    }),
    /**
     * Plays one of the quest's cutscenes (`cutscenes/<id>.json`) for the player: camera, actors, objects and lines on
     * a timeline, the player held until it ends. The beat's other effects apply first, so a cutscene cut short loses
     * nothing; a cutscene and a fight play in the order they are written, the fight after the cutscene.
     */
    z.strictObject({ cutscene: LocalId }),
]);
export type Effect = z.infer<typeof Effect>;

export const Line = z
    .strictObject({
        /**
         * `npc` is the cast member the player is dealing with; `text` is a plain narration box; `item` is a narration
         * box with a picture of `item` beside it, for the moment an item changes hands or is looked at closely.
         */
        who: z.enum(['npc', 'player', 'text', 'item']),
        emote: z.enum(Emote).optional(),
        /** The item an `item` line shows: one of the saga's items, or any item by its config key (rs:...). */
        item: ItemRef.optional(),
        text: z.string().min(1).max(400),
    })
    .refine(line => (line.who === 'item') === (line.item !== undefined), {
        message: 'an item line names its item, and only item lines do',
        path: ['item'],
    });
export type Line = z.infer<typeof Line>;

export const Option = z.strictObject({
    id: LocalId,
    text: z.string().min(1).max(60),
    when: z.array(Condition).optional(),
    /** An existing beat this option leads to. Without it, the beat whose entry is `after` this option. */
    goto: LocalId.optional(),
    /** Closes the conversation: nothing follows this option. */
    end: z.literal(true).optional(),
});
export type Option = z.infer<typeof Option>;

export const Trigger = z.union([
    z.strictObject({ talk: LocalId }),
    z.strictObject({ use: ItemRef, on: LocalId }),
    z.strictObject({ kill: LocalId }),
    /** The player beat the cast member in a fight. It yields, back as itself, and this beat plays. */
    z.strictObject({ defeat: LocalId }),
    /**
     * One particular map object, on its tile, used with one option: a planted object. Only objects a beat names this
     * way take part in a quest; every other object keeps its ordinary behaviour, and none of them ever makes a
     * frontier. There is no cast member here, so its beats have no `npc` lines.
     */
    z.strictObject({
        object: z.int().nonnegative(),
        at: z.strictObject({ x: z.int(), y: z.int(), level: z.int().min(0).max(3).optional() }),
        option: z.string().min(1),
    }),
]);
export type Trigger = z.infer<typeof Trigger>;

/**
 * Where a beat is entered from. A trigger beat answers something the player did to a cast member: in the acts it
 * lists (all acts, the not-started act 0 included, when absent), when its conditions hold. Its conditions are the
 * flags it reads: two players who agree on them get the same beat. A continuation follows an option of another beat.
 */
export const Entry = z.union([
    z.strictObject({
        on: Trigger,
        acts: z.array(z.int().min(0)).min(1).optional(),
        when: z.array(Condition).optional(),
    }),
    z.strictObject({ after: z.strictObject({ beat: LocalId, option: LocalId }) }),
]);
export type Entry = z.infer<typeof Entry>;

/** An ordinary item the story uses as it is: any copy of it counts. */
export const PlainSagaItem = z.strictObject({
    id: LocalId,
    item: ConfigKey,
    /** What the item is in this story. */
    as: z.string(),
});

const ColourPair = z.tuple([z.int().min(0).max(0xffff), z.int().min(0).max(0xffff)]);

/**
 * The quest's own item: a copy of an existing one (its models, worn look, weight), with its own name, examine,
 * colours and options. Its key is `<quest id>/<id>`, so only the quest hands it out and only it counts.
 */
export const OwnSagaItem = z.strictObject({
    id: LocalId,
    /** The item it is a copy of: `rs:` or another quest item's key. */
    clone: z.string().regex(/^(rs|dq):[A-Za-z0-9_:/]+$/, 'an item key such as rs:steel_med_helm'),
    name: z.string().min(1).max(40).optional(),
    examine: z.string().min(1).max(200).optional(),
    /** `[from, to]` HSL colour pairs, replacing the clone's. */
    colours: z.array(ColourPair).max(20).optional(),
    /** Refused: a 435 item has no texture swap (the client reads no opcode 41). */
    textures: z.never({ error: 'a 435 item has no texture swap (the client reads no opcode 41); recolour it with "colours"' }).optional(),
    /** The five inventory options, `null` for none. */
    options: z.array(z.string().min(1).max(20).nullable()).max(5).optional(),
    value: z.int().min(0).optional(),
    stackable: z.boolean().optional(),
    weight: z.number().min(0).optional(),
    /** False for a clone of something wearable that is only to be carried. */
    wearable: z.boolean().optional(),
    /**
     * What a wearable clone does, over its clone's stats, field by field; slot and equipment type stay the clone's.
     * Bonuses must stay within what the game's own items in that slot have; above the best of them is the keeper's
     * call (a warning).
     */
    equipment: z
        .strictObject({
            requirements: z.strictObject({ skills: z.partialRecord(SkillName, z.int().min(1).max(99)) }).optional(),
            offensive: z.partialRecord(z.enum(['stab', 'slash', 'crush', 'magic', 'ranged', 'speed']), z.int()).optional(),
            defensive: z.partialRecord(z.enum(['stab', 'slash', 'crush', 'magic', 'ranged']), z.int()).optional(),
            skill: z.partialRecord(z.enum(['strength', 'prayer', 'ranged_strength', 'magic_damage']), z.int()).optional(),
            weapon: z
                .strictObject({
                    style: z.string().optional(),
                    animations: z
                        .strictObject({
                            attack: z.record(z.string(), z.int().min(0)).optional(),
                            block: z.int().min(0).optional(),
                            stand: z.int().min(0).optional(),
                            walk: z.int().min(0).optional(),
                            run: z.int().min(0).optional(),
                        })
                        .optional(),
                    attack_range: z.int().min(1).max(10).optional(),
                })
                .optional(),
        })
        .optional(),
    /**
     * For an item that an earlier version of the quest handed out as an ordinary one: a player who was given that
     * one and should still hold it has it swapped for this, once, at their first login after the change. Owed means
     * in one of `acts`, every `when` holding, the quest not complete, and not already holding this item; anything
     * less, and nothing is swapped, ever (an ordinary item a player owns for other reasons is never touched).
     */
    replaces: z
        .strictObject({
            item: ConfigKey,
            acts: z.array(z.int().min(1)).min(1),
            when: z.array(Condition).optional(),
        })
        .optional(),
    /** What the item is in this story. */
    as: z.string(),
});

export const SagaItem = z.union([PlainSagaItem, OwnSagaItem]);
export type SagaItem = z.infer<typeof SagaItem>;
export type OwnSagaItem = z.infer<typeof OwnSagaItem>;
export const isOwnItem = (item: SagaItem): item is OwnSagaItem => 'clone' in item;

export const Beat = z.strictObject({
    id: LocalId,
    /**
     * The beat this one replaces: the same entry, written again (to add an option, say). Later players get this
     * version; a conversation already in it still finds what follows, since continuations follow the first version.
     */
    supersedes: LocalId.optional(),
    entry: Entry,
    lines: z.array(Line).min(1),
    /** Applied once every line has been shown, before the options. A conversation abandoned midway applies nothing. */
    effects: z.array(Effect).optional(),
    options: z.array(Option).min(2).max(5).optional(),
    /** One sentence for the quest journal, written from the player's side. */
    journal: z.string().max(200).optional(),
    /**
     * Items this beat brings into the story, the quest's own: given by this beat or later ones. They exist for the
     * player the beat was written for as soon as it is staged, and for everyone once it is merged.
     */
    items: z.array(OwnSagaItem).max(5).optional(),
});
export type Beat = z.infer<typeof Beat>;

export const CastMember = z.strictObject({
    role: LocalId,
    npc: ConfigKey,
    /** The name over the chathead; the NPC's cache name when absent. The right-click menu always shows the cache name. */
    name: z.string().min(1).max(40).optional(),
    /** Who this is and how they speak, for whoever writes their beats. */
    voice: z.string().optional(),
    /** What they say when no beat answers. */
    idle: z.string().min(1).max(200),
});
export type CastMember = z.infer<typeof CastMember>;

export const Place = z.strictObject({
    id: LocalId,
    x: z.int(),
    y: z.int(),
    level: z.int().min(0).max(3).optional(),
    description: z.string(),
});

const Corner = z.strictObject({ x: z.int(), y: z.int() });

/**
 * An actor in a quest's cutscene: a cast member by role (a copy of their NPC, on the cutscene's stage alone), or any
 * NPC by its config key.
 */
export const CutsceneActor = ActorDeclaration.extend({
    npc: ConfigKey.optional(),
    cast: LocalId.optional(),
}).refine(actor => (actor.npc === undefined) !== (actor.cast === undefined), {
    message: 'an actor is a cast member (cast) or an NPC (npc), one of the two',
});
export type CutsceneActor = z.infer<typeof CutsceneActor>;

/**
 * `cutscenes/<id>.json` beside the saga: a cutscene as the runner plays it (engine/world/actor/player/cutscene),
 * whose actors may be cast members. The file is named after its id.
 */
export const QuestCutscene = Cutscene.extend({
    actors: z.record(LocalId, CutsceneActor).optional(),
});
export type QuestCutscene = z.infer<typeof QuestCutscene>;

/**
 * A stretch of the world the quest listens to: what players do there is recorded for the keeper, never answered on
 * the spot. `from` is the south-west corner and `to` the north-east one, both inclusive; all floors unless `levels`.
 */
export const Area = z.strictObject({
    id: LocalId,
    description: z.string().min(1),
    from: Corner,
    to: Corner,
    levels: z.array(z.int().min(0).max(3)).min(1).optional(),
});
export type Area = z.infer<typeof Area>;

/**
 * Where a cast member lives, when the place the game spawns them does not fit the story: Bedivere, who waters the
 * chapel lilies, stands in the chapel rather than by the Round Table. It applies to everyone, at once; the NPC
 * wanders within `radius` of it and comes back to it after dying.
 */
export const Home = z.strictObject({
    role: LocalId,
    at: z.strictObject({ x: z.int(), y: z.int(), level: z.int().min(0).max(3) }),
    radius: z.int().min(0).max(10).optional(),
    /** Why there: what in the saga or the beats puts them there. */
    reason: z.string().min(1),
});
export type Home = z.infer<typeof Home>;

/** `world.json` beside the saga: the parts of the quest the keeper shapes as players play. */
export const World = z.strictObject({
    areas: z.array(Area),
    homes: z.array(Home).optional(),
    /** How many separate play sessions must do the same thing before the keeper hears of it; 2 when absent. */
    signalAfter: z.int().min(1).optional(),
});
export type World = z.infer<typeof World>;

export const Act = z.strictObject({
    n: z.int().min(1),
    title: z.string(),
    goal: z.string(),
    /** The journal's summary of this act while it is the current one. */
    journal: z.string().max(300),
    /**
     * A milestone every player passes: the act ends only by beating this boss. Every beat that moves the quest on
     * from it (or completes it, from the last act) must follow the defeat of a cast member who sent the player into
     * this boss's fight; the routes there may be many, the fight is the same for everyone.
     */
    boss: z
        .string()
        .regex(/^boss:[a-z0-9_]+$/, 'a boss id such as boss:sir_mordred')
        .optional(),
});
export type Act = z.infer<typeof Act>;

export const Ending = z.strictObject({
    id: LocalId,
    summary: z.string(),
    journal: z.string().max(300),
});

export const Saga = z.strictObject({
    id: z.string().regex(/^dq:[a-z0-9_]+$/, 'dq:<name>'),
    title: z.string().min(1).max(40),
    /** The quest-tab line this quest takes over (widget 274's child): an unimplemented quest's line. */
    questTabId: z.int(),
    points: z.int().min(1).max(10),
    premise: z.string(),
    tone: z.string(),
    inspirations: z.array(z.string()),
    rules: z.array(z.string()),
    cast: z.array(CastMember).min(1),
    places: z.array(Place),
    items: z.array(SagaItem),
    acts: z.array(Act).min(1),
    endings: z.array(Ending).min(1),
    journal: z.strictObject({ notStarted: z.string().max(300) }),
    rewards: z.strictObject({
        text: z.array(z.string()).max(5),
        xp: z.partialRecord(SkillName, z.int().positive()).optional(),
        /** The item shown on the completion scroll. */
        scrollItem: ConfigKey.optional(),
    }),
    budget: z.strictObject({ maxBeats: z.int().positive() }),
});
export type Saga = z.infer<typeof Saga>;
