import { spawnSync } from 'node:child_process'
import { mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

type Fixture = {
  url: URL
  video?: string
  codecArgs: string[]
}

const fixtures: Fixture[] = [
  {
    url: new URL('./fixtures/long-duration-90m.mp4', import.meta.url),
    video: 'color=c=black:s=64x36:d=5400:r=1/10',
    codecArgs: ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'],
  },
  {
    url: new URL('./fixtures/acceptance-video.webm', import.meta.url),
    codecArgs: ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-c:a', 'libopus', '-b:a', '64k'],
  },
  {
    url: new URL('./fixtures/acceptance-video.mp4', import.meta.url),
    codecArgs: [
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '96k',
      '-movflags',
      '+faststart',
    ],
  },
]

for (const fixture of fixtures) {
  const fixturePath = fileURLToPath(fixture.url)
  const extension = extname(fixturePath)
  // Encode into a sibling partial file and rename on success, so an interrupted run never
  // leaves a truncated fixture behind that a later test run would pick up.
  const partialPath = `${fixturePath.slice(0, -extension.length)}.partial${extension}`
  mkdirSync(dirname(fixturePath), { recursive: true })
  rmSync(partialPath, { force: true })

  const result = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      fixture.video ?? 'color=c=black:s=320x180:d=2:r=24',
      ...(fixture.video
        ? []
        : ['-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=2']),
      ...fixture.codecArgs,
      // Byte-stable output: no encoder/version tags, no metadata, single-threaded encoding.
      '-fflags',
      '+bitexact',
      '-flags:v',
      '+bitexact',
      '-flags:a',
      '+bitexact',
      '-map_metadata',
      '-1',
      '-threads',
      '1',
      '-shortest',
      '-y',
      partialPath,
    ],
    { stdio: 'inherit' },
  )

  if (result.error) {
    throw new Error(`Could not start ffmpeg: ${result.error.message}`)
  }

  if (result.status !== 0) {
    rmSync(partialPath, { force: true })
    throw new Error(`ffmpeg exited with status ${result.status ?? 'unknown'}`)
  }

  if (statSync(partialPath).size === 0) {
    rmSync(partialPath, { force: true })
    throw new Error(`ffmpeg produced an empty fixture: ${partialPath}`)
  }

  renameSync(partialPath, fixturePath)

  console.log(`Prepared deterministic browser fixture: ${fixturePath}`)
}
