// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { QuestKey } from '@engine/config/quest-config';
import type { Npc } from '@engine/world/actor/npc';
import { Player } from '@engine/world/actor/player/player';
import { type MineState, QUEST_ID, Stage, ZEALOTS_KEY, mineVarps } from './stages';
import { talkToZealot } from './zealot';

// The lines are measured in the 435 cache's own font
jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});

const ZEALOT = 1528;

/** A player who clicks on through every box, and picks what they are told to; `said` has each box, a menu as its options. */
const talker = (progress: QuestKey, state: Partial<MineState>, pack: string[], picks: string[]) => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata: { ...state } as Record<string, unknown> };
    const said: string[] = [];
    let lines: string[] = [];
    let missed: string | undefined;
    const player = Object.create(Player.prototype) as Player;
    const own = {
        type: 'player',
        metadata: {},
        displayName: 'Player',
        getQuest: () => quest,
        setQuestProgress: (_: string, to: QuestKey) => Object.assign(quest, { progress: to }),
        sendQuestVarps: () => undefined,
        inventory: { has: (key: string) => pack.includes(key) },
        removeFirstItem: (key: string) => {
            const slot = pack.indexOf(key);
            pack.splice(slot, slot === -1 ? 0 : 1);
            return slot;
        },
        outgoingPackets: {
            setWidgetNpcHead: () => (lines = []),
            setWidgetPlayerHead: () => (lines = []),
            playWidgetAnimation: () => undefined,
            updateWidgetString: (_widget: number, child: number, text: string) => {
                // The title comes first, and begins a new menu
                lines = child === 0 ? [] : lines;
                lines[child] = text;
            },
        },
        interfaceState: {
            openWidget: () => said.push(lines.slice(1).join(' ')),
            closeAllSlots: () => undefined,
            widgetClosed: async () => {
                if (lines[0] === undefined) {
                    return { data: 0 };
                }
                const options = lines.slice(1);
                const picked = picks.shift();
                const at = options.indexOf(picked!);
                if (at === -1) {
                    missed = picked;
                    said.push(options.join(' | '));
                    return {};
                }
                return { data: at + 1 };
            },
        },
    };
    for (const [name, value] of Object.entries(own)) {
        Object.defineProperty(player, name, { value, writable: true });
    }
    return { player, quest, said, pack, missed: () => missed };
};

const talk = async (progress: QuestKey, state: Partial<MineState> = {}, pack: string[] = [], picks: string[] = []) => {
    const one = talker(progress, state, pack, picks);
    await talkToZealot({ player: one.player, npc: { id: ZEALOT, name: 'Zealot' } as Npc } as never);
    return one;
};

describe('the zealot of Mort Ridge', () => {
    it('is sent as recorded: varps 382 and 383 of OSRS 1768, tick 5881', () => {
        const from = (varbit: number) => varbit - 2384;
        const metadata = { heardOfKey: true, valveUnlocked: true, pointsThrown: true };
        const values = mineVarps({ progress: 7, complete: false, metadata } as never, null as never);
        expect(values[0]).toEqual({ varp: 382, value: 7 });
        const on = values.flatMap(value => ('varbit' in value && value.value ? [from(value.varbit)] : []));
        expect(on).toEqual([0, 9, 13]);
    });

    it('leads whoever follows Saradomin to the mines, round about and back', async () => {
        const { quest, said } = await talk(
            Stage.notStarted,
            {},
            [],
            [
                'I follow the path of Saradomin.',
                'I come seeking challenges and quests.',
                'What quest is that then?',
                'Why was everyone in the mines slaughtered?',
                'How does a lost artefact that was only legendary help?',
                'Is there any other way into the mines?',
                'Where is the second entrance to the mines?',
                'I must be going now.',
            ],
        );
        expect(quest).toMatchObject({ progress: Stage.started, metadata: { heardOfKey: true } });
        expect(said.at(-1)).toMatch(/Farewell\./);
    });

    it('tells nobody of the mines who serves Zamorak', async () => {
        const { quest } = await talk(Stage.notStarted, {}, [], ['I serve only Zamorak.', 'What is this quest of which you speak?']);
        expect(quest.progress).toBe(Stage.notStarted);
    });

    /** Every way through a talk, by trying each option of each menu that has not been taken there yet. */
    it('has an answer to everything that can be said to him', async () => {
        const stages: [QuestKey, Partial<MineState>, string[]][] = [
            ...Object.values(Stage).flatMap((stage): [QuestKey, Partial<MineState>, string[]][] => [
                [stage, {}, []],
                [stage, { heardOfKey: true }, [ZEALOTS_KEY]],
            ]),
            ['complete', {}, []],
            ['complete', { heardOfKey: true }, []],
            ['complete', { heardOfKey: true }, [ZEALOTS_KEY]],
        ];
        for (const [stage, state, pack] of stages) {
            const asked = new Set<string>();
            const ways: string[][] = [[]];
            while (ways.length) {
                const way = ways.pop()!;
                const { said, missed } = await talk(stage, state, [...pack], [...way, '?']);
                if (missed() !== '?') {
                    // It ended with somebody's words, and not with the choice itself
                    expect({ way, last: said.at(-1) }).not.toMatchObject({ last: expect.stringContaining('|') });
                    continue;
                }
                for (const option of said.at(-1)!.split(' | ')) {
                    if (!asked.has(option)) {
                        asked.add(option);
                        ways.push([...way, option]);
                    }
                }
            }
            // Told that Dayth is beaten, he has the last word
            const hasTheLastWord = stage === Stage.beatDayth || stage === Stage.foundCrystals;
            expect({ stage, isAsked: asked.size > 0 }).toEqual({ stage, isAsked: !hasTheLastWord });
        }
    });

    it('has his key back from whoever gives it', async () => {
        const { quest, pack } = await talk(
            'complete',
            { heardOfKey: true },
            [ZEALOTS_KEY],
            [
                "I've done it, I've managed to recreate the salve amulet!",
                'Correction, the key that was in your possession.',
                "Ok, I've finished with it now anyway.",
            ],
        );
        expect(quest.metadata.heardOfKey).toBe(false);
        expect(pack).toEqual([]);
    });
});
