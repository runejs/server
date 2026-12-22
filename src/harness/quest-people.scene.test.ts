import { appendFileSync } from 'fs';
import { findNpc } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { FORTRESS_GUARD, Stage as Fortress, SIR_AMIK } from '@plugins/quests/black-knights-fortress/stages';
import { ARIS, Stage as Demon, PRYSIN, ROVIN, TRAIBORN } from '@plugins/quests/demon-slayer/stages';
import { Stage as Ernest, ODDENSTEIN, VERONICA } from '@plugins/quests/ernest-the-chicken/stages';
import { GENERALS, GRUBFOOT, Stage as Goblins } from '@plugins/quests/goblin-diplomacy/stages';
import { LUTHAS, Stage as Pirate, REDBEARD_FRANK, WYDIN } from '@plugins/quests/pirates-treasure/stages';
import {
    HASSAN,
    JAIL_GUARD,
    JOE,
    LADY_KELI,
    LEELA,
    NED,
    OSMAN,
    PRINCE_ALI,
    Stage as PrinceAli,
} from '@plugins/quests/prince-ali-rescue/stages';
import { Stage as Romeo } from '@plugins/quests/romeo-and-juliet/stages';
import { Stage as Runes } from '@plugins/quests/rune-mysteries/stages';
import {
    BARAEK,
    BlackArm,
    CURATOR,
    KATRINE,
    KING_ROALD,
    Phoenix,
    STRAVEN,
    TRAMP,
    WEAPONSMASTER,
    progressFor,
} from '@plugins/quests/shield-of-arrav/stages';
import { SIR_VYVIN, SQUIRE, Stage as Sword, THURGO } from '@plugins/quests/the-knights-sword/stages';
import { Stage as Ghost } from '@plugins/quests/the-restless-ghost/stages';
import { HARLOW, MORGAN, Stage as Vampire } from '@plugins/quests/vampire-slayer/stages';
import type { Interfaces, PlayerChannel, WidgetView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

const RELDO = 'rs:reldo';
const phoenix = (stage: number) => progressFor({ phoenix: stage, blackArm: BlackArm.notStarted });
const blackArm = (stage: number) => progressFor({ phoenix: Phoenix.notStarted, blackArm: stage });

/** Each quest's people, and the stages it goes through; every quest is also tried as finished. */
const QUESTS: { quest: string; stages: number[]; people: string[] }[] = [
    { quest: 'rs:black_knights_fortress', stages: Object.values(Fortress), people: [SIR_AMIK, FORTRESS_GUARD] },
    { quest: 'rs:cooks_assistant', stages: [0, 50], people: ['rs:lumbridge_castle_cook'] },
    { quest: 'rs:demon_slayer', stages: Object.values(Demon), people: [ARIS, PRYSIN, ROVIN, TRAIBORN] },
    { quest: 'rs:dorics_quest', stages: [0, 10], people: ['rs:doric'] },
    { quest: 'rs:ernest_the_chicken', stages: Object.values(Ernest), people: [VERONICA, ODDENSTEIN] },
    {
        quest: 'rs:goblin_diplomacy',
        stages: Object.values(Goblins),
        people: [GENERALS.rework.bentnoze, GENERALS.rework.wartface, GRUBFOOT.brown, 'rs:aggie'],
    },
    { quest: 'rs:imp_catcher', stages: [0, 1], people: ['rs:wizard_mizgog', 'rs:wizard_grayzag'] },
    { quest: 'rs:pirates_treasure', stages: Object.values(Pirate), people: [REDBEARD_FRANK, LUTHAS, WYDIN] },
    {
        quest: 'rs:prince_ali_rescue',
        stages: Object.values(PrinceAli),
        people: [HASSAN, OSMAN, LEELA, JOE, JAIL_GUARD, LADY_KELI, PRINCE_ALI, NED],
    },
    {
        quest: 'rs:romeo_and_juliet',
        stages: Object.values(Romeo),
        people: ['rs:romeo', 'rs:juliet', 'rs:father_lawrence', 'rs:apothecary', 'rs:draul_leptoc', 'rs:phillipa'],
    },
    { quest: 'rs:rune_mysteries', stages: Object.values(Runes), people: ['rs:duke_horacio', 'rs:sedridor', 'rs:aubury'] },
    { quest: 'rs:sheep_shearer', stages: [0, 1], people: ['rs:fred_the_farmer'] },
    {
        quest: 'rs:shield_of_arrav',
        stages: [
            ...Object.values(Phoenix)
                .filter(stage => stage < Phoenix.complete)
                .map(phoenix),
            ...Object.values(BlackArm)
                .filter(stage => stage > BlackArm.notStarted && stage < BlackArm.complete)
                .map(blackArm),
        ],
        people: [RELDO, BARAEK, TRAMP, KATRINE, STRAVEN, WEAPONSMASTER, CURATOR, KING_ROALD],
    },
    { quest: 'rs:the_knights_sword', stages: Object.values(Sword), people: [SQUIRE, RELDO, THURGO, SIR_VYVIN] },
    {
        quest: 'rs:the_restless_ghost',
        stages: Object.values(Ghost),
        people: ['rs:father_aereck', 'rs:father_urhney', 'rs:restless_ghost'],
    },
    { quest: 'rs:vampire_slayer', stages: Object.values(Vampire), people: [MORGAN, HARLOW] },
    { quest: 'rs:witchs_potion', stages: [0, 50, 75], people: ['rs:hetty'] },
];

/**
 * Every person of every free-to-play quest, talked to at every stage of it by a player with nothing in the pack: they
 * always have something to say, and the talk comes to an end. The dead-click check only knows that a click has a handler.
 *
 * What they say is written to the file QUEST_TALKS names, if it is set, for a reader to judge whether it fits the stage.
 */
describe('the quest people at every stage', () => {
    const PLAYER = { x: 3222, y: 3217 };
    const PERSON = { x: 3222, y: 3219 };
    /** The goblin generals' quarrel, read out to its last option, takes some 200 ticks. */
    const LONGEST_TALK = 500;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 95 });
        scene.removeNpcsInView(PLAYER);
        scene.placePlayer({ at: PLAYER });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const setStage = (quest: string, stage: number | 'complete') => {
        server().quests = server().quests.filter(each => each.questId !== quest);
        if (stage === 'complete') {
            // As a save holds it: no scroll and no rewards
            Object.assign(server().getQuest(quest), { progress: 'complete', complete: true });
        } else {
            server().setQuestProgress(quest, stage);
        }
    };

    const boxLines = ({ widgets }: Interfaces): WidgetView[] =>
        [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])]
            .filter(widget => widget.visible && widget.text)
            // Top to bottom as they read, as talkThrough has them
            .sort((one, other) => one.y - other.y || one.x - other.x);

    /** Reads a talk to its end, taking at each menu the first option not taken yet. */
    const hearOut = async (): Promise<{ said: string[]; ended: boolean }> => {
        const said: string[] = [];
        const taken = new Set<string>();
        let previous = '';
        let idle = 0;
        for (let tick = 0; tick < LONGEST_TALK; tick++) {
            const { observations } = await time.advance(1);
            said.push(
                ...observations.filter(each => each.type === 'message.ReceiveChatboxMessage').map(each => String(each.message)),
                // Shouted over their head, as Lady Keli does once she has been tied up
                ...observations.filter(each => each.type === 'npc.chat').map(each => String(each.text)),
            );
            const interfaces = await player.interfaces();
            const lines = boxLines(interfaces);
            const texts = lines.map(line => line.text!);
            if (lines.length === 0) {
                // A talk may pause between two boxes; over once nothing has come for a while
                idle++;
                if (idle >= 8) {
                    return { said, ended: true };
                }
                continue;
            }
            idle = 0;
            const current = JSON.stringify(texts);
            if (current !== previous) {
                previous = current;
                const read = texts.filter(text => text !== 'Click here to continue').join(' ');
                // Drawn once more after a click, until the next box is there
                if (read !== said[said.length - 1]) said.push(read);
                continue;
            }
            // Only what the client lets the player press: a menu's options, or "Click here to continue"; a timed line has none
            const buttons = lines.filter(line => line.buttonType);
            const click = buttons.find(button => !taken.has(button.text!)) ?? buttons[buttons.length - 1];
            if (click) {
                if (click.text !== 'Click here to continue') taken.add(click.text!);
                await player.click(click.ref);
                previous = '';
            }
        }
        return { said, ended: false };
    };

    const talkAt = async (person: Npc) => {
        server().interfaceState.closeAllSlots();
        server().teleport(new Position(PLAYER.x, PLAYER.y, 0));
        await time.advance(3);
        const seen = (await player.look(6)).entities.find(
            each => each.type === 'npc' && each.at.x === person.position.x && each.at.y === person.position.y,
        );
        if (!seen) {
            throw new Error(`${person.key} is not to be seen at ${PERSON.x}, ${PERSON.y}`);
        }
        await player.click(seen.ref, 'Talk-to');
        return hearOut();
    };

    const cases = QUESTS.flatMap(({ quest, stages, people }) =>
        people.map(person => ({ quest, person, stages: [...stages, 'complete' as const] })),
    );

    it.each(cases)(
        '$quest: $person',
        async ({ quest, person, stages }) => {
            expect(findNpc(person)).toBeTruthy();
            const wrong: string[] = [];
            for (const stage of stages) {
                setStage(quest, stage);
                // Someone new each time: the Weaponsmaster attacks a player who is no Phoenix, and would not stop to talk
                const npc = await scene.world.spawnNpc(person, new Position(PERSON.x, PERSON.y, 0), 'SOUTH', 0, null, { respawn: false });
                server().skills.setHitpoints(server().skills.hitpoints.levelForExp);
                try {
                    const { said, ended } = await talkAt(npc);
                    if (process.env.QUEST_TALKS) {
                        appendFileSync(process.env.QUEST_TALKS, `## ${quest} ${stage}: ${person}\n${said.join('\n')}\n\n`);
                    }
                    if (said.length === 0) wrong.push(`${stage}: says nothing`);
                    if (said.some(line => line.includes('Nothing interesting happens'))) wrong.push(`${stage}: nothing interesting`);
                    if (said.some(line => line.includes('you are dead'))) wrong.push(`${stage}: the player died`);
                    if (!ended) wrong.push(`${stage}: never ends`);
                } finally {
                    scene.world.deregisterNpc(npc);
                }
            }
            setStage(quest, 0);
            expect(wrong).toEqual([]);
        },
        900_000,
    );
});
