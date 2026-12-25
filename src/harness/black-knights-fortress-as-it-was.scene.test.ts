import { gameId } from '@engine/config/item-keys';
import { Stage, setStage, stageOf } from '@plugins/quests/black-knights-fortress/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Hands, handsOf } from './util/hands';

/**
 * Black Knights' Fortress held to research/QUESTS-SHOULD-BE-SO.md, list 16, which was made without looking at our code: the rows that no other
 * scene shows, by their numbers there. 1, 6 to 8, 10, 12, 14 and 16 to 18 are in black-knights-fortress.scene.test.ts.
 */
describe("Black Knights' Fortress, as it was", () => {
    const BY_AMIK = { x: 2958, y: 3337, level: 2 };
    const OUTSIDE_THE_ENTRANCE = { x: 3016, y: 3511 };
    const ENTRANCE = { x: 3016, y: 3514 };
    const BY_THE_MEETING = { x: 3018, y: 3515 };
    const DOOR_TO_THE_MEETING = { x: 3020, y: 3515 };
    const LAUGHS = 'I laugh in the face of danger!';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let i: Hands;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1616, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: BY_AMIK,
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            settings: { autoRetaliateEnabled: false },
            // Twelve quest points, as he asks for
            quests: {
                'rs:vampire_slayer': 'complete',
                'rs:prince_ali_rescue': 'complete',
                'rs:ernest_the_chicken': 'complete',
                'rs:dorics_quest': 'complete',
                'rs:sheep_shearer': 'complete',
            },
            inventory: ['rs:bronze_med_helm', 'rs:iron_chainbody', 'rs:cabbage'].map(gameId),
        });
        ({ player, time } = await scene.begin());
        i = handsOf(scene, player, time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('2: Sir Amik is told that one is just looking around', async () => {
        const said = await i.talkTo('Sir Amik Varze', ["I don't, I'm just looking around."]);
        expect(said).toContain('I am the leader of the White Knights of Falador. Why do you seek my audience?');
        expect(said).toContain('I seek a quest!');
        expect(stageOf(i.self())).toBe(Stage.notStarted);
    }, 180_000);

    it('3, 4, 5: he has spy work for one who laughs at danger, and lets them think again', async () => {
        const said = await i.talkTo('Sir Amik Varze', ['I seek a quest!', LAUGHS, "No, I'm not ready to do that."]);
        for (const line of [
            "Well, I need some spy work doing but it's quite dangerous. It will involve going into the Black Knights' fortress.",
            'I go and cower in a corner at the first sign of danger!',
            "Well that's good. Don't get too overconfident though.",
            "You've come along at just the right time actually. All of my knights are already known to the Black Knights.",
            "Ok, I'll do my best.",
        ]) {
            expect(said).toContain(line);
        }
        expect(stageOf(i.self())).toBe(Stage.notStarted);
    }, 180_000);

    it('9: the helmet alone, and the chainbody alone, do not get one in; both do', async () => {
        setStage(i.self(), Stage.started);
        await i.put(OUTSIDE_THE_ENTRANCE);
        const inside = async (): Promise<boolean> => (await player.look(0)).self.position.y > ENTRANCE.y;
        const turnedAway = async (): Promise<void> => {
            await i.at('Sturdy door', ENTRANCE, 'Open');
            const said = await i.hearOut(['Yes, but I work here!', 'So what is this uniform?']);
            expect(said).toContain("It's an iron chainbody and a medium bronze helm.");
            expect(await inside()).toBe(false);
        };
        await i.item('rs:bronze_med_helm', 'Wear');
        await turnedAway();
        i.self().unequipItem('head');
        await i.item('rs:iron_chainbody', 'Wear');
        await turnedAway();
        await i.item('rs:bronze_med_helm', 'Wear');
        await i.at('Sturdy door', ENTRANCE, 'Open', 6);
        expect(await inside()).toBe(true);
    }, 240_000);

    it("11: one who won't go in is left outside the knights' meeting", async () => {
        await i.put(BY_THE_MEETING);
        await i.at('Door', DOOR_TO_THE_MEETING, 'Open');
        const said = await i.hearOut(["Ok, I won't."]);
        expect(said).toContain("I wouldn't go in there if I were you. Those Black Knights are in an important meeting;");
        expect(said).toContain("They said they'd kill anyone who went in there!");
        expect(said).toContain("I don't care. I'm going in anyway.");
        expect((await player.look(0)).self.position.x).toBeLessThan(DOOR_TO_THE_MEETING.x);
    }, 180_000);

    it('15: a left click on the cabbage eats it', async () => {
        await i.item('rs:cabbage');
        expect(await i.has('rs:cabbage')).toBe(0);
    }, 120_000);
});
