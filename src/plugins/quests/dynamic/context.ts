import { z } from 'zod';
import type { Frontier } from './play';
import { Beat, QuestCutscene, type Trigger } from './schema';
import type { FrontierRecord } from './service';
import type { DynamicQuest } from './store';

/**
 * What a game master is given to answer one frontier: everything it needs is here, read from the store, so a seat
 * never has to remember a quest between frontiers. See RuneJS/DYNAMIC-QUESTS-PLAN.md section 4.2.
 */
export interface ContextPack {
    frontier: {
        id: string;
        kind: 'trigger' | 'option';
        player: string;
        act: number;
        flags: string[];
        ending?: string;
        trigger?: Trigger;
        beat?: string;
        option?: string;
        optionText?: string;
    };
    /** The entry the answer must have, and the rules it is checked against. */
    write: { entry: unknown; rules: string[] };
    saga: DynamicQuest['saga'];
    /** The role whose beat this is: who `npc` lines are spoken by. */
    role: string | null;
    /** The beats the player saw last, oldest first. */
    path: Beat[];
    /** The beat whose option this frontier follows. */
    parent?: Beat;
    /** Beats already answering the same entry under other conditions, or following the parent's other options. */
    neighbours: Beat[];
    /** Every flag any beat sets or reads, so a new beat reuses names instead of inventing near-duplicates. */
    flags: string[];
    /** Every beat in the quest by id, with its entry and first line: candidates for `goto` instead of a new branch. */
    index: { id: string; entry: Beat['entry']; first: string }[];
    /** The bosses a fight effect can name, with what they are. */
    bosses: BossSummary[];
    /**
     * The objects with options near the cast member: what a story could be planted in (dq_plant). Planting is a
     * choice for the story to make, rarely; nothing here asks to be used.
     */
    nearby: NearbyObject[];
    /** The cutscenes a beat for this player may play: canon's and those staged for them. */
    cutscenes: string[];
    schema: unknown;
    /** What a cutscene file looks like, for dq_cutscene. */
    cutsceneSchema: unknown;
}

const RULES = [
    'Answer with one beat. Its entry must be exactly the entry given here.',
    'Speakers: "npc" is the cast member of this role, "player" the player, "text" a narration box, "item" a narration box with a picture of its "item" (a saga item, or any item by rs: key) beside the text. Use "item" sparingly: when an item changes hands, is found, or is looked at closely. Keep each line under about 150 characters; 2 to 6 lines is usual.',
    'Options (2 to 5) are what the player can say next. An option with "goto" leads to an existing beat: prefer that when the story converges. An option with neither "goto" nor "end" becomes a new frontier that a game master writes when a player picks it.',
    'Items: a beat that needs an item the saga does not have brings it in with "items": the quest\'s own, a copy of an existing item ("clone": rs:steel_med_helm) with its own "name", "examine", optional "colours" ([[from, to]] HSL pairs) and "options", and "as". It exists for this player at once and for everyone when the keeper merges the beat; give it by its id. No new models: choose a clone that looks right.',
    'Effects: only the saga\'s own items can be given. "act" may only move the quest one act forward, and "complete" only end it from the last act. "fight" makes the cast member attack the player (as "as", an NPC that can fight, when it cannot): the beat must have no options, since the fight ends the conversation, and the player beating it is the "defeat" trigger, where it yields. A fight happens in a private arena the player fades into, against a copy nobody else sees; "arena": false fights in the shared world instead, where every nearby player sees it. "boss" (one of `bosses`) sends the player against that boss, with its phases, in an arena; winning plays this cast member\'s defeat beat.',
    'Cutscenes: {"cutscene": "<id>"} plays one of `cutscenes` (or one you stage with dq_cutscene) after the lines: the camera, actors walking, emoting and speaking, objects and items, the player held until it ends. Use one for a moment that matters to the story, an arrival, a reveal, the start of a boss fight (put it before the "fight" effect), not for ordinary talk. The beat must have no options. Keep cutscenes short: 10 to 40 ticks.',
    'Objects: `nearby` lists the objects around the cast member. Leave them ordinary unless the beat you write points at one; then plant its own beat in it with dq_plant (text or player lines, conditions so it only shows once the story points there). Never plant to make the world busier.',
    'A trigger beat\'s "when" lists what the beat depends on. Anything that changes what the beat says or does must be a condition there or in an earlier beat\'s flags, never something only this player happened to do. Wording may be coloured by the path; logic may not.',
    "Keep to the saga's premise, tone and rules. Never contradict a beat in the path.",
    'Homage and parody are welcome: references, in-jokes, short iconic quotes. No long verbatim passages, no retold copyrighted plots, no copyrighted character playing themselves.',
    "Journal: one sentence from the player's side, only when the beat changes the story.",
];

/** An object a game master could plant a story in. */
export interface NearbyObject {
    object: number;
    name: string;
    at: { x: number; y: number; level: number };
    options: string[];
}

/** A boss a fight effect can name, as the context pack lists it. */
export interface BossSummary {
    id: string;
    name: string;
    npc: string;
}

export const contextFor = (
    quest: DynamicQuest,
    record: FrontierRecord,
    bosses: BossSummary[] = [],
    nearby: NearbyObject[] = [],
): ContextPack => {
    const frontier = record.frontier;
    const parent = frontier.kind === 'option' ? quest.beat(frontier.beat) : undefined;
    const optionText = parent?.options?.find(option => option.id === (frontier.kind === 'option' ? frontier.option : ''))?.text;

    const entry =
        frontier.kind === 'option'
            ? { after: { beat: frontier.beat, option: frontier.option } }
            : { on: frontier.trigger, acts: [frontier.act], when: '(the conditions this beat depends on; they must hold now)' };

    const neighbours =
        frontier.kind === 'option'
            ? quest.list.filter(beat => 'after' in beat.entry && beat.entry.after.beat === frontier.beat)
            : quest.list.filter(beat => 'on' in beat.entry && quest.triggerKey(beat.entry.on) === quest.triggerKey(frontier.trigger));

    return {
        frontier: {
            id: record.id,
            kind: frontier.kind,
            player: record.player,
            act: record.state.act,
            flags: record.state.flags,
            ending: record.state.ending,
            ...(frontier.kind === 'option' ? { beat: frontier.beat, option: frontier.option, optionText } : { trigger: frontier.trigger }),
        },
        write: { entry, rules: RULES },
        saga: quest.saga,
        role: frontierRole(quest, frontier),
        path: (record.state.played ?? []).map(id => quest.beat(id)).filter((beat): beat is Beat => !!beat),
        parent,
        neighbours,
        flags: flagsIn(quest),
        index: quest.list.map(beat => ({ id: beat.id, entry: beat.entry, first: beat.lines[0]?.text ?? '' })),
        bosses,
        nearby,
        cutscenes: quest.cutscenes.map(cutscene => cutscene.id),
        schema: z.toJSONSchema(Beat),
        cutsceneSchema: z.toJSONSchema(QuestCutscene),
    };
};

/** The cast role a trigger concerns; none for a planted object. */
export const triggerRole = (trigger: Trigger): string | null =>
    'talk' in trigger
        ? trigger.talk
        : 'kill' in trigger
          ? trigger.kill
          : 'defeat' in trigger
            ? trigger.defeat
            : 'use' in trigger
              ? trigger.on
              : null;

/** The cast role a frontier belongs to: who answers it. */
export const frontierRole = (quest: DynamicQuest, frontier: Frontier): string | null =>
    frontier.kind === 'option' ? roleOf(quest, quest.beat(frontier.beat), undefined) : roleOf(quest, undefined, frontier.trigger);

/** The cast role a beat answers: its trigger's, or for a continuation, the role of the beat it follows. */
const roleOf = (quest: DynamicQuest, beat: Beat | undefined, trigger: Trigger | undefined): string | null => {
    if (trigger) {
        return triggerRole(trigger);
    }

    const seen = new Set<string>();
    let current = beat;
    while (current && !seen.has(current.id)) {
        seen.add(current.id);
        const entry = current.entry;
        if ('on' in entry) {
            return roleOf(quest, undefined, entry.on);
        }
        current = quest.beat(entry.after.beat);
    }
    return null;
};

const flagsIn = (quest: DynamicQuest): string[] => {
    const flags = new Set<string>();
    for (const beat of quest.list) {
        const conditions = [
            ...('on' in beat.entry ? (beat.entry.when ?? []) : []),
            ...(beat.options ?? []).flatMap(option => option.when ?? []),
        ];
        for (const condition of conditions) {
            if ('flag' in condition) flags.add(condition.flag);
            if ('notFlag' in condition) flags.add(condition.notFlag);
        }
        for (const effect of beat.effects ?? []) {
            if ('setFlag' in effect) flags.add(effect.setFlag);
            if ('clearFlag' in effect) flags.add(effect.clearFlag);
        }
    }
    return [...flags].sort();
};
