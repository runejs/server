import { readFileSync } from 'fs';
import { join } from 'path';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import type { Player } from '@engine/world/actor/player/player';
import type { PlayerSave } from '@engine/world/actor/player/player-data';
import { saveDirectory } from '@engine/world/actor/player/player-data';
import { Position } from '@engine/world/position';
import { hitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { filestore } from '@server/game/game-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * What the world shows a player in the middle of each quest that changes it, looked at in the client: as the quest comes to that stage, and
 * just the same after a logout, a death and a restart of the server; and what somebody at other stages sees who stands beside them, which is
 * their own (plans/server/review/quest-states.md). How a player gets there is each quest's own scene's.
 */
interface Shown {
    what: string;
    /** Where one stands to see it. */
    from: [x: number, y: number, level?: number];
    /** The object on the map, or whom to look for. */
    object?: string;
    npc?: RegExp;
    /** The varbit it looks by. */
    varbit?: number;
}

const LOOKS: Shown[] = [
    { what: 'Juliet', from: [3158, 3427, 1], npc: /^Juliet$/ },
    { what: "Prysin's key in the drain", from: [3225, 3494], object: 'object:2843@3225,3495', varbit: 2568 },
    { what: "Prysin's key in the sewer", from: [3225, 9896], object: 'object:17431@3225,9897', varbit: 2568 },
    { what: "Silverlight's case", from: [3204, 3471], object: 'object:17428@3204,3469', varbit: 2567 },
    { what: 'the stone table', from: [3229, 3379], object: 'object:17454@3227,3369', varbit: 2569 },
    { what: "the altar's skull", from: [3120, 9567], object: 'object:2146@3120,9566', varbit: 2130 },
    { what: "the altar's skeleton", from: [3120, 9567], object: 'object:15060@3120,9569', varbit: 2128 },
    { what: 'lever A', from: [3108, 9747], object: 'object:146@3108,9745', varbit: 1788 },
    { what: 'the door that lever D opens', from: [3101, 9760], object: 'object:140@3100,9760', varbit: 1797 },
    { what: "Oddenstein's chicken", from: [3110, 3364, 2], npc: /^(Chicken|Ernest)$/ },
    { what: 'Grubfoot', from: [2957, 3512], npc: /^Grubfoot$/, varbit: 2378 },
    { what: "the witch's cauldron", from: [3032, 3506], object: 'object:17163@3031,3507', varbit: 2494 },
    { what: "Varrock's Mage of Zamorak", from: [3260, 3385], npc: /^Mage of Zamorak$/ },
];

interface QuestAt {
    id: string;
    progress: number;
    metadata?: Record<string, unknown>;
}

/** Each quest at a stage where the world looks other than before, one player in them all; and how it looks. */
const MIDWAY: { when: string; quests: QuestAt[]; looks: Record<string, unknown> }[] = [
    {
        when: 'earlier on',
        quests: [
            { id: 'rs:romeo_and_juliet', progress: 60 },
            { id: 'rs:demon_slayer', progress: 2, metadata: { keyWashed: true } },
            { id: 'rs:the_restless_ghost', progress: 4 },
            // Levers A and D down
            { id: 'rs:ernest_the_chicken', progress: 2, metadata: { levers: 0b1001 } },
            { id: 'rs:goblin_diplomacy', progress: 4 },
            { id: 'rs:black_knights_fortress', progress: 3 },
            { id: 'rs:enter_the_abyss', progress: 2 },
        ],
        looks: {
            Juliet: 'nothing',
            "Prysin's key in the drain": 'Drain, 1',
            "Prysin's key in the sewer": 'Rusty key, 1',
            "the altar's skull": 'Altar, 1',
            "the altar's skeleton": 'nothing, 1',
            'lever A': 'Lever A, 1',
            'the door that lever D opens': 'Door, 1',
            "Oddenstein's chicken": 'Chicken',
            Grubfoot: 'Grubfoot, 4',
            "the witch's cauldron": 'Cauldron, 1',
            "Varrock's Mage of Zamorak": 'Mage of Zamorak',
        },
    },
    {
        when: 'later on',
        quests: [
            { id: 'rs:demon_slayer', progress: 29, metadata: { summoningSeen: true } },
            { id: 'rs:goblin_diplomacy', progress: 5 },
            { id: 'rs:ernest_the_chicken', progress: 2, metadata: { ernestRestored: true } },
        ],
        looks: {
            Juliet: 'Juliet',
            // Prysin's key has done its work, and is in neither place
            "Prysin's key in the drain": 'Drain, 2',
            "Prysin's key in the sewer": expect.stringMatching(/^(Mud|nothing), 2$/),
            "Silverlight's case": 'Sword case, 1',
            'the stone table': 'Stone table, 1',
            Grubfoot: 'Grubfoot, 5',
            // Ernest thanked them, and is not there any more either
            "Oddenstein's chicken": 'nothing',
            "Varrock's Mage of Zamorak": 'nothing',
        },
    },
];
const HOME = { x: 3222, y: 3218, level: 0 };
const STURDY = { hitpoints: 99, defence: 99 };
const WORLD = { seed: 2234, leaveOutNpcSpawns: [] };

describe.each(MIDWAY)('the world in the middle of the quests, $when', ({ when, quests, looks }) => {
    /** Where the player beside them is in the quests. */
    const another = MIDWAY.find(each => each.when !== when)!;
    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;
    let before: Record<string, string>;
    let midway: Record<string, string>;

    const server = () => scene.world.findPlayer(scene.username)!;
    const beside = () => scene.world.findPlayer(scene.secondUsername);
    const valueIn = async (varbit: number, viewer: PlayerChannel): Promise<number> => {
        const { index } = filestore.configStore.varbitStore.getVarbit(varbit)!;
        return getVarbitMorphIndex(varbit, { [index]: (await viewer.varp(index)).value });
    };
    /** What a player's client has there. */
    const shownTo = async (viewer: PlayerChannel, { object, npc, varbit }: Shown): Promise<string> => {
        const { entities } = await viewer.look(10);
        const found = entities.find(({ ref, type, name }) => (object ? ref === object : type === 'npc' && npc!.test(name ?? '')));
        const value = varbit === undefined ? '' : `, ${await valueIn(varbit, viewer)}`;
        return `${found?.name ?? 'nothing'}${value}`;
    };
    /** Goes from one to the next, with whoever is beside them, and says what each has there. */
    const lookAround = async (viewers: PlayerChannel[]): Promise<Record<string, string>[]> => {
        const seen: Record<string, string>[] = viewers.map(() => ({}));
        for (const look of LOOKS) {
            for (const each of [server(), beside()]) {
                each?.interfaceState.closeAllSlots();
                each?.teleport(new Position(...look.from));
            }
            await time.advance(4);
            for (const [index, viewer] of viewers.entries()) {
                seen[index][look.what] = await shownTo(viewer, look);
            }
        }
        return seen;
    };
    const looksAround = async (): Promise<Record<string, string>> => (await lookAround([player]))[0];
    const comesTo = (someone: Player, stages: QuestAt[]): void => {
        for (const { id, progress, metadata } of stages) {
            Object.assign(someone.getQuest(id).metadata, metadata);
            someone.setQuestProgress(id, progress);
        }
    };

    beforeAll(async () => {
        scene = await Scene.create(WORLD);
        scene.placePlayer({ at: HOME, skills: STURDY });
        scene.placeSecondPlayer({ at: { ...HOME, x: HOME.x + 1 }, skills: STURDY });
        const begun = await scene.begin();
        ({ player, time } = begun);
        second = begun.second!;
        before = await looksAround();
        comesTo(server(), quests);
        comesTo(beside()!, another.quests);
        await time.advance(2);
        midway = await looksAround();
    }, 600_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is as the quests have made it, and was not so before', () => {
        expect(midway).toMatchObject(looks);
        const changed = LOOKS.filter(({ what }) => before[what] !== midway[what]).map(({ what }) => what);
        const others = LOOKS.filter(({ what }) => !(what in looks)).map(({ what }) => what);
        // What none of these quests touches is as it was
        expect(others.filter(what => changed.includes(what))).toEqual([]);
        expect(changed.length).toBeGreaterThan(3);
    });

    it("is each player's own, side by side", async () => {
        try {
            const [theirs, others] = await lookAround([player, second]);
            expect(theirs).toEqual(midway);
            expect(others).toMatchObject(another.looks);
        } finally {
            // They are alone from here on
            beside()?.logout();
            scene.loseSecondClient(time, 'killed');
            await time.advance(1);
        }
    }, 300_000);

    it('is the same after a logout', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(await looksAround()).toEqual(midway);
    }, 300_000);

    it('is the same after a death', async () => {
        dealDamage(server(), { damage: hitpointsOf(server()) });
        await time.advance(12);
        expect(hitpointsOf(server())).toBeGreaterThan(0);
        expect(await looksAround()).toEqual(midway);
    }, 300_000);

    it('is the same after the server has stopped and started again', async () => {
        server().logout();
        await time.advance(2);
        const save = JSON.parse(readFileSync(join(saveDirectory(), `${scene.username}.json`), 'utf8')) as PlayerSave;
        await scene.destroy();
        scene = await Scene.create(WORLD);
        scene.placePlayer({ save });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        expect(await looksAround()).toEqual(midway);
    }, 600_000);
});
