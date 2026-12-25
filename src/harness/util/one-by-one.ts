/** Clicks that are each judged by themselves: one that comes to nothing is noted, and does not hide the next. */
export const oneByOne = () => {
    const wrong: string[] = [];
    return {
        tries: async (what: string, click: () => Promise<unknown>): Promise<void> => {
            try {
                await click();
            } catch (error) {
                wrong.push(`${what}: ${String((error as Error).message ?? error).split('\n')[0]}`);
            }
        },
        judged: (): void => expect(wrong).toEqual([]),
    };
};
