import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { serverConfig } from '@server/game/game-server';
import type { ClientMusic, PlayerChannel } from './player';
import { Scene } from './scene';
import { describeNeeding } from './scene-needs';
import type { Lockstep } from './time';

/** Records the jingles the server sends a player, by id. */
const recordJingles = (actor: Player): number[] => {
    const sent: number[] = [];
    const playQuickSong = actor.outgoingPackets.playQuickSong.bind(actor.outgoingPackets);
    actor.outgoingPackets.playQuickSong = (id: number, lengthMs: number) => {
        sent.push(id);
        playQuickSong(id, lengthMs);
    };
    return sent;
};

/** Gives a skill the experience for a level, through the experience path every skill uses. */
const raiseTo = (actor: Player, skill: Skill, level: number): void => {
    const needed = actor.skills.getExpForLevel(level) - actor.skills.get(skill).exp;
    actor.skills.addExp(skill, needed / serverConfig.expRate);
};

/**
 * The jingles of data/config/music/jingles.json, as the server sends them: a skill's jingle on a level, its other one
 * on a level that unlocks something (2004scape's lists), a quest-complete jingle, and death2 as the player dies.
 */
describe('jingles', () => {
    let scene: Scene;
    let time: Lockstep;
    const heard: Record<string, number[]> = {};

    beforeAll(async () => {
        scene = await Scene.create({ seed: 21 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ time } = await scene.begin());
        const actor = scene.world.findPlayer(scene.username)!;
        const sent = recordJingles(actor);
        const step = async (name: string, act: () => void): Promise<void> => {
            act();
            await time.advance(3);
            heard[name] = sent.splice(0);
            // The next level-up waits for this one's box to be read
            actor.interfaceState.closeAllSlots();
            await time.advance(1);
        };

        await step('attack 2', () => raiseTo(actor, Skill.ATTACK, 2));
        await step('attack 5', () => raiseTo(actor, Skill.ATTACK, 5));
        await step('strength 2', () => raiseTo(actor, Skill.STRENGTH, 2));
        await step('magic 3', () => raiseTo(actor, Skill.MAGIC, 3));
        await step('magic 4', () => raiseTo(actor, Skill.MAGIC, 4));
        await step('agility 2', () => raiseTo(actor, Skill.AGILITY, 2));
        // Construction's second jingle at every tenth level, as recorded: 39 plays the first, 40 the second
        await step('construction 39', () => raiseTo(actor, Skill.CONSTRUCTION, 39));
        await step('construction 40', () => raiseTo(actor, Skill.CONSTRUCTION, 40));
        await step('quest complete', () => {
            actor.setQuestProgress('rs:cooks_assistant', 1);
            actor.setQuestProgress('rs:cooks_assistant', 'complete');
        });
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['attack 2', 29],
        ['attack 5', 30],
        ['strength 2', 65],
        ['magic 3', 52],
        ['magic 4', 51],
        ['agility 2', 28],
        ['construction 39', 31],
        ['construction 40', 32],
    ])('plays one jingle on %s: %i', (step, id) => {
        expect(heard[step]).toEqual([id]);
    });

    it('plays one of the quest-complete jingles as a quest completes', () => {
        expect(heard['quest complete']).toHaveLength(1);
        expect([152, 153, 154]).toContain(heard['quest complete'][0]);
    });
});

describe('the death jingle', () => {
    // The castle's east passage, as the combat scene's death
    const START = { x: 3232, y: 3218 };
    const SCORPION_TILE = { x: 3229, y: 3218 };
    let scene: Scene;
    let time: Lockstep;
    let sent: number[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 22 });
        scene.placePlayer({ at: START, skills: { hitpoints: 1 } });
        await scene.spawnNpc('rs:scorpion', SCORPION_TILE);
        ({ time } = await scene.begin());
        sent = recordJingles(scene.world.findPlayer(scene.username)!);
        await time.until({ observation: 'self.animation', where: { id: 836 }, maxTicks: 60 });
        await time.advance(8);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('plays death2 as the player dies', () => {
        expect(sent).toEqual([90]);
    });
});

/**
 * The client's side, on a client that reports its music (RUNEJS_MUSIC_CLIENT_DIR, as the music scene): the level-up
 * jingle plays over Lumbridge's song, and the song comes back when the jingle is over.
 */
const musicClient = process.env.RUNEJS_MUSIC_CLIENT_DIR;
describeNeeding('RUNEJS_MUSIC_CLIENT_DIR')('a level-up jingle in the client', () => {
    const HARMONY = 76;
    const ADVANCE_ATTACK = 29;
    let clientDir: string | undefined;
    let recordingDir: string;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let before: ClientMusic;
    let during: ClientMusic;
    let after: ClientMusic;

    beforeAll(async () => {
        clientDir = process.env.RUNEJS_CLIENT_DIR;
        process.env.RUNEJS_CLIENT_DIR = musicClient;
        // A headless client starts its music player only to record what it plays
        recordingDir = mkdtempSync(join(tmpdir(), 'runejs-jingle-'));
        scene = await Scene.create({ seed: 23, musicRecording: join(recordingDir, 'level-up.wav') });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(5);
        before = await player.music();

        raiseTo(scene.world.findPlayer(scene.username)!, Skill.ATTACK, 2);
        await time.advance(3);
        during = await player.music();
        // The jingle is a few seconds; the client goes back to the song by itself when it ends
        for (let tick = 0; tick < 40; tick++) {
            await time.advance(1);
            after = await player.music();
            if (after.jingle === -1) {
                break;
            }
        }
        await time.advance(3);
        after = await player.music();
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
        process.env.RUNEJS_CLIENT_DIR = clientDir;
        rmSync(recordingDir, { recursive: true, force: true });
    });

    it("plays Lumbridge's song before", () => {
        expect(before.song).toBe(HARMONY);
        expect(before.jingle).toBe(-1);
    });

    it('plays the jingle over it, keeping the song to come back to', () => {
        expect(during.jingle).toBe(ADVANCE_ATTACK);
        expect(during.loaded).toMatchObject({ archive: 11, group: ADVANCE_ATTACK });
        expect(during.song).toBe(HARMONY);
    });

    it('plays the song again when the jingle is over', () => {
        expect(after.jingle).toBe(-1);
        expect(after.loaded).toMatchObject({ archive: 6, group: HARMONY });
        expect(after.playing).toBe(true);
    });
});
