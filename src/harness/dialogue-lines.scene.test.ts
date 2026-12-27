import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Where the game breaks what is said: lines read off a video of 9 April 2007 (Ln_NMq4eQss, research/TUTORIAL-2006.md),
 * each as the client drew it.
 */
const SPOKEN = [
    [
        'The start of quests are easy to find. Look out for the',
        'star icons on the minimap, just like the one you should',
        'see marking my house.',
    ],
    [
        'Hi there. You must be new around here. So what do I',
        "call you? 'Newcomer' seems so impersonal, and if we're",
        "going to be working together, I'd rather call you by",
        'name.',
    ],
    ['I saw, Lunajars4. You seem better at this than I', 'thought. Now that you have grasped basic swordplay,', "let's move on."],
    [
        'Your friends list shows the online status of your',
        'friends. Friends in red are offline, friends in green are',
        'online and on the same server and friends in yellow',
        'are online, but on a different server.',
    ],
    [
        'Well, there are three basic ways of making money here:',
        'combat, quests and trading. I will talk you through each',
        'of them very quickly.',
    ],
    ["Good day, newcomer. My name is Terrova. I'm here", "to tell you about Magic. Let's start by opening your", 'spell list.'],
];
const BOX = [
    'Welcome to Lumbridge! To get more help, simply click on the',
    'Lumbridge Guide or one of the Tutors - these can be found by',
    'looking for the question mark icon on your mini map. If you find',
    'you are lost at any time, look for a signpost or use the Lumbridge',
    'Home Port spell.',
];
const GUIDE = 'rs:hans';

describe('the lines of a dialogue', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    /** The lines the client draws, top to bottom, without the name and the prompt. */
    const drawn = async (tree: DialogueTree): Promise<string[]> => {
        const self = scene.world.findPlayer(scene.username)!;
        void dialogue([self, { npc: GUIDE, key: 'guide' }], tree);
        await time.advance(2);
        const { widgets } = await player.interfaces();
        const lines = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])]
            .filter(widget => widget.visible && widget.text && !['Hans', 'Click here to continue'].includes(widget.text))
            .sort((a, b) => a.y - b.y)
            .map(widget => widget.text!.trim());
        self.interfaceState.closeAllSlots();
        await time.advance(2);
        return lines;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 107 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(SPOKEN.map(lines => [lines[0], lines]))('breaks "%s..." as on film', async (_, lines) => {
        expect(await drawn([guide => [Mood.neutral, lines.join(' ')]])).toEqual(lines);
    });

    it('breaks a box without a face as on film', async () => {
        expect(await drawn([text => BOX.join(' ')])).toEqual(BOX);
    });

    it("shows no prompt in an item's box that goes by itself, and shows it again in the next", async () => {
        const self = scene.world.findPlayer(scene.username)!;
        const prompts = async (held: boolean): Promise<[box: boolean, prompt: boolean]> => {
            void dialogue([self], [item => ['rs:nettle_tea', 'Skippy drinks the tea.']], { held });
            await time.advance(2);
            const { widgets } = await player.interfaces();
            const shown = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])]
                .filter(({ visible }) => visible)
                .map(({ text }) => text);
            self.interfaceState.closeAllSlots();
            await time.advance(2);
            return [shown.includes('Skippy drinks the tea.'), shown.includes('Click here to continue')];
        };
        expect([await prompts(false), await prompts(true), await prompts(false)]).toEqual([
            [true, true],
            [true, false],
            [true, true],
        ]);
    });
});
