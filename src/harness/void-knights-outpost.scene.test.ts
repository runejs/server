import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/** The Void Knights' ship from Port Sarim to their outpost and back, over the gangplanks at both ends, and what a Void Knight says there. */
describe("the Void Knights' Outpost", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => `${self().position.x},${self().position.y},${self().position.level}`;
    const goTo = async (x: number, y: number) => {
        self().teleport(new Position(x, y));
        await time.advance(3);
    };
    const talkTo = async (key: string, choices: string[]): Promise<string> => {
        const npc = scene.world.npcList.find(each => each?.key === key)!;
        await goTo(npc.position.x, npc.position.y);
        await player.click(`npc:${npc.worldIndex}`, 'Talk-to');
        return talkThrough(player, time, choices);
    };
    /** Over the gangplank of that id, by the name the client has for it. */
    const cross = async (id: number) => {
        const { objects } = await player.look();
        const plank = objects.find(({ ref }) => ref.startsWith(`object:${id}@`));
        if (!plank) {
            throw new Error(`No gangplank ${id} in sight; in sight: ${objects.map(({ ref }) => ref).join(' ')}`);
        }
        await player.click(plank.ref, 'Cross');
        await time.advance(5);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 105 });
        scene.placePlayer({ at: { x: 3041, y: 3203 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is sailed to with the Squire of Port Sarim', async () => {
        const said = await talkTo('rs:squire:3801', ['Where does this ship go?', "I'd like to go to your outpost."]);
        expect(said).toContain("It's a small island just off Karamja.");
        expect(said).toContain('The ship arrives at the Void Knight outpost.');
        expect(at()).toBe('2662,2676,1');
    });

    it('is walked onto, and the ship back on board, over its gangplank', async () => {
        await cross(14307);
        expect(at()).toBe('2659,2676,0');
        await cross(14306);
        expect(at()).toBe('2662,2676,1');
    });

    it('is the home of the Void Knights', async () => {
        const said = await talkTo('rs:void_knight:3787', ['What is this place?', 'What invaders?', 'How can I help?']);
        expect(said).toContain('From here we send launches out to the nearby islands to beat back the invaders.');
        expect(said).toContain("If you go and wait in the lander there that'd really help.");
    });

    it('is left for Port Sarim', async () => {
        const said = await talkTo('rs:squire:3800', ["I'd like to go back to Port Sarim please."]);
        expect(said).toContain('The ship arrives at Port Sarim.');
        expect(at()).toBe('3041,3199,1');
        await cross(14305);
        expect(at()).toBe('3041,3202,0');
        await cross(14304);
        expect(at()).toBe('3041,3199,1');
    });
});
