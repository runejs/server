import { findItem, widgets } from '@engine/config/config-handler';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { logger } from '@runejs/common';
import { triggerRole } from './context';
import { startFight } from './fights';
import { type QuestActor, applyEffects, conditionHolds, conditionsHold, effectsBlocked } from './rules';
import type { Beat, CastMember, Line, Option, Trigger } from './schema';
import { type DynamicQuestState, questState, recordPlayed } from './state';
import type { DynamicQuest } from './store';

/**
 * A place where the graph has no beat yet: a trigger nothing answers in the player's state, or an option nothing
 * follows. Phase 1 only logs them; the quest service queues them for a game master.
 */
export type Frontier =
    | { quest: string; kind: 'trigger'; act: number; trigger: Trigger; flags: string[] }
    | { quest: string; kind: 'option'; beat: string; option: string };

export interface FrontierSink {
    /** The player is at a frontier now, and is waiting for it. */
    reached(frontier: Frontier, player: Player, state: DynamicQuestState): void;
    /** The player has been shown an option nothing follows yet; they may pick it soon. */
    prefetch(frontier: Frontier, player: Player, state: DynamicQuestState): void;
}

export const loggingFrontierSink: FrontierSink = {
    reached: (frontier, player) => logger.info(`[dynamic quests] ${player.username} reached a frontier: ${JSON.stringify(frontier)}`),
    prefetch: () => undefined,
};

/** Told whenever a beat moves a player on in a quest: an act started, or the quest completed. */
export type QuestProgressListener = (player: Player, questId: string, progress: number | 'complete') => void;
let progressListener: QuestProgressListener | null = null;

/** Sets what hears a player move on in a quest (the quest service, which wakes frontiers deferred until then). */
export const onQuestProgress = (listener: QuestProgressListener | null): void => {
    progressListener = listener;
};

/** What a planted object answers when none of its beats is for this player now. */
const NOTHING_HERE = 'You find nothing of interest.';

/** What a beaten cast member says when nobody has written what it says on being beaten. */
const YIELD_LINE = 'Enough! I yield. Let me catch my breath.';

/** What a cast member says when an option leads to a beat nobody has written yet. */
const FRONTIER_LINE = 'Hmm. Let me think on that. Come back to me in a little while.';

/**
 * Answers something the player did in a quest: plays the beat the graph holds for it, then the beats that follow
 * the options the player picks, until the conversation ends.
 */
export const runTrigger = async (
    quest: DynamicQuest,
    player: Player,
    npc: Npc | null,
    trigger: Trigger,
    frontiers: FrontierSink = loggingFrontierSink,
): Promise<void> => {
    const state = questState(player, quest.id);
    const member = castFor(quest, trigger);
    const actor = triggerActor(quest, player, npc, trigger);
    const beat = beatFor(quest, player, npc, trigger);

    if (!beat && 'object' in trigger) {
        // A planted object with nothing for this player now is just an object: no frontier, nobody is asked.
        actor.message(NOTHING_HERE);
        return;
    }

    if (!beat) {
        frontiers.reached({ quest: quest.id, kind: 'trigger', act: state.act, trigger, flags: [...state.flags] }, player, state);
        if (npc && member && ('talk' in trigger || 'defeat' in trigger)) {
            const line = 'talk' in trigger ? member.idle : YIELD_LINE;
            await dialogue([player, speaker(npc, member)], [npcLine(Emote.GENERIC, line)]);
        }
        return;
    }

    let current: Beat | null = beat;
    while (current) {
        const chosen = await playBeat(quest, player, npc, member, current, state, actor, frontiers);
        if (!chosen || chosen.end) {
            return;
        }

        const next = quest.continuation(current, chosen.id);
        if (!next) {
            frontiers.reached({ quest: quest.id, kind: 'option', beat: current.id, option: chosen.id }, player, state);
            if (npc && member) {
                await dialogue([player, speaker(npc, member)], [npcLine(Emote.WONDERING, FRONTIER_LINE)]);
            }
            return;
        }

        current = next;
    }
};

/**
 * Plays one beat: its lines, then its effects (all or nothing), then its options. Returns the option the player
 * picked, or null when the beat ended there: no options, effects that could not apply, or the player walked away.
 */
async function playBeat(
    quest: DynamicQuest,
    player: Player,
    npc: Npc | null,
    member: CastMember | undefined,
    beat: Beat,
    state: DynamicQuestState,
    actor: QuestActor,
    frontiers: FrontierSink,
): Promise<Option | null> {
    const participants = npc && member ? [player, speaker(npc, member)] : [player];
    const shown = await dialogue(
        participants,
        beat.lines.map(line => toDialogueLine(quest, line)),
    );
    if (!shown) {
        return null;
    }

    const blocked = effectsBlocked(quest, actor, beat.effects);
    if (blocked) {
        actor.message(blocked);
        return null;
    }

    applyEffects(quest, state, actor, beat.effects);
    recordPlayed(state, beat.id);
    if (beat.journal && !state.journal.includes(beat.id)) {
        state.journal.push(beat.id);
    }

    const visible = (beat.options ?? []).filter(option => conditionsHold(quest, state, actor, option.when));
    if (visible.length === 0) {
        return null;
    }

    // Options nobody has written yet are queued as soon as they are shown, so that the beat is often ready by the
    // time the player has read the list and picked one.
    for (const option of visible) {
        if (!option.end && !quest.continuation(beat, option.id)) {
            frontiers.prefetch({ quest: quest.id, kind: 'option', beat: beat.id, option: option.id }, player, state);
        }
    }
    if (visible.length === 1) {
        return visible[0];
    }

    let chosen: Option | null = null;
    const list = visible.flatMap(option => [
        option.text,
        [
            execute(() => {
                chosen = option;
            }),
        ],
    ]);
    // The dialogue engine reads `options` and the tag from this function's parameter names.
    const answered = await dialogue(participants, [(options, tag_choice) => list]);
    return answered ? chosen : null;
}

/** The dialogue engine names a line's speaker by the parameter name of the function that returns it. */
const npcLine = (emote: Emote, text: string) => (npc: unknown) => [emote, text];
const playerLine = (emote: Emote, text: string) => (player: unknown) => [emote, text];
const textLine = (content: string) => (text: unknown) => content;
const itemLine = (itemKey: string, content: string) => (item: unknown) => [itemKey, content];

const toDialogueLine = (quest: DynamicQuest, line: Line) => {
    const emote = line.emote ? Emote[line.emote] : Emote.GENERIC;
    switch (line.who) {
        case 'npc':
            return npcLine(emote, line.text);
        case 'player':
            return playerLine(emote, line.text);
        case 'text':
            return textLine(line.text);
        case 'item':
            return itemLine(quest.itemKey(line.item as string), line.text);
    }
};

const speaker = (npc: Npc, member: CastMember) => ({ npc, key: 'npc', name: member.name });

/** The player as the quest's conditions and effects see them, dealing with the cast member the trigger names. */
const triggerActor = (quest: DynamicQuest, player: Player, npc: Npc | null, trigger: Trigger): QuestActor => {
    const role = triggerRole(trigger);
    const member = castFor(quest, trigger);
    return playerActor(player, quest, npc && member && role ? { npc, role, castKey: member.npc } : undefined);
};

/**
 * The beat a quest plays for this, as the player stands now: the act they are in and every condition checked. What
 * `runTrigger` plays, so a cast member in several quests can ask each which would answer before choosing one.
 */
export const beatFor = (quest: DynamicQuest, player: Player, npc: Npc | null, trigger: Trigger): Beat | null => {
    const state = questState(player, quest.id);
    const actor = triggerActor(quest, player, npc, trigger);
    return quest.triggerBeat(state.act, trigger, condition => conditionHolds(quest, state, actor, condition));
};

const castFor = (quest: DynamicQuest, trigger: Trigger): CastMember | undefined => {
    const role = triggerRole(trigger);
    return role ? quest.cast(role) : undefined;
};

/** The cast member the player is dealing with in a beat, for the effects that act on it. */
export interface Counterpart {
    npc: Npc;
    role: string;
    castKey: string;
}

/** The player as the rules see them, in one quest, dealing with `counterpart` when there is one. */
export const playerActor = (player: Player, quest: DynamicQuest, counterpart?: Counterpart): QuestActor => {
    const gameId = (itemKey: string): number | null => findItem(itemKey)?.gameId ?? null;
    return {
        itemAmount: itemKey => {
            const id = gameId(itemKey);
            return id === null ? 0 : player.inventory.amount(id) + player.equipment.amount(id);
        },
        inventoryAmount: itemKey => {
            const id = gameId(itemKey);
            return id === null ? 0 : player.inventory.amount(id);
        },
        skillLevel: skill => player.skills.getLevel(skill as SkillName),
        openSlots: () => player.inventory.getOpenSlotCount(),
        stackable: itemKey => findItem(itemKey)?.stackable ?? false,
        give: (itemKey, count) => {
            const id = gameId(itemKey);
            if (id === null) {
                return;
            }
            if (findItem(itemKey)?.stackable) {
                player.giveItem({ itemId: id, amount: count });
                return;
            }
            for (let i = 0; i < count; i++) {
                player.giveItem(id);
            }
        },
        take: (itemKey, count) => {
            const id = gameId(itemKey);
            if (id === null) {
                return;
            }
            if (findItem(itemKey)?.stackable) {
                const slot = player.inventory.findIndex(id);
                const stack = player.inventory.items[slot];
                if (stack && stack.amount > count) {
                    stack.amount -= count;
                    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, stack);
                    return;
                }
                player.removeItem(slot);
                return;
            }
            for (let i = 0; i < count; i++) {
                player.removeFirstItem(id);
            }
        },
        setProgress: progress => {
            player.setQuestProgress(quest.id, progress);
            progressListener?.(player, quest.id, progress);
        },
        fight: options => {
            if (!counterpart) {
                logger.warn(`[dynamic quests] a fight effect in ${quest.id} with no cast member present`);
                return;
            }
            void startFight(player, { ...counterpart, quest: quest.id }, options);
        },
        cutscene: async id => {
            const cutscene = quest.cutscene(id);
            if (!cutscene) {
                logger.warn(`[dynamic quests] ${quest.id} has no cutscene ${id}`);
                return;
            }
            try {
                await playCutscene(player, cutscene);
            } catch (error) {
                logger.error(`[dynamic quests] cutscene ${id} in ${quest.id} could not play: ${(error as Error).message}`);
            }
        },
        message: text => player.outgoingPackets.chatboxMessage(text),
    };
};
