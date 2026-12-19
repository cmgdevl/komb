import sys, glob, json, soundfile as sf, sherpa_onnx
d = sys.argv[1]; m = sys.argv[2].rstrip('/') + '/small.en-'
rec = sherpa_onnx.OfflineRecognizer.from_whisper(encoder=m+'encoder.int8.onnx', decoder=m+'decoder.int8.onnx', tokens=m+'tokens.txt', num_threads=4, tail_paddings=2000)
lines = json.load(open(__file__.rsplit('/', 1)[0] + '/lines.json'))
for f, (shot, _, text) in zip(sorted(glob.glob(d + '/*.wav')), lines):
    a, sr = sf.read(f, dtype='float32'); s = rec.create_stream(); s.accept_waveform(sr, a); rec.decode_stream(s)
    print(f'--- {shot}\n SCRIPT: {text}\n HEARD:  {s.result.text.strip()}')
