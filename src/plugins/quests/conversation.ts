import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';

type Participants = Parameters<typeof dialogue>[0];

/** Leads on to another part of the conversation once this one ends: 2004scape's `@label` jump. */
export type GoTo<Label extends string> = (label: Label) => ReturnType<typeof execute>;

/** The parts of a conversation by label, each built from the player's state when it is reached. */
export type Parts<Label extends string> = Record<Label, (goTo: GoTo<Label>) => DialogueTree>;

/**
 * A conversation of labelled parts that lead to each other and back, as 2004scape's `@multi3` menus jump between
 * labels: each part is a dialogue of its own, built when the player reaches it, and a `goTo` in it names the part to
 * go on with. Ends when a part ends without one, or the player walks off (false then).
 */
export const converse = async <Label extends string>(participants: Participants, parts: Parts<Label>, start: Label): Promise<boolean> => {
    let next: Label | null = start;
    while (next !== null) {
        const part: Parts<Label>[Label] = parts[next];
        next = null;
        const goTo: GoTo<Label> = label =>
            execute(() => {
                next = label;
            });
        if (!(await dialogue(participants, part(goTo)))) {
            return false;
        }
    }
    return true;
};
