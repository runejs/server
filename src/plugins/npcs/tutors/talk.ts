import type { NpcInteractionAction, npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The skill tutors' conversations (Jagex's update of 27 September 2006): they branch on level and quests and return to
 * their menus, so each is a script that says a few lines, asks, and goes on by the answer.
 *
 * What they give, and to whom, is dated: Jagex's "The Lumbridge Tutors", saved 21 October 2006. No line of theirs has a
 * source of 2006. research/TUTOR-LINES-2006.md has where each is from; in these files
 *  - UNVERIFIED (TU-1) lines are the same in two games apart, OSRS before it rewrote the tutor and a server of 2009;
 *  - UNVERIFIED (TU-2) lines are in one of the two only;
 *  - UNVERIFIED (TU-3) is the level at which an answer changes, as readers of the OSRS wiki noted it.
 * The faces are ours: none is recorded for the older texts.
 */

type Line = DialogueTree[number];

/** A line of the tutor's. The dialogue reads who speaks from the parameter's name. */
export const tutor =
    (text: string, mood = Mood.neutral): Line =>
    tutor => [mood, text];
export const player =
    (text: string, mood = Mood.neutral): Line =>
    player => [mood, text];
/** Text beside a picture of an item. */
export const box =
    (picture: string, text: string): Line =>
    item => [picture, text];

/** Nameless items of our cache that picture the minimap's own icons. */
export const ICONS = {
    bank: 'rs:unnamed_5080',
    mining: 'rs:unnamed_5082',
    furnace: 'rs:unnamed_5084',
    fishing: 'rs:unnamed_5088',
    range: 'rs:unnamed_5090',
    trees: 'rs:unnamed_9713',
} as const;

/** The player walked off or closed the box: the rest of the conversation does not happen. */
class LeftTheTalk extends Error {}

export class Talk {
    public constructor(
        public readonly player: Player,
        private readonly npc: Npc,
    ) {}

    public async say(...lines: Line[]): Promise<void> {
        if (!(await dialogue([this.player, { npc: this.npc, key: 'tutor' }], lines))) {
            throw new LeftTheTalk();
        }
    }

    /** A menu, and what its chosen row stands for. */
    public async ask<Answer>(choices: readonly (readonly [text: string, answer: Answer])[]): Promise<Answer> {
        const chosen: { answer?: Answer } = {};
        const rows = choices.flatMap(([text, answer]) => [
            text,
            [
                execute(() => {
                    chosen.answer = answer;
                }),
            ],
        ]);
        await this.say(options => rows);
        if (!('answer' in chosen)) {
            throw new LeftTheTalk();
        }
        return chosen.answer as Answer;
    }

    /** The player's own level, not one a potion lends. */
    public level(skill: SkillName): number {
        const { skills } = this.player;
        return skills.getLevelForExp(skills.get(skill).exp);
    }

    /** The last of the steps, each from a level up, that the player has reached. */
    public byLevel<Step>(skill: SkillName, steps: readonly (readonly [from: number, step: Step])[]): Step {
        const level = this.level(skill);
        return [...steps].reverse().find(([from]) => level >= from)![1];
    }

    public hasStarted(quest: string): boolean {
        return this.player.quests.some(({ questId, progress }) => questId === quest && progress !== 0);
    }

    public hasDone(quest: string): boolean {
        return this.player.quests.some(({ questId, progress }) => questId === quest && progress === 'complete');
    }
}

/** An NPC's handler that runs a conversation until its end or until the player leaves it. */
export const conversation =
    (script: (talk: Talk) => Promise<void>): npcInteractionActionHandler =>
    async ({ player, npc }: NpcInteractionAction): Promise<void> => {
        try {
            await script(new Talk(player, npc));
        } catch (error) {
            if (!(error instanceof LeftTheTalk)) {
                throw error;
            }
        }
    };

export const goodbye = async (talk: Talk): Promise<void> => talk.say(player('Goodbye.'));
