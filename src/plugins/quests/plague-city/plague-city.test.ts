import { PlayerQuest } from '@engine/config/quest-config';
import { cutsceneProblems } from '@engine/world/actor/player/cutscene/problems';
import type { Player } from '@engine/world/actor/player/player';
import { thePull } from './pull';
import { QUEST_ID, Stage, plagueCityVarps, seesPipeOpen } from './stages';

// The game names its sounds through the config the server loads at boot; here straight from Jagex's names for them
jest.mock('@engine/config/config-handler', () => {
    const { SoundNames } = jest.requireActual('@engine/config/sound-names');
    const names = SoundNames.load('data/config/registry/sound-names.json');
    return {
        ...jest.requireActual('@engine/config/config-handler'),
        soundId: (ref: string) => names.idOf(ref.replace(/^rs:sound\//, '')),
    };
});

const at = (progress: number | 'complete', metadata: Record<string, unknown> = {}) => {
    const quest = new PlayerQuest(QUEST_ID);
    Object.assign(quest, { progress, complete: progress === 'complete' });
    Object.assign(quest.metadata, metadata);
    const player = { quests: [quest], getQuest: () => quest, sendQuestVarps: () => undefined } as unknown as Player;
    const sent = () =>
        Object.fromEntries(plagueCityVarps(quest, player).map(each => ['varp' in each ? `varp ${each.varp}` : each.varbit, each.value]));
    return { player, sent };
};
/** Varp 667's bits, in Jagex's order: Edmond below, Elena at home, the hole, the grill tried, the pipe. */
const seen = (progress: number | 'complete', metadata = {}) => {
    const sent = at(progress, metadata).sent();
    return [1783, 1784, 1785, 1786, 1787].map(varbit => sent[varbit]);
};

describe('what a player sees changed by Plague City', () => {
    it.each([
        ['at first', 0, {}, [0, 0, 0, 0, 0]],
        ['with the soil soft', Stage.soilIsSoft, {}, [0, 0, 0, 0, 0]],
        ['dug through', Stage.dugThrough, {}, [1, 0, 1, 0, 0]],
        ['the grill tried', Stage.dugThrough, { triedGrill: true }, [1, 0, 1, 1, 0]],
        ['the rope tied', Stage.tiedRope, {}, [1, 0, 1, 0, 1]],
        ['the pipe open', Stage.openedPipe, {}, [1, 0, 1, 0, 2]],
        ['Elena free', Stage.freedElena, {}, [1, 1, 1, 0, 2]],
        ['done, and still below', 'complete', { edmondIsBelow: true }, [1, 1, 1, 0, 2]],
        ['done, and gone from there', 'complete', {}, [0, 1, 1, 0, 2]],
        ['the tunnel filled in', 'complete', { tunnelIsFilled: true }, [0, 1, 0, 0, 2]],
    ] as [string, number | 'complete', object, number[]][])('%s', (_, progress, metadata, bits) => {
        expect(seen(progress, metadata)).toEqual(bits);
    });

    it('the quest varp says whether the scroll has been read', () => {
        expect(at('complete').sent()['varp 165']).toBe(29);
        expect(at('complete', { readScroll: true }).sent()['varp 165']).toBe(30);
    });

    it('the pipe stands open to whoever is pulling, and to them only so long', () => {
        const { player, sent } = at(Stage.tiedRope);
        seesPipeOpen(player, true);
        expect(sent()[1787]).toBe(2);
        seesPipeOpen(player, false);
        expect(sent()[1787]).toBe(1);
    });
});

describe('the pull', () => {
    it('can be played', () => {
        expect(cutsceneProblems(thePull())).toEqual([]);
    });

    it('begins in every part of it in one tick, and nobody is changed before it is through', () => {
        const { steps } = thePull();
        const pulls = steps.filter(step => 'anim' in step || ('object' in step && 'animate' in step.object));
        expect(pulls).toHaveLength(5);
        expect(new Set(pulls.map(({ at }) => at)).size).toBe(1);
        const [{ at: begun }] = pulls;
        expect(steps.filter(({ at }) => at > begun && at < begun + 7)).toEqual([]);
    });
});
