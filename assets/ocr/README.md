# Local receipt OCR

On the local preview server the browser requests these files from the playground’s own origin only when someone chooses a photo. Recognition runs inside a local Web Worker. The application supplies paths for the worker, core and language data, overriding Tesseract's CDN defaults.

| Unmodified runtime file | npm source | Licence |
| --- | --- | --- |
| `tesseract.min.js`, `worker.min.js` and associated notices | `tesseract.js@6.0.1/dist` | Apache 2.0 |
| `tesseract-core-lstm.wasm.js` | `tesseract.js-core@6.0.0` | Apache 2.0 |
| `eng.traineddata.gz` | `@tesseract.js-data/eng@1.0.0/4.0.0_best_int` | Tesseract English data, Apache 2.0, npm wrapper MIT |

See [Apache 2.0](./Apache-2.0.txt), [additional notices](./third-party.txt), [Tesseract.js](https://github.com/naptha/tesseract.js), [Tesseract.js-core](https://github.com/naptha/tesseract.js-core) and [trained data](https://github.com/naptha/tessdata). Preserve these notices when redistributing.

For disk use, the build combines the worker, core and bundled English model into a local script. The worker receives the model as bytes for loading and the language code for initialisation. The desktop HTML download and receipt ZIP have the complete runtime embedded. No user work is included in these builds.

Serve this folder intact. The non-SIMD LSTM build includes its own WebAssembly bytes. No separate `.wasm` file or native OCR executable is needed.
