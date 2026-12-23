import { takeBrokenText } from './broken-text';

/** Every scene test fails if the server sent a client "undefined" or its like in a text, in the test or in getting ready for it. */
afterEach(() => {
    const broken = takeBrokenText();
    if (broken.length) {
        throw new Error(`The client was sent text with a hole in it:\n${broken.map(line => `  ${line}`).join('\n')}`);
    }
});
