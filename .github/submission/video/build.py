import subprocess, json
VO = 'voice/vo'
C = 'cards'
# name, length (s), voice clip, start of voice (s), images [(file, start)]
SEG = [
 ('title',   14.0, '01', 0.5, [('title', 0)]),
 ('photos',   9.5, '02', 0.6, [('app-1-photos', 0)]),
 ('stop',    20.5, '03', 0.4, [('app-2b-stop', 0), ('app-2c-findings', 8.5), ('app-2d-report', 15.0)]),
 ('genuine', 12.5, '04', 0.4, [('app-3a-genuine', 0), ('app-3b-mas', 7.5)]),
 ('radar',   22.5, '05', 0.5, [('app-4a-phone1', 0), ('app-4b-phone1-repeat', 5.5), ('app-4c-phone3-pause', 11.0), ('app-4d-radar', 16.5)]),
 ('offline',  9.0, '06', 0.6, [('app-5a-typed', 0), ('app-5b-offline-stop', 3.5)]),
 ('agents',  17.8, '07', 0.4, [('agentlog', 0), ('proof', 10.0)]),
 ('close',   10.0, '08', 0.4, [('close', 0)]),
]
def run(a): subprocess.run(a, check=True, capture_output=True)
parts = []
for i, (name, L, vo, vs, imgs) in enumerate(SEG):
    out = f'seg-{i+1:02d}-{name}.mp4'
    args = ['ffmpeg', '-y']
    for f, st in imgs: args += ['-loop', '1', '-framerate', '30', '-t', str(L), '-i', f'{C}/{f}.png']
    args += ['-i', f'{VO}/{vo}.wav']
    ai = len(imgs)
    fade_in = 0.5 if i == 0 else 0.25
    fade_out = 0.8 if i == len(SEG) - 1 else 0.25
    if len(imgs) == 1:
        v = f'[0]scale=1920:1080,format=yuv420p,fade=in:st=0:d={fade_in},fade=out:st={L-fade_out}:d={fade_out}[v]'
    else:
        chain = []; starts = [st for _, st in imgs] + [L]
        for j in range(len(imgs)):
            d = starts[j+1] - starts[j] + (0.5 if j < len(imgs)-1 else 0)
            chain.append(f'[{j}]scale=1920:1080,format=yuv420p,trim=0:{d},setpts=PTS-STARTPTS[i{j}]')
        prev = 'i0'
        for j in range(1, len(imgs)):
            chain.append(f'[{prev}][i{j}]xfade=transition=fade:duration=0.5:offset={starts[j]}[x{j}]'); prev = f'x{j}'
        v = ';'.join(chain) + f';[{prev}]fade=in:st=0:d={fade_in},fade=out:st={L-fade_out}:d={fade_out},trim=0:{L}[v]'
    a = f'[{ai}]aresample=48000,aformat=channel_layouts=stereo,adelay={int(vs*1000)}:all=1,apad,atrim=0:{L},afade=out:st={L-0.15}:d=0.15[a]'
    args += ['-filter_complex', v + ';' + a, '-map', '[v]', '-map', '[a]', '-t', str(L), '-r', '30',
             '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', out]
    run(args); parts.append(out); print('ok', out)
open('concat.txt', 'w').write(''.join(f"file '{p}'\n" for p in parts))
run(['ffmpeg', '-y', '-f', 'concat', '-safe', '0', '-i', 'concat.txt', '-c', 'copy', '-movflags', '+faststart', 'komb-video-draft.mp4'])
print('total', sum(s[1] for s in SEG))
