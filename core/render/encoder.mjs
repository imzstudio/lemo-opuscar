import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const x264Presets = ['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow', 'slower', 'veryslow', 'placebo'];

export function encoderArgs({ size, fps, stage }) {
  const mode = process.env.LEMO_VIDEO_ENCODER || 'libx264';
  const x264 = process.env.LEMO_X264_PRESET || (stage === 'frames' ? 'medium' : 'slow');
  const nvenc = process.env.LEMO_NVENC_PRESET || 'p5';
  if (!['libx264', 'h264_nvenc', 'auto'].includes(mode)) throw new Error('LEMO_VIDEO_ENCODER must be libx264, h264_nvenc, or auto');
  if (!x264Presets.includes(x264)) throw new Error('LEMO_X264_PRESET must be an x264 preset');
  if (!/^p[1-7]$/.test(nvenc)) throw new Error('LEMO_NVENC_PRESET must be p1 through p7');

  const cpu = ['-c:v', 'libx264', '-preset', x264, '-crf', stage === 'frames' ? '14' : '19'];
  if (mode !== 'libx264') {
    const gpu = ['-c:v', 'h264_nvenc', '-preset', nvenc, '-tune', 'hq', '-rc', 'vbr', '-cq',
      stage === 'frames' ? '14' : '19', '-b:v', '0'];
    const check = spawnSync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
      '-i', `color=size=${size}:rate=${fps}`, '-frames:v', '1', ...gpu, '-pix_fmt', 'yuv420p', '-f', 'null', '-'],
      { encoding: 'utf8', windowsHide: true, timeout: 10000 });
    if (check.status === 0) {
      console.error(`video encoder: h264_nvenc (${nvenc})`);
      return gpu;
    }
    const detail = check.error?.message || check.stderr?.trim() || `ffmpeg exit ${check.status}`;
    if (mode === 'h264_nvenc') throw new Error(`h264_nvenc (${nvenc}) failed its preflight: ${detail}`);
    console.error(`h264_nvenc (${nvenc}) failed its preflight: ${detail}`);
  }
  if (mode === 'auto' || process.env.LEMO_VIDEO_ENCODER || process.env.LEMO_X264_PRESET) console.error(`video encoder: libx264 (${x264})`);
  return cpu;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, fps] = process.argv.slice(2);
  try {
    let size;
    if (['h264_nvenc', 'auto'].includes(process.env.LEMO_VIDEO_ENCODER)) {
      const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries',
        'stream=width,height', '-of', 'json', input], { encoding: 'utf8', windowsHide: true });
      if (probe.status !== 0) throw new Error(probe.error?.message || probe.stderr?.trim() || 'could not read video dimensions');
      const { width, height } = JSON.parse(probe.stdout).streams[0] || {};
      if (!width || !height) throw new Error('could not read video dimensions');
      size = `${width}x${height}`;
    }
    console.log(encoderArgs({ size, fps, stage: 'mux' }).join(' '));
  }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
