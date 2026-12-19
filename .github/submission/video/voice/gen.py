import re, sys, json, soundfile as sf, numpy as np
from kokoro_onnx import Kokoro
k = Kokoro('kokoro-v1.0.onnx', 'voices-v1.0.bin')
VOICE = sys.argv[1] if len(sys.argv) > 1 else 'bm_george'
SPEED = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
OUT = sys.argv[3] if len(sys.argv) > 3 else 'vo'
# Text spellings for the model, then hand-set IPA for names it gets wrong.
SPELL = {r'C7-3316': 'C seven, three three one six', r'C7-5630': 'C seven, five six three oh',
         r'\bB12\b': 'B twelve', r'\bOK3N\b': 'O K three N',
         r'\bCLI\b': 'C L I', r'\b48\b': 'forty-eight'}
IPA = {'The AI': 'ðɪ ˌeɪˈaɪ', 'LGA': 'ˌɛl dʒˌiː ˈeɪ', 'Komb': 'kˈəʊm', 'Ilorin': 'iːlˈɔːɹɪn', 'Proquinel': 'pɹˈəʊkwɪnˌɛl', 'Telmora': 'tɛlmˈɔːɹə',
       'Amoxiclan': 'əmˈɒksɪklˌan', 'Postgres': 'pˈəʊstɡɹɛs', 'Kovipara': 'kˌɒvɪpˈɑːɹə', 'Vitaferr': 'vˈiːtəfˌɛə'}
def to_phonemes(text):
    for a, b in SPELL.items(): text = re.sub(a, b, text)
    parts = re.split(r'\b(' + '|'.join(IPA) + r')\b', text)
    out = []
    for p in parts:
        if p in IPA: out.append(IPA[p])
        elif p.strip(): out.append(k.tokenizer.phonemize(p, 'en-gb').strip())
    s = ' '.join(out)
    return re.sub(r' ([,.:;?!])', r'\1', s)
lines = json.load(open('lines.json'))
meta = []
for i, (shot, slot, text) in enumerate(lines):
    ph = to_phonemes(text)
    audio, sr = k.create(ph, voice=VOICE, speed=SPEED, is_phonemes=True)
    sf.write(f'{OUT}/{i+1:02d}.wav', audio, sr)
    meta.append({'n': i+1, 'shot': shot, 'slot_s': slot, 'vo_s': round(len(audio)/sr, 2), 'phonemes': ph})
    print(f'{i+1} {shot:12s} slot {slot:>3}s  vo {len(audio)/sr:5.2f}s')
json.dump(meta, open(f'{OUT}/meta.json', 'w'), indent=1, ensure_ascii=False)
print('total vo', round(sum(m['vo_s'] for m in meta), 1))
