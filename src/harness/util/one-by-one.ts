/** Clicks that are each judged by themselves: one that comes to nothing is noted, and does not hide the next. */
export const oneByOne = () => {
    const wrong: string[] = [];
    return {
        tries: async (what: string, click: () => Promise<unknown>): Promise<void> => {
            try {
                await click();
            } catch (error) {
                const lines = String((error as Error).message ?? error).split('\n');
                // Jest has what was wanted and what came further down
                const [first, ...rest] = lines.map(line => line.trim()).filter(line => line);
                wrong.push([`${what}: ${first}`, ...rest.filter(line => /^(Expected|Received)/.test(line))].join(' | '));
            }
        },
        judged: (): void => expect(wrong).toEqual([]),
    };
};
