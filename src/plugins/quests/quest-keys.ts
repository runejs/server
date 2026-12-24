/** A quest's key as its title makes it: "The Knight's Sword" is `rs:the_knights_sword`, "Romeo & Juliet" `rs:romeo_and_juliet`. */
export const keyOfTitle = (title: string): string =>
    `rs:${title
        .toLowerCase()
        .replace(/'/g, '')
        .replace(/&/g, 'and')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')}`;

const ROMAN: Record<string, string> = { i: '1', ii: '2' };

/** What is left of a key when two people have spelled the same title: no article, no "quest", no plurals, no Roman numbers. */
export const loosely = (key: string): string =>
    key
        .replace(/^rs:/, '')
        .split('_')
        .filter((word, at) => !(at === 0 && /^(the|a)$/.test(word)) && word !== 'quest')
        .map(word => (ROMAN[word] ?? word).replace(/s$/, ''))
        .join('');

const KEY = String.raw`['"\`](rs:[a-z0-9_]+)['"\`]`;
/** `quest: 'rs:…'`, `"questId": "rs:…"` and the like. */
const FIELD = new RegExp(String.raw`\b(?:quest|questId|barcrawl)['"]?\s*[:=]\s*${KEY}`, 'g');
/** `quests: { 'rs:…': 'complete' }`, what an item or a fish asks for. */
const FIELDS = /\bquests['"]?\s*:\s*\{([^}]*)\}/g;
const ASKS = 'questProgressOf|getQuest|hasQuestRequirement|findQuest|hasStarted';
const CALL = new RegExp(String.raw`\b(?:${ASKS})\([^()\n]*?${KEY}`, 'g');
const CALL_BY_NAME = new RegExp(String.raw`\b(?:${ASKS})\([^()\n]*?\b([A-Z][A-Z_0-9]+)\b`, 'g');
const CONSTANT = new RegExp(String.raw`\bconst ([A-Z][A-Z_0-9]+)(?::[^=\n]+)? = ${KEY}`, 'g');

const all = (text: string, pattern: RegExp): string[] => [...text.matchAll(pattern)].map(match => match[1]);

/** The quest keys a file asks for by the shape of what it says; `constants` are those other files export. */
export const askedIn = (text: string, constants: ReadonlyMap<string, string> = new Map()): string[] => {
    const own = new Map([...text.matchAll(CONSTANT)].map(([, name, key]) => [name, key]));
    return [
        ...all(text, FIELD),
        ...all(text, FIELDS).flatMap(inner => all(inner, new RegExp(String.raw`${KEY}\s*:`, 'g'))),
        ...all(text, CALL),
        ...all(text, CALL_BY_NAME).flatMap(name => own.get(name) ?? constants.get(name) ?? []),
    ];
};

/** Every key a file names, but for what it calls itself. */
export const keysIn = (text: string): string[] => all(text.replace(/^.*\bpluginId\b.*$/gm, ''), new RegExp(KEY, 'g'));

export const constantsIn = (text: string): [name: string, key: string][] =>
    [...text.matchAll(CONSTANT)].map(([, name, key]) => [name, key] as [string, string]);
