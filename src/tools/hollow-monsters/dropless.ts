/**
 * The monsters that ought to leave something and do not yet (known-dropless.json): why, and the NPC keys. One that rightly leaves
 * nothing is not among them: its own config says so, and who says it (`"___nothing": { "drops": "..." }`).
 */
export type KnownDropless = Record<string, string[]>;

/** The monsters without drops that nobody has given a reason for. */
export const unexplained = (dropless: Iterable<string>, known: KnownDropless): string[] => {
    const explained = new Set(Object.values(known).flat());
    return [...new Set(dropless)].filter(key => !explained.has(key)).sort();
};

/** The list without those that leave something by now, or whose own config says why they do not. */
export const stillDropless = (known: KnownDropless, isDropless: (key: string) => boolean): KnownDropless =>
    Object.fromEntries(
        Object.entries(known)
            .map(([reason, keys]) => [reason, keys.filter(isDropless)] as const)
            .filter(([, keys]) => keys.length),
    );

/** One reason a line, so that two branches that each shorten the list seldom touch the same one. */
export const writtenDropless = (known: KnownDropless): string =>
    `{\n${Object.entries(known)
        .map(([reason, keys]) => `    ${JSON.stringify(reason)}: ${JSON.stringify(keys)}`)
        .join(',\n')}\n}\n`;
