import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';

/** An item's name in an instructor's box, in the darker blue the stills show there (not the titles' 0000ff). */
export const blue = (text: string): string => `<col=000080>${text}</col>`;

export type Participants = Parameters<typeof dialogue>[0];

/**
 * Asks what the player would like to hear about again, tells them, and answers with the topic: null once they have had
 * enough. The heading is Lost City 377's.
 */
export const hearAgain = async (
    participants: Participants,
    topics: Record<string, DialogueTree>,
    mayDecline: boolean,
): Promise<string | null> => {
    let chosen: string | null = null;
    const choices = Object.entries(topics).flatMap(([topic, told]) => [topic, [...told, execute(() => (chosen = topic))]]);
    const decline = mayDecline ? [`Nothing, thanks.`, []] : [];
    await dialogue(participants, [options => [`What would you like to hear more about?`, ...choices, ...decline]]);
    return chosen;
};
