import { combatStateOf } from '@plugins/combat/core/combat-state';
import { QUEST_ID as JUNGLE_POTION } from '@plugins/quests/jungle-potion/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { talkInPlace } from './util/talk-in-place';
import { Walker } from './util/walker/walker';

/**
 * The rest of the people of quests that are not built, who have words in Lost City 377 (src/plugins/npcs/before-their-quests): the Sinclair Mansion's, the
 * Observatory's, the captain by the desert's mine, Radimus Erkle and Mosol Rei. Each spoken to where they stand, by somebody who has begun none of them.
 */
describe('the rest of the people whose quests are still to come', () => {
    const PLAY = 240_000;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let people: ReturnType<typeof talkInPlace>;
    const fighting = (keys: string[]) =>
        scene.world.npcList.filter(npc => npc?.exists && keys.includes(npc.key) && combatStateOf(npc).target === walker.me);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 812, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 2741, y: 3570 }, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        people = talkInPlace(scene, time, walker);
        await walker.step(2);
    }, PLAY);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['rs:bob', 'He is ignoring you.'],
        ['rs:david', 'He is ignoring you.'],
        ['rs:frank', 'He is ignoring you.'],
        ['rs:anna', 'She is ignoring you.'],
        ['rs:carol', 'She is ignoring you.'],
        ['rs:elizabeth', 'She is ignoring you.'],
        ['rs:mary', 'She is ignoring you.'],
    ])(
        '%s will not talk',
        async (key, line) => {
            expect(await people.refusal(key)).toEqual([line]);
        },
        PLAY,
    );

    it.each([
        ['rs:guard:812', 3, 'Guard If you can help us we will be very grateful.'],
        ['rs:gossip', 1, 'Not surprising all things considered.'],
        ['rs:hobbes', 1, 'Hobbes This is private property! Please leave!'],
        ['rs:louisa', 1, `Louisa I'm far too upset to talk to random people right now.`],
        ['rs:donovan_the_family_handyman', 1, 'I have no interest in talking to gawkers.'],
        ['rs:pierre', 1, 'Pierre The guards told me not to talk to anyone.'],
        ['rs:stanford', 1, 'Stanford Have you no shame? We are all grieving at the moment.'],
        ['rs:observatory_professor:490', 2, 'Come to the reception if you can.'],
        ['rs:spirit_of_scorpius', 2, 'How dare you disturb me!'],
        ['rs:mercenary_captain', 1, `Move along now... we've had enough of your sort!`],
        ['rs:mosol_rei', 1, 'Go and talk to Trufitus at Tai Bwo Wannai, I believe he needs some help.'],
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
        ['rs:observatory_professor', ['I am lost!!!'], 'The professor carries on with his studies.'],
        ['rs:observatory_professor', [`I'd like to have a look through that telescope.`], 'you would be willing to help?'],
        ['rs:observatory_professor', [`What's the ladder over there for?`], 'that leads from here to the observatory.'],
        ['rs:observatory_professor', ['It is of no concern of yours...'], `there's no need to be insulting!`],
        ['rs:observatory_assistant', ['Yes, what do you two do here?'], 'before the telescope was damaged by those monsters outside...'],
        ['rs:observatory_assistant', ['No, just looking around thanks.'], 'The assistant continues with his work.'],
        ['rs:observatory_assistant', ['Can I have a look through that telescope?'], `Just talk to the professor. He'll fill you in.`],
        ['rs:radimus_erkle', ['Who are you?', `Yes actually, what's involved?`], 'Are you interested in this quest?'],
        ['rs:radimus_erkle', ['Maybe some other time.'], 'As you wish...'],
    ];
    it.each(ENDS_WITH)(
        '%s, asked %j',
        async (key, choices, last) => {
            expect((await people.talk(key, choices)).at(-1)).toContain(last);
        },
        PLAY,
    );

    it(
        'has a ghost by the grave of Scorpius go for whoever speaks to it',
        async () => {
            const said = await people.talk('rs:ghost:491');
            expect(said).toEqual(['Ghost We are waiting for you to join us.']);
            expect(fighting(['rs:ghost:491'])).toHaveLength(1);
        },
        PLAY,
    );

    describe('Mosol Rei, to somebody who has brewed the Jungle Potion', () => {
        const UNDEAD = ['rs:undead_one', 'rs:undead_one:503', 'rs:undead_one:504', 'rs:undead_one:505'];

        beforeAll(() => {
            walker.me.setQuestProgress(JUNGLE_POTION, 'complete');
            // Those who are about him anyway would strike the player, and a blow ends a talk
            scene.world.npcList.filter(npc => npc?.exists && UNDEAD.includes(npc.key)).forEach(npc => npc!.despawn());
        });

        it.each([
            [
                [
                    'Why do I need to run?',
                    'Rashiliyia? Who is she?',
                    'What can we do?',
                    'Can I help in any way?',
                    `I'll go to see the Shaman.`,
                ],
                `Errr, I'm having second thoughts now.`,
                'Come back and see me if you change your mind.',
            ],
            [
                [
                    'Why do I need to run?',
                    'Rashiliyia? Who is she?',
                    'What can we do?',
                    'Why are the undead here?',
                    'Legend you say?',
                    'Oh come on, you must know something.',
                    'Maybe you know someone who does know something?',
                ],
                'Ok. Thanks for your help.',
                `You're welcome Bwana, good luck.`,
            ],
            [[], `Yeah... Ok, I'm running!`, 'God speed to you my friend.'],
            [['Who are you?'], `Mosol Rei, that's a nice name.`, 'Thanks, but you really should leave.'],
        ])(
            'asked %j and "%s"',
            async (choices, lastChoice, last) => {
                expect((await people.talk('rs:mosol_rei', [...choices, lastChoice])).at(-1)).toContain(last);
            },
            PLAY,
        );

        it(
            'is answered by the undead when asked of the danger, and they are gone after 199 ticks',
            async () => {
                const before = fighting(UNDEAD).length;
                await people.talk('rs:mosol_rei', ['Who are you?', 'What danger is there around here?']);
                expect(walker.chat).toContain('Mosol Rei: Arrggghhh, here are some now!');
                const come = fighting(UNDEAD);
                expect(come.length - before).toBeGreaterThanOrEqual(1);
                expect(come.length - before).toBeLessThanOrEqual(3);
                await walker.step(200);
                expect(come.filter(npc => npc!.exists)).toEqual([]);
            },
            PLAY,
        );
    });
});
