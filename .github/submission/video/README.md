# Submission video: how it was made

`../komb-video.mp4` is the 1:56 submission video (1920x1080, 30 fps, H.264, AAC at -16 LUFS). It follows `VIDEO_SCRIPT.md`: the same eight shots and the same voice-over words.

## Voice-over

- Model: [Kokoro 82M](https://github.com/thewh1teagle/kokoro-onnx) (open weights, Apache 2.0), British male voice `bm_george`, speed 1.05. The hosted voices that rank higher need an API key, which the build session did not have.
- `voice/lines.json` holds the eight lines, word for word from `VIDEO_SCRIPT.md`.
- `voice/gen.py` turns each line into phonemes. Names the model gets wrong are set by hand in IPA: Komb (as "comb"), Proquinel, Vitaferr, Telmora, Kovipara, Amoxiclan, Postgres, LGA and "the AI". Registration numbers and batches are spelled out (C7-3316 as "C seven, three three one six").
- `voice/check_pronunciation.py` transcribes every clip with Whisper small.en (sherpa-onnx) and prints it next to the script. All eight clips came back as the script's words.

```bash
pip install kokoro-onnx soundfile
# kokoro-v1.0.onnx and voices-v1.0.bin from the kokoro-onnx GitHub release "model-files-v1.0"
mkdir -p voice/vo && cd voice && python gen.py bm_george 1.05 vo
```

## Pictures

- `capture-app.js` drives the app at iPhone 13 size with Playwright and saves each state (Proquinel photos, the C7-3316 Stop, the genuine Vitaferr B12, the Radar Batch Test on three browser contexts in Ilorin East, and the offline typed Amoxiclan check). The app shots use the instant test cases, not live photo reads, and the video says so on screen.
- `render-app-frames.js` puts each capture in a phone frame with a caption; `render-cards.js` renders the title, agent log, proof and closing cards from `cards/*.html`.
- `build.py` lays the voice clips over the pictures with ffmpeg, one segment per shot, then joins them. Loudness is normalised afterwards with `loudnorm=I=-16:TP=-1.5:LRA=11`.

```bash
npm run build && npx next start          # the app on http://localhost:3000
node capture-app.js && node render-cards.js && node render-app-frames.js
python build.py
ffmpeg -f concat -safe 0 -i concat.txt -c:v copy -af loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000 -c:a aac -b:a 192k -movflags +faststart komb-video.mp4
```

| Shot | Length | Pictures |
| :--- | :--- | :--- |
| Title | 14.0 s | title card |
| Two photos | 9.5 s | Proquinel front + back attached |
| Stop | 20.5 s | Stop with the registry comparison, findings, report copied |
| Genuine | 12.5 s | Vitaferr B12: No warning on file, scratch-code step |
| Radar | 22.5 s | phone 1 at 1 of 3, the repeat not counted, phone 3 Pause, KW-8821 at 3 of 3 |
| Offline | 9.0 s | Amoxiclan typed in offline, Stop on the phone |
| Agents | 17.8 s | AGENT_LOG.md entry 7, then the README proof table |
| Close | 10.0 s | logo, live app and repository |

Fonts: IBM Plex Sans and IBM Plex Mono (SIL Open Font License).
