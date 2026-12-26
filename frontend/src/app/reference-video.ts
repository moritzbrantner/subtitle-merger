import type { AppMessages } from '../localization'

export type ReferenceVideo = {
  frameRate?: number
  hasAudio?: boolean
  audioOnly?: boolean
  filename: string
  mediaUrl: string
  durationMs: number
}

export async function probeReferenceVideoMetadata(
  mediaUrl: string,
  messages: AppMessages,
): Promise<{ durationMs: number; audioOnly?: boolean }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')

    const cleanup = () => {
      clearTimeout(timer)
      video.onerror = null
      video.onloadedmetadata = null
      video.removeAttribute('src')
      video.load()
    }

    const timer = setTimeout(() => {
      cleanup()
      reject(new Error(messages.videoLoadFailed))
    }, 30000)
    video.preload = 'metadata'
    video.onloadedmetadata = () => {
      const audioOnly = video.videoWidth === 0
      const durationMs = Math.round(video.duration * 1_000)
      cleanup()

      if (!Number.isFinite(durationMs) || durationMs <= 0) {
        reject(new Error(messages.videoDurationFailed))
        return
      }

      resolve({ durationMs, audioOnly })
    }
    video.onerror = () => {
      cleanup()
      reject(new Error(messages.videoLoadFailed))
    }
    video.src = mediaUrl
  })
}
