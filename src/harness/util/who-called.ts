/** What only passes a window or a packet on, and is not who wanted it. */
const PASSES_ON =
    /src\/(harness\/util\/(who-called|widget-faults|window-faults|misfits|server-errors)|engine\/interface\/interface-state|engine\/net\/outbound-packet-handler)\.ts/;
/** Whose doing it was: content, a click, or the scene itself. */
const DOER = /^src\/(plugins|harness|engine\/net\/inbound-packets)\//;
const DEEP = 40;

/** The lines of our own code in a stack, the nearest first: "src/plugins/objects/bank/deposit-box.plugin.ts:16". */
export const callersIn = (stack: string): string[] =>
    stack.split('\n').flatMap(line => {
        const found = /(src\/[\w\-./]+\.ts):(\d+)/.exec(line);
        return found && !line.includes('node_modules') && !PASSES_ON.test(found[1]) ? [`${found[1]}:${found[2]}`] : [];
    });

/** Who is calling now: the nearest of our own code, and behind it the content, the click or the scene that wanted it. */
export const whoCalled = (): string => {
    const { stackTraceLimit } = Error;
    Error.stackTraceLimit = DEEP;
    const callers = callersIn(new Error().stack ?? '');
    Error.stackTraceLimit = stackTraceLimit;
    const doer = callers.find(caller => DOER.test(caller));
    return [...new Set([callers[0], doer])].filter(Boolean).join(' for ') || 'nobody of ours';
};
