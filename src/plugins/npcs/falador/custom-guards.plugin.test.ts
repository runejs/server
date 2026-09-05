import type { Npc } from '@engine/world/actor/npc';
import { createActorHarness } from '@engine/world/actor/utils/_testing';
import { type DialogueNpcTree, chat } from './custom-guards.plugin';

jest.mock('@engine/config/config-handler', () => ({ findNpc: () => ({ gameId: 3228 }) }));
jest.mock('@engine/util/rng', () => ({ random: () => 0.5, randomBetween: () => 10 }));

/**
 * A guard over a real NPC tick queue.
 */
const createGuard = () => {
    const actor = createActorHarness('npc');
    let exists = true;
    Object.defineProperty(actor.actor, 'exists', { get: () => exists });
    const npc = Object.assign(actor.actor, {
        say: jest.fn(),
        playAnimation: jest.fn(),
        stopAnimation: jest.fn(),
        face: jest.fn(),
        clearFaceActor: jest.fn(),
    }) as unknown as Npc;
    return { ...actor, npc, despawn: () => (exists = false) };
};

const TREE: DialogueNpcTree[] = [{ a: 'Hello.', a_anim: 855 }, { b: 'Hello yourself.' }, { a: 'Nice day.', b: 'Is it?' }];

describe('two guards chatting', () => {
    let a: ReturnType<typeof createGuard>;
    let b: ReturnType<typeof createGuard>;

    /**
     * The chat waits on the first guard's queue, so its ticks are what move it along.
     */
    const advance = (ticks: number) => a.advance(ticks);

    beforeEach(() => {
        a = createGuard();
        b = createGuard();
        chat(a.npc, b.npc, TREE);
    });

    it('face each other at once', () => {
        expect(a.npc.face).toHaveBeenCalledWith(b.npc);
        expect(b.npc.face).toHaveBeenCalledWith(a.npc);
    });

    it('say nothing for the first three ticks', async () => {
        await advance(2);

        expect(a.npc.say).not.toHaveBeenCalled();
    });

    it('open on the third tick, with the animation', async () => {
        await advance(3);

        expect(a.npc.say).toHaveBeenCalledWith('Hello.');
        expect(a.npc.playAnimation).toHaveBeenCalledWith(855);
        expect(b.npc.say).not.toHaveBeenCalled();
    });

    it('answer five ticks later', async () => {
        await advance(8);

        expect(b.npc.say).toHaveBeenCalledWith('Hello yourself.');
    });

    it('finish the tree and look away again', async () => {
        await advance(18);

        expect(a.npc.say).toHaveBeenCalledWith('Nice day.');
        expect(b.npc.say).toHaveBeenCalledWith('Is it?');
        expect(a.npc.clearFaceActor).toHaveBeenCalled();
        expect(b.npc.clearFaceActor).toHaveBeenCalled();
    });

    it('stop when the other guard is gone', async () => {
        await advance(3);
        b.despawn();
        await advance(10);

        expect(b.npc.say).not.toHaveBeenCalled();
        expect(a.npc.clearFaceActor).toHaveBeenCalled();
    });
});
