import type { Fletchable } from '@plugins/skills/fletching/fletching-types';
import { gameId } from '@engine/config/item-keys';

export const knifeId: number = gameId('rs:knife');

export const fletchables: Map<string, Map<string, Fletchable>> = new Map<string, Map<string, Fletchable>>([
    [
        'bow(u)',
        new Map<string, Fletchable>([
            [
                'wood short',
                {
                    level: 1,
                    experience: 5,
                    item: { itemId: gameId('rs:shortbow_u'), amount: 1 },
                    ingredient: [{ itemId: gameId('rs:logs'), amount: 1 }],
                },
            ],
            [
                'wood long',
                {
                    level: 10,
                    experience: 10,
                    item: { itemId: gameId('rs:longbow_u'), amount: 1 },
                    ingredient: [{ itemId: gameId('rs:logs'), amount: 1 }],
                },
            ],
            [
                'oak short',
                {
                    level: 20,
                    experience: 16.5,
                    item: { itemId: gameId('rs:oak_shortbow_u'), amount: 1 },
                    ingredient: [{ itemId: gameId('rs:logs'), amount: 1 }],
                },
            ],
            [
                'oak long',
                {
                    level: 25,
                    experience: 25,
                    item: { itemId: gameId('rs:oak_longbow_u'), amount: 1 },
                    ingredient: [{ itemId: gameId('rs:logs'), amount: 1 }],
                },
            ],
            [
                'comp ogre',
                {
                    level: 30,
                    experience: 45,
                    item: { itemId: gameId('rs:unstrung_comp_bow'), amount: 1 },
                    ingredient: [{ itemId: gameId('rs:logs'), amount: 1 }],
                },
            ],
            [
                'willow short',
                {
                    level: 35,
                    experience: 33.3,
                    item: { itemId: gameId('rs:willow_shortbow_u'), amount: 1 },
                    ingredient: [{ itemId: gameId('rs:logs'), amount: 1 }],
                },
            ],
            [
                'willow long',
                {
                    level: 40,
                    experience: 41.5,
                    item: { itemId: gameId('rs:willow_longbow_u'), amount: 1 },
                    ingredient: [{ itemId: gameId('rs:logs'), amount: 1 }],
                },
            ],
            [
                'maple short',
                {
                    level: 50,
                    experience: 50,
                    item: { itemId: gameId('rs:maple_shortbow_u'), amount: 1 },
                    ingredient: [{ itemId: gameId('rs:logs'), amount: 1 }],
                },
            ],
            [
                'maple long',
                {
                    level: 55,
                    experience: 58.3,
                    item: { itemId: gameId('rs:maple_longbow_u'), amount: 1 },
                    ingredient: [{ itemId: gameId('rs:logs'), amount: 1 }],
                },
            ],
            [
                'yew short',
                {
                    level: 65,
                    experience: 67.5,
                    item: { itemId: gameId('rs:yew_shortbow_u'), amount: 1 },
                    ingredient: [{ itemId: gameId('rs:logs'), amount: 1 }],
                },
            ],
            [
                'yew long',
                {
                    level: 70,
                    experience: 75,
                    item: { itemId: gameId('rs:yew_longbow_u'), amount: 1 },
                    ingredient: [{ itemId: gameId('rs:logs'), amount: 1 }],
                },
            ],
            [
                'magic short',
                {
                    level: 80,
                    experience: 83.3,
                    item: { itemId: gameId('rs:magic_shortbow_u'), amount: 1 },
                    ingredient: [{ itemId: gameId('rs:logs'), amount: 1 }],
                },
            ],
            [
                'magic long',
                {
                    level: 85,
                    experience: 91.5,
                    item: { itemId: gameId('rs:magic_longbow_u'), amount: 1 },
                    ingredient: [{ itemId: gameId('rs:logs'), amount: 1 }],
                },
            ],
        ]),
    ],
    [
        'bow',
        new Map<string, Fletchable>([
            [
                'wood short',
                {
                    level: 1,
                    experience: 5,
                    item: { itemId: gameId('rs:shortbow'), amount: 1 },
                    ingredient: [
                        { itemId: gameId('rs:shortbow_u'), amount: 1 },
                        { itemId: gameId('rs:bow_string'), amount: 1 },
                    ],
                },
            ],
            [
                'wood long',
                {
                    level: 10,
                    experience: 10,
                    item: { itemId: gameId('rs:longbow'), amount: 1 },
                    ingredient: [
                        { itemId: gameId('rs:longbow_u'), amount: 1 },
                        { itemId: gameId('rs:bow_string'), amount: 1 },
                    ],
                },
            ],
            [
                'oak short',
                {
                    level: 20,
                    experience: 16.5,
                    item: { itemId: gameId('rs:oak_shortbow_u'), amount: 1 },
                    ingredient: [
                        { itemId: gameId('rs:oak_shortbow_u'), amount: 1 },
                        { itemId: gameId('rs:bow_string'), amount: 1 },
                    ],
                },
            ],
            [
                'oak long',
                {
                    level: 25,
                    experience: 25,
                    item: { itemId: gameId('rs:oak_longbow'), amount: 1 },
                    ingredient: [
                        { itemId: gameId('rs:oak_longbow_u'), amount: 1 },
                        { itemId: gameId('rs:bow_string'), amount: 1 },
                    ],
                },
            ],
            [
                'comp ogre',
                {
                    level: 30,
                    experience: 45,
                    item: { itemId: gameId('rs:comp_ogre_bow'), amount: 1 },
                    ingredient: [
                        { itemId: gameId('rs:unstrung_comp_bow'), amount: 1 },
                        { itemId: gameId('rs:bow_string'), amount: 1 },
                    ],
                },
            ],
            [
                'willow short',
                {
                    level: 35,
                    experience: 33.3,
                    item: { itemId: gameId('rs:willow_shortbow'), amount: 1 },
                    ingredient: [
                        { itemId: gameId('rs:willow_shortbow_u'), amount: 1 },
                        { itemId: gameId('rs:bow_string'), amount: 1 },
                    ],
                },
            ],
            [
                'willow long',
                {
                    level: 40,
                    experience: 41.5,
                    item: { itemId: gameId('rs:willow_longbow'), amount: 1 },
                    ingredient: [
                        { itemId: gameId('rs:willow_longbow_u'), amount: 1 },
                        { itemId: gameId('rs:bow_string'), amount: 1 },
                    ],
                },
            ],
            [
                'maple short',
                {
                    level: 50,
                    experience: 50,
                    item: { itemId: gameId('rs:maple_shortbow'), amount: 1 },
                    ingredient: [
                        { itemId: gameId('rs:maple_shortbow_u'), amount: 1 },
                        { itemId: gameId('rs:bow_string'), amount: 1 },
                    ],
                },
            ],
            [
                'maple long',
                {
                    level: 55,
                    experience: 58.3,
                    item: { itemId: gameId('rs:maple_longbow'), amount: 1 },
                    ingredient: [
                        { itemId: gameId('rs:maple_longbow_u'), amount: 1 },
                        { itemId: gameId('rs:bow_string'), amount: 1 },
                    ],
                },
            ],
            [
                'yew short',
                {
                    level: 65,
                    experience: 67.5,
                    item: { itemId: gameId('rs:yew_shortbow'), amount: 1 },
                    ingredient: [
                        { itemId: gameId('rs:yew_shortbow_u'), amount: 1 },
                        { itemId: gameId('rs:bow_string'), amount: 1 },
                    ],
                },
            ],
            [
                'yew long',
                {
                    level: 70,
                    experience: 75,
                    item: { itemId: gameId('rs:yew_longbow'), amount: 1 },
                    ingredient: [
                        { itemId: gameId('rs:yew_longbow_u'), amount: 1 },
                        { itemId: gameId('rs:bow_string'), amount: 1 },
                    ],
                },
            ],
            [
                'magic short',
                {
                    level: 80,
                    experience: 83.3,
                    item: { itemId: gameId('rs:magic_shortbow'), amount: 1 },
                    ingredient: [
                        { itemId: gameId('rs:magic_shortbow_u'), amount: 1 },
                        { itemId: gameId('rs:bow_string'), amount: 1 },
                    ],
                },
            ],
            [
                'magic long',
                {
                    level: 85,
                    experience: 91.5,
                    item: { itemId: gameId('rs:magic_longbow'), amount: 1 },
                    ingredient: [
                        { itemId: gameId('rs:magic_longbow_u'), amount: 1 },
                        { itemId: gameId('rs:bow_string'), amount: 1 },
                    ],
                },
            ],
        ]),
    ],
]);
