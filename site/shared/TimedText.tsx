import { partsForText, type Karaoke } from './cue-effects'

export function TimedText({
  text,
  karaoke,
  elapsed,
  duration,
  color,
}: {
  text: string
  karaoke: Karaoke | undefined
  elapsed: number
  duration: number
  color: string
}) {
  if (!karaoke) return text
  let start = 0
  return partsForText(karaoke, text, duration).map((part, i) => {
    const progress =
      elapsed < start
        ? 0
        : karaoke.mode === 'k' || !part.cs
          ? 1
          : Math.min(1, (elapsed - start) / (part.cs * 10))
    start += part.cs * 10
    const edge = progress * 100 + '%'
    return (
      <span
        key={i}
        data-karaoke={progress === 1 ? 'done' : progress === 0 ? 'pending' : 'active'}
        style={
          progress > 0 && progress < 1
            ? {
                backgroundImage:
                  'linear-gradient(to right, ' +
                  color +
                  ' ' +
                  edge +
                  ', ' +
                  karaoke.pending +
                  ' ' +
                  edge +
                  ')',
                backgroundClip: 'text',
                color: 'transparent',
                WebkitTextStrokeWidth: 0,
              }
            : { color: progress === 1 ? color : karaoke.pending }
        }
      >
        {part.text}
      </span>
    )
  })
}
