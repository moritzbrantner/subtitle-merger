import type { TimelineTextItemData, TimelineTextCue } from '@moritzbrantner/timeline-editor/text'
import { describe, expect, it } from 'vitest'

import { readAssPresentation } from '../../site/shared/ass-presentation'
import { defaultStyle } from '../../site/shared/subtitle-style'
import { exportSubtitleTrack, listEditableSubtitleTracks, subtitleFileStem } from './subtitle-export'
import { buildSubtitleSession, type SubtitleAsset, type TimelineItemData } from './subtitle-session'

type EditableTextData = TimelineTextItemData & { cues: TimelineTextCue[] }

function editableTextData(data: TimelineItemData | undefined): EditableTextData {
  if (data?.mediaType !== 'text' || !Array.isArray(data.cues)) {
    throw new Error('Expected editable text timeline data.')
  }

  return data as EditableTextData
}

function session() {
  const asset: SubtitleAsset = {
    id: 'generated-de',
    label: 'Translation',
    kind: 'text',
    mediaType: 'text',
    durationMs: 5_000,
    data: {
      mediaType: 'text',
      format: 'webvtt',
      language: 'de',
      cues: [
        { id: 'second', startMs: 2_000, endMs: 3_250, text: 'Zweite Zeile' },
        { id: 'first', startMs: 250, endMs: 1_500, text: 'Original text' },
      ],
    },
  }

  return buildSubtitleSession(5_000, [asset])
}

function speakerSession() {
  const asset: SubtitleAsset = {
    id: 'generated-en',
    label: 'Subtitles',
    kind: 'text',
    mediaType: 'text',
    durationMs: 5_000,
    data: {
      mediaType: 'text',
      format: 'webvtt',
      language: 'en',
      cues: [
        { id: 'one', startMs: 250, endMs: 1_500, text: 'Hello there', actor: 'SPEAKER_00' },
        { id: 'two', startMs: 2_000, endMs: 3_250, text: 'General Kenobi', actor: 'SPEAKER_01' },
      ],
    },
  }

  return buildSubtitleSession(5_000, [asset])
}

describe('subtitle export', () => {
  it('serializes the edited timeline state instead of the original source text', () => {
    const current = session()
    const data = editableTextData(current.document.tracks[0]?.items[0]?.data)
    data.cues[1]!.text = 'Edited subtitle'

    const exported = exportSubtitleTrack(current.document, 'subtitle-generated-de', 'srt')

    expect(exported.filename).toBe('translation-de.srt')
    expect(exported.text).toBe(
      '1\n00:00:00,250 --> 00:00:01,500\nEdited subtitle\n\n' +
        '2\n00:00:02,000 --> 00:00:03,250\nZweite Zeile\n',
    )
  })

  it('exports every positioned text item using its timeline placement', () => {
    const current = session()
    const track = current.document.tracks[0]
    const firstItem = track?.items[0]

    expect(track).toBeDefined()
    expect(firstItem).toBeDefined()
    if (!track || !firstItem) {
      return
    }
    const firstData = editableTextData(firstItem.data)

    firstItem.startMs = 1_000
    track.items.push({
      ...firstItem,
      id: 'copied-item',
      startMs: 5_000,
      data: {
        ...firstData,
        cues: [{ id: 'copied-cue', startMs: 0, endMs: 500, text: 'Copied subtitle' }],
      },
    })

    const exported = exportSubtitleTrack(current.document, track.id, 'srt')

    expect(exported.text).toContain('1\n00:00:01,250 --> 00:00:02,500\nOriginal text')
    expect(exported.text).toContain('2\n00:00:03,000 --> 00:00:04,250\nZweite Zeile')
    expect(exported.text).toContain('3\n00:00:05,000 --> 00:00:05,500\nCopied subtitle')
  })

  it('writes speaker names into SRT text only on request', () => {
    const current = speakerSession()
    const plain = exportSubtitleTrack(current.document, 'subtitle-generated-en', 'srt')
    expect(plain.text).toContain('\nHello there\n')
    expect(plain.text).not.toContain('SPEAKER_')

    const exported = exportSubtitleTrack(
      current.document,
      'subtitle-generated-en',
      'srt',
      undefined,
      true,
    )

    expect(exported.filename).toBe('subtitles-en.srt')
    expect(exported.text).toContain('SPEAKER_00: Hello there')
    expect(exported.text).toContain('SPEAKER_01: General Kenobi')
  })

  it('writes standard WebVTT voice annotations for diarized cues', () => {
    const current = speakerSession()
    const exported = exportSubtitleTrack(current.document, 'subtitle-generated-en', 'webvtt')

    expect(exported.filename).toBe('subtitles-en.vtt')
    expect(exported.text).toContain('<v SPEAKER_00>Hello there')
    expect(exported.text).toContain('<v SPEAKER_01>General Kenobi')
  })

  it('keeps speaker identity after editing, moving, and duplicating subtitle items', () => {
    const current = speakerSession()
    const track = current.document.tracks[0]
    const firstItem = track?.items[0]

    expect(track).toBeDefined()
    expect(firstItem).toBeDefined()
    if (!track || !firstItem) {
      return
    }
    const firstData = editableTextData(firstItem.data)

    firstItem.startMs = 1_000
    firstData.cues[0]!.text = 'Edited hello'
    track.items.push({
      ...firstItem,
      id: 'speaker-copy',
      startMs: 5_000,
      data: {
        ...firstData,
        cues: [
          {
            id: 'speaker-copy-cue',
            startMs: 0,
            endMs: 500,
            text: 'Copied reply',
            actor: 'SPEAKER_01',
          },
        ],
      },
    })

    const exported = exportSubtitleTrack(current.document, track.id, 'srt', undefined, true)

    expect(exported.text).toContain('1\n00:00:01,250 --> 00:00:02,500\nSPEAKER_00: Edited hello')
    expect(exported.text).toContain('3\n00:00:05,000 --> 00:00:05,500\nSPEAKER_01: Copied reply')
  })

  it('writes WebVTT with stable chronological cue order', () => {
    const current = session()
    const exported = exportSubtitleTrack(current.document, 'subtitle-generated-de', 'webvtt')

    expect(exported.mimeType).toBe('text/vtt;charset=utf-8')
    expect(exported.text).toBe(
      'WEBVTT\n\n' +
        '00:00:00.250 --> 00:00:01.500\nOriginal text\n\n' +
        '00:00:02.000 --> 00:00:03.250\nZweite Zeile\n',
    )
  })

  it('lists only editable subtitle tracks when a reference-audio lane exists', () => {
    const current = session()
    const withAudio = buildSubtitleSession(5_000, current.assets, {
      label: 'movie.webm',
      waveform: [0, 1, 0.5],
      channels: 1,
      sampleRate: 48_000,
    })

    expect(listEditableSubtitleTracks(withAudio.document)).toEqual([
      { id: 'subtitle-generated-de', label: 'Translation', language: 'de', hasSpeakers: false },
    ])
  })

  it('rejects an unknown track instead of exporting stale data', () => {
    const current = session()

    expect(() => exportSubtitleTrack(current.document, 'missing', 'srt')).toThrow(
      'Subtitle track missing does not exist.',
    )
  })
})

it('keeps ASS colors, explicit off flags, position, layer, actor and short cues', () => {
  const { document } = speakerSession()
  document.masterStyle = {
    ...defaultStyle,
    bold: true,
    color: '#123456',
    outlineColor: '#1a2b3c',
    alignment: 'top-right',
  }
  const track = document.tracks[0]!
  const data = editableTextData(track.items[0]!.data)
  Object.assign(data.cues[0]!, {
    startMs: 999,
    endMs: 1000,
    text: 'Two,\nlines',
    bold: false,
    underline: true,
    color: '#e2a315',
    positionX: 25,
    positionY: 75,
    layer: 3,
    outlineWidth: 0,
    outlineColor: '#998877',
    alignment: 'middle-center',
  })
  const { text } = exportSubtitleTrack(document, track.id, 'ass')
  expect(text).toContain('Style: Default,Arial,54,&H00563412,&H000000FF,&H003C2B1A')
  expect(text).toContain('Dialogue: 3,0:00:00.99,0:00:01.00,Default,SPEAKER_00,0,0,0,,')
  expect(text).toContain('{\\1c&H15A3E2&\\3c&H778899&\\bord0\\an5\\b0\\u1\\pos(480,810)}Two,\\Nlines')
  const parsed = readAssPresentation(text)
  expect(parsed.master).toEqual(document.masterStyle)
  expect(parsed.cue(0)).toEqual({
    placement: { xPercent: 25, yPercent: 75 },
    style: {
      bold: false,
      underline: true,
      color: '#e2a315',
      outlineWidth: 0,
      outlineColor: '#998877',
      alignment: 'middle-center',
    },
  })
  expect(parsed.cue(1).style).toEqual({})
  expect(exportSubtitleTrack(document, track.id, 'srt').text).not.toContain('\\bord')
})

it('names files after the video with a language suffix, keeping its exact spelling', () => {
  expect(subtitleFileStem('Über uns (2024) v1.2', 'de')).toBe('Über uns (2024) v1.2.de')
  expect(subtitleFileStem('movie', 'und')).toBe('movie')
  expect(subtitleFileStem('movie')).toBe('movie')
  const { document } = session()
  const exported = exportSubtitleTrack(document, 'subtitle-generated-de', 'webvtt', 'movie.de')
  expect(exported.filename).toBe('movie.de.vtt')
})
