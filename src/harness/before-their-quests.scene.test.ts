import { findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { standBeside } from './util/stand-beside';
import { Walker } from './util/walker/walker';

/**
 * People of quests that are not built, spoken to where they stand by somebody who has begun none of them: the towns' (src/plugins/npcs/before-their-quests).
 * Each is clicked once for every way their talk can go, and what the client shows is read box by box.
 */
describe('people whose quests are still to come', () => {
    const PLAY = 240_000;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;

    const goTo = async (key: string) => {
        const npc = scene.world.npcList.find(each => each?.exists && each.key === key);
        if (!npc) {
            throw new Error(`Nobody has put ${key} in the world`);
        }
        await standBeside(scene, time, npc);
        walker.chat.splice(0);
        return findNpc(key).gameId;
    };
    const talk = async (key: string, choices: string[] = []) => walker.talk(await goTo(key), choices);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 215, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 2612, y: 3300 }, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        await walker.step(2);
    }, PLAY);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['rs:chancy', `Chancy doesn't feel like talking.`],
        ['rs:chancy:339', `Chancy doesn't feel like talking.`],
        ['rs:da_vinci', 'Da Vinci does not feel sufficiently moved to talk.'],
        ['rs:da_vinci:337', 'Da Vinci does not feel sufficiently moved to talk.'],
        ['rs:hops', `He isn't in a fit state to talk.`],
        ['rs:hops:341', `He isn't in a fit state to talk.`],
        ['rs:king_lathas', 'The king is too busy to talk.'],
        ['rs:billy_rehnison', `Billy isn't interested in talking.`],
        ['rs:og', `He's busy; try him another time.`],
        ['rs:grew', 'The ogre has nothing to say to you at the moment.'],
    ])(
        '%s will not talk',
        async (key, line) => {
            await walker.useNpc(await goTo(key), 'Talk-to');
            expect(walker.chat.splice(0)).toEqual([line]);
        },
        PLAY,
    );

    it.each([
        ['rs:guidor_s_wife', 1, `Guidor's wife Oh dear! Oh dear! I don't have time to chat!`],
        ['rs:jerico', 3, 'Just passing by.'],
        ['rs:kilron', 4, 'Kilron Busy.'],
        ['rs:omart', 4, 'Omart Fine thanks.'],
        ['rs:jethick', 1, `Jethick Hello, I don't recognise you. We don't get many newcomers around here.`],
        ['rs:alrena', 4, `Alrena Not too bad... I've just got some troubles on my mind...`],
        ['rs:butler_jones', 4, 'Butler Jones Fine and dandy.'],
        ['rs:guard:887', 6, `Guard Glad to hear it. Let's keep it that way, hmmm?`],
        ['rs:philipe_carnillean', 4, 'Philipe Carnillean TOYS! I WANT TOYS!'],
        ['rs:grubor', 2, `Grubor Hi. I'm a little busy right now.`],
        ['rs:glough', 7, `He doesn't seem very nice!`],
        ['rs:ogre_chieftain', 1, 'Ogre chieftain Grrr! Go away from me, vermin!'],
        ['rs:ogre_guard:861', 1, 'Ogre guard What do you want, small thing? Leave us alone!'],
    ])(
        '%s has %d boxes to say',
        async (key, boxes, last) => {
            const said = await talk(key);
            expect(said).toHaveLength(boxes);
            expect(said.at(-1)).toContain(last);
        },
        PLAY,
    );

    it.each([
        ['rs:irena', [`What's the matter?`], `Irena *Sob* And she's not...`],
        ['rs:irena', ['Cheer up, it might never happen.'], `Irena *Sob* And she's not...`],
        ['rs:councillor_halgrive', [`What's wrong?`], 'I am unable to find someone willing to undertake this mission for me.'],
        ['rs:councillor_halgrive', [`That's life for you.`], 'There might not be much life around here soon.'],
        ['rs:ceril_carnillean', [`What's wrong?`], 'For a modest cash reward of course!'],
        ['rs:ceril_carnillean', ['You probably deserve it.'], `I'm wasting my time talking to you.`],
        ['rs:ceril_carnillean', [`You seem uptight, I'll leave you alone.`], 'Yes, I doubt you could help anyway.'],
        ['rs:garv', ['Can I go in there?'], 'Garv No. In there is private.'],
        ['rs:garv', ['I want for nothing!'], `Garv You're one of a very lucky few then.`],
        [
            'rs:watchtower_wizard',
            [`What's the matter?`, `So how come the spell doesn't work?`, `I'm not sure I can help.`],
            'The safety of this whole area is in jeopardy!',
        ],
        [
            'rs:watchtower_wizard',
            [`What's the matter?`, `So how come the spell doesn't work?`, `I'm not interested.`],
            `It's left to us wizards to do all the work.`,
        ],
        ['rs:watchtower_wizard', [`What's the matter?`, `I'm not interested in your rantings.`], 'Hmph! Suit yourself.'],
        ['rs:watchtower_wizard', ['You wizards are always complaining.'], `And some you couldn't even conceive of!`],
        [
            'rs:jungle_forester',
            [
                'Who are you?',
                'What do you do here?',
                'How do I get into the Kharazi Jungle?',
                'So someone managed to get into the jungle?',
                'Ok thanks.',
            ],
            `You're welcome! See you around...`,
        ],
        ['rs:jungle_forester:402', ['What do you do here?', 'Ok thanks.'], `You're welcome! See you around...`],
        [
            'rs:austri',
            [
                'Do you have a brother?',
                'I was just stopping to say hello!',
                'I was wondering what was down those stairs?',
                `I didn't want to anyway.`,
                'I was wondering what was down those stairs?',
                `I'm bigger than you. Let me by.`,
                'I was wondering what was down those stairs?',
                'Why not?',
                `If you were my friend I wouldn't mind it.`,
                `Well, let's be friends!`,
                'And how am I meant to do that?',
            ],
            `Austri Unfortunately Dwarves don't make good fishermen.`,
        ],
        [
            'rs:vestri',
            ['I was wondering what was down those stairs?', 'Why not?', 'Ooh... is this a shortcut to somewhere?'],
            'than through those wolf filled passes.',
        ],
    ] as [string, string[], string][])(
        '%s, asked %j',
        async (key, choices, last) => {
            expect((await talk(key, choices)).at(-1)).toContain(last);
        },
        PLAY,
    );

    it.each(['Are you any relation to Sir Galahad?', 'Do you get lonely out here on your own?'])(
        'Galahad gives tea to whoever asks "%s"',
        async question => {
            walker.me.inventory.clear();
            const said = await talk('rs:galahad', [question]);
            expect(said.at(-1)).toContain('Sir Galahad gives you a cup of tea.');
            expect(walker.me.inventory.items.filter(Boolean)).toEqual([
                expect.objectContaining({ itemId: gameId('rs:cup_of_tea:1978'), amount: 1 }),
            ]);
        },
        PLAY,
    );
});
