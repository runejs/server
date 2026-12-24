import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import type { Quest } from '@engine/world/actor/player/quest';
import { Filestore } from '@runejs/filestore';
import { askedIn, constantsIn, keyOfTitle, keysIn, loosely } from './quest-keys';

/**
 * Many things ask for a quest that is not built yet: a shopkeeper, a gate, a skill. Nothing comes of a key spelled in two ways
 * until the quest is there, and then half of them do not know it. So there is one list of the quests that are asked for and not
 * built (quests-not-built.json), each key by the title the 435's own quest list has for it. When one is built, its key leaves
 * the list; when a new one is asked for, it goes in.
 */
interface NotBuilt {
    /** By key, the title in the game's quest list. A part of a quest has the quest's key and a name of its own behind it. */
    titled: Record<string, string>;
    /** By key, what it is: the 435's quest list does not have it. */
    others: Record<string, string>;
}
const LIST = join('src', 'plugins', 'quests', 'quests-not-built.json');
const { titled, others }: NotBuilt = JSON.parse(readFileSync(LIST, 'utf8'));

const QUEST_LIST = 274;
interface Child {
    text?: string;
    children?: Child[];
}
/** What the game's quest list says, its headings among it. */
const titles = (): string[] => {
    const texts = ({ text, children = [] }: Child): string[] => [...(text ? [text] : []), ...children.flatMap(texts)];
    return texts(new Filestore('cache', { xteas: {} }).widgetStore.decodeWidget(QUEST_LIST) as unknown as Child);
};

const filesIn = (folder: string): string[] =>
    readdirSync(folder, { recursive: true, encoding: 'utf-8' })
        .filter(file => /\.(ts|json)$/.test(file))
        .map(file => join(folder, file));

const built = (): string[] =>
    filesIn(__dirname)
        .filter(file => file.endsWith('.plugin.ts') && !/dynamic|set-pieces/.test(file))
        .flatMap(file => ((require(file).default.quests ?? []) as Quest[]).map(({ id }) => id));

describe('the quests that are asked for', () => {
    // The tools name quests in words, for people; this folder's own files are the list and its test
    const texts = [...filesIn('src'), ...filesIn('data')]
        .filter(file => !/^src.tools|quest-keys|quests-not-built/.test(file))
        .map(file => readFileSync(file, 'utf8'));
    const constants = new Map(texts.flatMap(constantsIn));
    const byShape = new Set(texts.flatMap(text => askedIn(text, constants)));
    const inTheGame = titles();
    const known = new Set([...built(), ...Object.keys(titled), ...Object.keys(others)]);

    it('are built, or on the list of those that are not', () => {
        expect([...byShape].filter(key => !known.has(key)).sort()).toEqual([]);
    });

    it('have one key each: nothing else is called nearly so', () => {
        const registries = ['item-registry', 'npc-registry'].flatMap(name => keysIn(readFileSync(`data/config/${name}.json`, 'utf8')));
        const things = new Set(registries);
        const quests = new Set([...inTheGame.map(keyOfTitle), ...known].map(loosely));
        const twins = new Set(texts.flatMap(keysIn).filter(key => !known.has(key) && !things.has(key) && quests.has(loosely(key))));
        expect([...twins].sort()).toEqual([]);
    });

    it('stand on the list while somebody asks, and until they are built', () => {
        const named = new Set(texts.flatMap(keysIn));
        const listed = [...Object.keys(titled), ...Object.keys(others)];
        expect(listed.filter(key => !named.has(key))).toEqual([]);
        expect(listed.filter(key => built().includes(key))).toEqual([]);
    });

    it('go by their title in the 435 quest list', () => {
        const wrong = Object.entries(titled).filter(
            ([key, title]) => !inTheGame.includes(title) || !(key === keyOfTitle(title) || key.startsWith(`${keyOfTitle(title)}_`)),
        );
        expect(wrong).toEqual([]);
        // What has a title belongs above
        expect(Object.keys(others).filter(key => inTheGame.map(keyOfTitle).map(loosely).includes(loosely(key)))).toEqual([]);
    });
});

describe('the finding of quest keys', () => {
    it('knows the ways one is asked for', () => {
        expect(askedIn(`const GATE = 'rs:the_feud';\nquestProgressOf(player, GATE)`)).toEqual(['rs:the_feud']);
        expect(askedIn('getQuest(FAR_AWAY)', new Map([['FAR_AWAY', 'rs:regicide']]))).toEqual(['rs:regicide']);
        expect(askedIn(`{ "quest": "rs:cabin_fever", "message": "No." }`)).toEqual(['rs:cabin_fever']);
        expect(askedIn(`quests: { 'rs:swan_song': 'complete', 'rs:the_golem': 1 }`)).toEqual(['rs:swan_song', 'rs:the_golem']);
        expect(askedIn(`player.sendMessage('rs:rope')`)).toEqual([]);
    });

    it('sees two spellings of one title as the same, and no two titles', () => {
        for (const [one, other] of [
            ['rs:fremennik_trials', 'rs:the_fremennik_trials'],
            ['rs:tourist_trap', 'rs:the_tourist_trap'],
            ['rs:watchtower', 'rs:watch_tower'],
            ['rs:mournings_end_part_ii', 'rs:mournings_ends_part_2'],
        ]) {
            expect([one, loosely(one)]).toEqual([one, loosely(other)]);
        }
        const loose = titles().map(keyOfTitle).map(loosely);
        expect(loose.filter((title, at) => title && loose.indexOf(title) !== at)).toEqual([]);
    });
});
