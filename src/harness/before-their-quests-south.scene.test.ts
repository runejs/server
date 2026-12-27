import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { talkInPlace } from './util/talk-in-place';
import { Walker } from './util/walker/walker';

/**
 * The desert's towns, Port Phasmatys, and people here and there, spoken to where they stand by somebody who has begun none of their quests
 * (src/plugins/npcs/before-their-quests), with Pollnivneach's two who sell.
 */
describe('people of the desert, Phasmatys and elsewhere whose quests are still to come', () => {
    const PLAY = 240_000;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let people: ReturnType<typeof talkInPlace>;

    const held = (key: string): number => walker.me.inventory.amount(gameId(key));
    const holdOnly = (coins: number, berries = 0): void => {
        walker.me.inventory.clear();
        if (coins) {
            walker.me.giveItem({ itemId: gameId('rs:coins'), amount: coins });
        }
        for (let n = 0; n < berries; n++) {
            walker.me.giveItem(gameId('rs:redberries'));
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 162, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3355, y: 2970 }, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        people = talkInPlace(scene, time, walker);
        await walker.step(2);
    }, PLAY);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['rs:ali_the_hag', 10, `Sorry! I won't let it happen again.`],
        ['rs:ali_the_snake_charmer', 2, `doesn't seem to notice you.`],
        ['rs:cowardly_bandit', 4, 'Come back if you have some business to discuss with us.'],
        ['rs:drunken_ali', 1, 'so that he may wet his throat and talk to you.'],
        ['rs:bandit:1926', 1, 'You are not welcome here.'],
        ['rs:sphinx', 2, 'The two of us have much to discuss.'],
        ['rs:habibah', 6, `He's in the big house on the east side of the town square.`],
        ['rs:zahra', 5, `He's in the big house on the east side of the town square.`],
        ['rs:old_crone', 2, `I'm over 100 years old, you know.`],
        ['rs:robin', 9, 'No.'],
        ['rs:sir_tiffy_cashien', 5, 'Erm... goodbye.'],
        ['rs:fairy_chef', 1, `I've got a cake in the oven.`],
        ['rs:co_ordinator', 2, 'I need to'],
        ['rs:bernald', 3, `otherwise I could lose all this year's crops.`],
        ['rs:jorral', 10, 'But there must be something.'],
        ['rs:daero', 1, 'Daero seems like he is enjoying himself too much to talk.'],
        ['rs:meskhenet', 6, `He's in the big house on the east side of the town square.`],
        ['rs:aristarchus', 2, 'Okay then.'],
        ['rs:archaeologist', 2, 'He seems to be lost in his own thoughts...'],
        ['rs:cyreg_paddlehorn', 1, 'due to the high ghast activity in Mort Myre.'],
        ['rs:bill_teach', 9, 'would ye like te be a pirate?'],
        ['rs:pirate_pete', 4, 'the kind of monsters I have problems with.'],
        ['rs:cow:3309', 2, 'The cow is studiously ignoring you.'],
        ['rs:henryeta_carnillean', 3, `I just don't feel safe here anymore!`],
        ['rs:the_face', 2, `She looks through you as if you don't exist.`],
        ['rs:grimesquit', 6, 'Em... Ahemm.. Excuse me?'],
        ['rs:phingspet', 6, 'Em... Ahemm.. Excuse me?'],
        ['rs:hooknosed_jack', 3, `I don't want to talk to you.`],
        ['rs:pox', 2, 'Miaooow!'],
        ['rs:jimmy_dazzler', 6, `wouldn't do that already.`],
        ['rs:guard_captain', 4, `coz thish face ain't lishtnin'!`],
        ['rs:hammerspike_stoutbeard', 1, `I don't see nobody else here!`],
        ['rs:devin_mendelberg', 9, `I'll bear it in mind.`],
        ['rs:grug', 1, `me's don't feel legsies anymore!`],
        ['rs:pilg', 1, 'had a dead dead dog dinner.'],
        ['rs:irwin_feaselbaum', 12, `he's off again 'raising the dead'.`],
    ] as [string, number, string][])(
        '%s has %d boxes to say',
        async (key, boxes, last) => {
            const said = await people.talk(key);
            expect(said).toHaveLength(boxes);
            expect(said.at(-1)).toContain(last);
        },
        PLAY,
    );

    it.each([
        ['rs:ali_the_operator', ['Tell me about yourself.', 'No thanks.'], 'No thanks.'],
        [
            'rs:street_urchin',
            [
                'The Menaphites',
                'Yes tell me about...',
                'The bandits',
                'Yes tell me about...',
                'The Mayor',
                'Yes tell me about...',
                'The town',
                'No thanks.',
            ],
            'I will do thanks.',
        ],
        ['rs:shiratti_the_custodian', ['What is this building?'], 'I might just call her Elidinis for short.'],
        ['rs:dwarf_gang_member', ['Who are you?', `What're you doing here?`, 'Who do you work for?', 'Ok, thanks.'], 'Okay, thanks.'],
        [
            'rs:phantuwti_fanstuwi_farsight',
            ['Hello, what is this place?', 'What do you do here?', 'Do you have any quests?', 'Ok, thanks.'],
            'Ok, thanks.',
        ],
        ['rs:sheep:3310', ['No thanks.'], 'You humans have absolutely no understanding of art!'],
        ['rs:nardah_banker', ['What is this place?', 'And what do you do?'], 'Leave your valuables with us if you want to keep them safe.'],
        ['rs:uglug_nar', [`Hey, what's going on here?`], `see what's what!`],
        [
            'rs:zavistic_rarve',
            [
                `What is there to do in the Wizards' Guild?`,
                `What are the requirements to get in the Wizards' Guild?`,
                'What do you do in the Guild?',
                'Ok, thanks.',
            ],
            'Ok, thanks.',
        ],
        ['rs:miss_schism', ['Who are you?', 'Ok, tell me about the news.'], '...'],
        ['rs:miss_schism', [`I'm not talking to you, you horrible woman.`], 'Oooh.'],
    ] as [string, string[], string][])(
        '%s, asked %j',
        async (key, choices, last) => {
            expect((await people.talk(key, choices)).at(-1)).toContain(last);
        },
        PLAY,
    );

    it.each([
        ['rs:ghost_innkeeper', ['Can I buy a beer?'], 'We of this village do not have much of a thirst these days.'],
        ['rs:ghost_sailor', [], 'Aye, matey.'],
        ['rs:ghost_captain:1705', [], 'this ship is going nowhere.'],
        ['rs:ghost_banker', ['What is this place?', 'And what do you do?'], 'if you want to keep them safe.'],
        ['rs:gravingas', [], 'so apathetic to politics.'],
    ] as [string, string[], string][])(
        '%s wails, and is understood with a ghostspeak amulet on',
        async (key, choices, last) => {
            const { equipment } = walker.me;
            equipment.set(equipmentIndex('neck'), null);
            expect((await people.talk(key)).at(-1)).toContain('You cannot understand the ghost.');
            equipment.set(equipmentIndex('neck'), { itemId: gameId('rs:ghostspeak_amulet'), amount: 1 });
            expect((await people.talk(key, choices)).at(-1)).toContain(last);
            equipment.set(equipmentIndex('neck'), null);
        },
        PLAY,
    );

    it(
        'the kebab seller sells both his kebabs, and gives his sauce',
        async () => {
            holdOnly(10);
            await people.talk('rs:ali_the_kebab_seller', [
                'I want a standard kebab, please.',
                'Yes, actually.',
                'Could I have an extra-hot kebab please?',
                'Yes, actually.',
                'Would you sell me that bottle of special kebab sauce?',
                `No thanks, I'm good.`,
            ]);
            expect([held('rs:kebab'), held('rs:super_kebab'), held('rs:red_hot_sauce'), held('rs:coins')]).toEqual([1, 1, 1, 2]);

            const said = await people.talk('rs:ali_the_kebab_seller', ['I want a standard kebab, please.', `No thanks, I'm good.`]);
            expect(said.join('\n')).toContain('I seem to be short on coins. Sorry.');
            expect([held('rs:kebab'), held('rs:coins')]).toEqual([1, 2]);
        },
        PLAY,
    );

    it(
        'the dyer makes a dye of what she is brought, and none for less',
        async () => {
            const RED = [
                'Could you make some dye for me please?',
                'What do you need to make red dye?',
                'Okay, make me some red dye please.',
            ];
            holdOnly(25, 2);
            expect((await people.talk('rs:ali_the_dyer', RED)).at(-1)).toContain(`You don't have enough berries to make the red dye.`);
            holdOnly(24, 3);
            expect((await people.talk('rs:ali_the_dyer', RED)).at(-1)).toContain(`You don't have enough coins to pay for the dye.`);
            holdOnly(25, 3);
            expect((await people.talk('rs:ali_the_dyer', RED)).at(-1)).toContain('eventually finding a red bottle');
            expect([held('rs:red_dye'), held('rs:redberries'), held('rs:coins')]).toEqual([1, 0, 0]);
        },
        PLAY,
    );
});
