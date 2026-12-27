import { IN_COMBAT_TICKS, combatStateOf } from '@plugins/combat/core/combat-state';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { talkInPlace } from './util/talk-in-place';
import { Walker } from './util/walker/walker';

/**
 * People of quests that are not built, outside the towns, spoken to where they stand by somebody who has begun none of them
 * (src/plugins/npcs/before-their-quests; the towns' are in before-their-quests.scene.test.ts).
 */
describe('people outside the towns whose quests are still to come', () => {
    const PLAY = 240_000;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let people: ReturnType<typeof talkInPlace>;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 158, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 2900, y: 3540 }, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        people = talkInPlace(scene, time, walker);
        await walker.step(2);
    }, PLAY);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['rs:archer:1073', `The archer won't talk whilst on duty.`],
        ['rs:archer:1074', `The archer won't talk whilst on duty.`],
        ['rs:koftik', `Koftik doesn't seem interested in talking.`],
        ['rs:gorad', 'Gorad is busy; try again later.'],
        ['rs:toban', 'He is busy at the moment.'],
    ])(
        '%s will not talk',
        async (key, line) => {
            expect(await people.refusal(key)).toEqual([line]);
        },
        PLAY,
    );

    it.each([
        ['rs:saba', 2, `Saba Why won't people leave me alone?!`],
        ['rs:archer:1075', 3, 'No problem!'],
        ['rs:caroline', 8, `Is there any chance you could visit the platform and find out what's going on?`],
        ['rs:dark_mage', 4, `There's nothing to see here, just despair and death.`],
        ['rs:captain_lawgof', 5, 'a chance to join this prestigious regiment. What do you say?'],
        ['rs:examiner', 6, 'to be able to dig safely and not damage the artefacts.'],
        ['rs:student', 5, 'Interesting....'],
        ['rs:student:616', 5, 'Interesting... Perhaps I should study it as well.'],
        ['rs:student:617', 3, 'Interesting... This exam seems to be a popular one!'],
        ['rs:burntmeat', 5, 'Nothing. I was just leaving.'],
        ['rs:aga', 2, `Errr... I've got to go.`],
        ['rs:arrg', 2, 'O-oh, he seems cheesed off...'],
        ['rs:ug', 1, `He doesn't look like he feels like talking.`],
        ['rs:foreman', 1, 'The foreman is too busy to talk.'],
        ['rs:claus_the_chef', 2, 'You would be AMAZED at how many meals this family gets through daily!'],
        ['rs:farmer_brumty', 3, 'Well, I hope things start to look up for you.'],
        ['rs:enclave_guard', 1, 'Enclave guard Stop bothering me, minion!'],
    ])(
        '%s has %d boxes to say',
        async (key, boxes, last) => {
            const said = await people.talk(key);
            expect(said).toHaveLength(boxes);
            expect(said.at(-1)).toContain(last);
        },
        PLAY,
    );

    const ENDS_WITH: [string, string[], string][] = [
        ['rs:denulth', ['What is this place?', 'Do you have any quests for me?'], 'Do you know of such a path?'],
        ['rs:denulth', [`You can't, thanks.`], `You can't, thanks.`],
        [
            'rs:eohric',
            ['What is this castle?', 'Where is the prince?', 'Do you have any quests for me?', `No, I'm just looking around.`],
            `No, I'm just looking around.`,
        ],
        ['rs:dunstan', ['Is it OK if I use your anvil?', 'Nothing, thanks.'], 'Nothing, thanks.'],
        ['rs:brother_kojo', ['How much reward are we talking?', 'Not now old monk.'], 'Come back and let me know if you change your mind.'],
        ['rs:lady_of_the_lake', ['Who are you?'], 'I am the Lady of the Lake.'],
        [
            'rs:archaeological_expert',
            [`Can you tell me anything about the digsite?`, `Can you tell me more about the tools an archaeologist uses?`],
            'Ahh, ok thanks.',
        ],
        ['rs:archaeological_expert', ['I have something I need checking out.'], `Okay, give it to me and I'll have a look for you.`],
        [
            'rs:al_shabim',
            ['Who are you?', 'What is this place?', 'What is there to do around here?'],
            'to stop thieves from raiding our most precious prize.',
        ],
        [
            'rs:rantz',
            [`What's a 'chompy'?`, `What are 'stabbers'?`, `How do I make the 'stabbers'?`, `Er, make you're own 'stabbers'!`],
            'I pretend you chompy and practice on you!',
        ],
        ['rs:city_guard', ['I seek passage into the skavid caves.'], 'Now how long I wonder, will this riddle take?'],
    ];
    it.each(ENDS_WITH)(
        '%s, asked %j',
        async (key, choices, last) => {
            expect((await people.talk(key, choices)).at(-1)).toContain(last);
        },
        PLAY,
    );

    it(
        'has a worker of the shipyard say one thing or another',
        async () => {
            const first = await people.talk('rs:shipyard_worker');
            expect(first[0]).toContain('Hello.');
            const heard = new Set([first.join()]);
            for (let n = 0; n < 6; n++) {
                heard.add((await people.talk('rs:shipyard_worker')).join());
            }
            expect(heard.size).toBeGreaterThan(1);
        },
        PLAY,
    );

    it.each([
        ['rs:city_guard', ['I am an ogre killer come to destroy you!']],
        ['rs:khazard_warlord', []],
    ] as [string, string[]][])(
        '%s goes for whoever dares him',
        async (key, choices) => {
            const { me } = walker;
            // Out of the towns one fights one at a time: whoever else would go for the player there has them first
            await people.goTo(key);
            const one = scene.world.npcList.find(npc => npc?.exists && npc.key === key)!;
            scene.world.npcList
                .filter(
                    npc => npc?.exists && npc !== one && Math.hypot(npc.position.x - me.position.x, npc.position.y - me.position.y) < 30,
                )
                .forEach(npc => npc!.despawn());
            await walker.step(IN_COMBAT_TICKS + 2);
            await people.talk(key, choices);
            expect(scene.world.npcList.some(npc => npc?.key === key && combatStateOf(npc).target === me)).toBe(true);
        },
        PLAY,
    );
});
