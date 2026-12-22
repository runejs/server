import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/** What a villager (the dialogue's `villager`) says while the undead overrun Shilo Village: the OSRS wiki's transcripts. */
export const FLEEING: DialogueTree = [villager => [Mood.neutral, `I'm getting out of here Bwana, the place is infested with zombies.`]];
