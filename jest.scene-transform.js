const { createHash } = require('crypto');
const { readFileSync } = require('fs');
const { join } = require('path');

/**
 * Compiles a scene run's TypeScript with ts-jest, each file by itself, as the build does; the types are `npm run typecheck`'s
 * to check. ts-jest, and TypeScript with it, is only loaded when a file has to be compiled: a scene run whose files are all in
 * jest's cache would otherwise spend seconds of its start on loading the compiler and reading every file's imports.
 */
const TSCONFIG = 'tsconfig.scene.json';
const made = [
    ...['tsconfig.json', TSCONFIG, 'jest.scene-transform.js'].map(name => readFileSync(join(__dirname, name), 'utf8')),
    ...['ts-jest', 'typescript'].map(name => require(`${name}/package.json`).version),
].join('\0');

let compiler;
const tsJest = () => (compiler ??= require('ts-jest').default.createTransformer({ tsconfig: join(__dirname, TSCONFIG) }));

module.exports = {
    process: (source, path, options) => tsJest().process(source, path, options),
    getCacheKey: (source, path, { configString, instrument }) =>
        createHash('sha1')
            .update([made, configString, String(instrument), path, source].join('\0'))
            .digest('hex'),
};
