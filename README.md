# Selfie-aware

**Your photo is the neural network. Its colours are the weights, and it still looks like you.**

![Van Gogh's self-portrait recognises a drawing of a cat, then someone draws sunglasses on him and he calls it a sun](demo.gif)

Teach a photo to recognise doodles in about 18 seconds, in your browser. Then draw sunglasses on the face and watch it forget what a cat is.

**[Try it with your own photo](https://ayazai.github.io/selfie-aware/)**. The photo never leaves your browser. There is nothing to install and no API key.

## Things to try

- Draw a cat, fish, pizza, bicycle, house, sun, umbrella, eyeglasses, cactus or ice cream.
- Scribble on the face. You are drawing straight onto the weights.
- Press "Teach it again" afterwards. It learns around the damage. Van Gogh went from 80% to 65% with sunglasses on, and back up to 83% after a second lesson.
- Save the picture, send it to a friend and have them open it on the page. It already knows doodles, because the picture is the whole model.

## How it works

The picture is 1024×1024 pixels. Each 4×4 patch has an average red, green and blue. That makes 196,608 numbers from 0 to 255, and 196,236 of them are the weights of a small network:

```
14×14 doodle  →  948 hidden units (ReLU)  →  10 scores
```

A weight is `±(colour − 127.5) / 127.5`. Which patch feeds which connection, and whether bright means plus or minus, comes from a fixed shuffle in the code. It is the same for every picture and is never trained. This is not a file hidden in the spare bits of a photo: cover part of the picture and that part of the network is gone.

Your untouched photo is therefore already a network, just one that guesses at random. Teaching is ordinary gradient descent on the colours, with two rules that protect the photo:

- every patch is pulled back towards its original colour
- in one lesson, no patch average may move more than 12 levels out of 255 (rounding can add a fraction)

A large network can learn a lot from tiny changes spread over all of its weights, so that is enough. It looks like light film grain. "Show what changed" displays it ten times stronger.

The fine detail inside each patch is left alone, so the photo stays sharp.

## How good is it?

Scores are on 2,000 doodles it never saw. Guessing gets 10%.

| Picture | Before | After |
|---|---|---|
| Van Gogh, Self-Portrait with a Straw Hat | 11% | 80% |
| Vermeer, Study of a Young Woman (mostly black) | 6% | 76% |
| Same network on the Van Gogh, free to ruin the picture | 11% | 84% |
| Plain white square | 5% | 43% |

Many of the test doodles are hard for people too. Dark or blown-out photos learn less, because black can only get lighter and white can only get darker.

What happens to the taught Van Gogh when the file is changed:

| File | Score |
|---|---|
| PNG, as saved | 80% |
| JPEG, quality 85 | 74% |
| JPEG, quality 50 | 67% |
| Shrunk to 680 px and saved as JPEG | 50% |

So it survives some compression, but share the original PNG if you can. Cropping or rotating breaks it, because every weight has to stay in its place. I have not tested what each social network does to the file.

## Run it yourself

Download the folder and open `index.html`. To check the numbers, use Node 18 or later:

```
node test.js
```

| File | What it does |
|---|---|
| `brain.js` | the network, the teaching and the picture code, with no dependencies |
| `page.js`, `index.html` | the page |
| `doodles.js`, `pictures.js` | 42,000 doodles and two paintings |
| `tools/` | how the data files and the small WebAssembly loop were made |

Tested in Chrome on a computer.

## Related work

[PixelModel](https://huggingface.co/seton-labs/pixelmodel) also trains an image whose pixels are the weights, for a tiny text-to-image model. TensorRGBA stores weights in a PNG. In both, the picture is not meant to look like anything. Here the picture is a photo you chose, and it has to stay that photo.

## Credits

Code: MIT. Doodles: [Quick, Draw!](https://github.com/googlecreativelab/quickdraw-dataset) by Google, CC BY 4.0. Paintings: The Metropolitan Museum of Art, Open Access (CC0). Font: Darker Grotesque, SIL Open Font License.
