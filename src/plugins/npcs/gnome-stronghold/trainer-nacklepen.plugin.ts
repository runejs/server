import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Trainer Nacklepen, who readies the gnomes' tortoises for war, since 24 Apr 2006. The words are the OSRS wiki's
 * Transcript:Trainer Nacklepen (rev 15096140). Bringing him dinner is the Gnome Restaurant's.
 *
 * UNVERIFIED (MT-20): no source gives the faces here, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;

const ANSWERS: Record<string, DialogueTree> = {
    'So what are you training these tortoises to do?': [
        trainer => [
            face,
            `Tortoises are naturally pacifistic animals that eat nothing but cabbages. I am required to beat those peaceful tendencies out of the softies and turn them into hardened battle-trained killers.`,
        ],
        trainer => [face, `Firstly I acclimatise them to excessive aural stimulation and simple physical confrontation.`],
        player => [face, `You shout at them and beat them with sticks?`],
        trainer => [face, `Of course. Then I re-educate them to become comfortable with riders and military combat situations.`],
        player => [face, `You sit on their backs and prod them with sharp pointy things.`],
        trainer => [face, `If you like.`],
        player => [face, `Doesn't seem very fair on the tortoises.`],
        trainer => [face, `This is War! Fairness is a luxury of the weak.`],
        player => [face, `Hmmm, profound but disturbing.`],
    ],
    'Why tortoises?': [
        player => [face, `So why tortoises?`],
        trainer => [
            face,
            `Isn't it obvious? Surely even to your untrained eye that giant tortoises are the perfect mobile armoured field unit?`,
        ],
        trainer => [
            face,
            `They are sturdy animals, and well protected by their shell. They can even swim! All we need to do is put a bit of fire in their bellies.`,
        ],
        player => [face, `I suppose so....`],
    ],
    'Where did these tortoises come from?': [
        player => [face, `Where do these tortoises come from?`],
        trainer => [
            face,
            `We breed them. The originals were found by gnome explorers back in King Healthorg the Great's rule. On their discovery King Healthorg authorised a small party to go there and transport a breeding pair back here. He`,
        ],
        trainer => [face, `kept one for himself to ride into battle.`],
        trainer => [face, `Trouble is they take a lot of skill and time to breed, so we're only just getting them battle ready.`],
    ],
};

const INTRODUCTION: DialogueTree = [
    player => [face, `Who are you then?`],
    trainer => [face, `Hurumph.`],
    trainer => [face, `Nacklepen, tortoise trainer extraordinaire.`],
    player => [face, `What's extraordinary about you?`],
    trainer => [face, `Do you know any other tortoise trainers?`],
    player => [face, `Well, no.`],
    trainer => [face, `Well there you go then.`],
];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'trainer' }];
    let said = INTRODUCTION;
    let asked: string | null = null;
    for (;;) {
        // Each answer is followed by the other questions, and, but for the first time, by a way out
        const questions = Object.keys(ANSWERS).filter(question => question !== asked);
        const wayOut = asked ? [`I've heard enough.`, [execute(() => (asked = null))]] : [];
        const talked = await dialogue(participants, [
            ...said,
            options => [...questions.flatMap(question => [question, [execute(() => (asked = question))]]), ...wayOut],
        ]);
        if (!talked || !asked) {
            return;
        }
        said = ANSWERS[asked];
    }
};

export default {
    pluginId: 'rs:trainer_nacklepen',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:trainer_nacklepen',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
