//! Divides transcript segments into subtitle lines a viewer can read.

use native_whisperx::{TranscriptSegmentContract, TranscriptionContract};

/// Two lines of 42 characters, the usual limit for subtitles.
const MAX_CHARACTERS: usize = 84;
const MAX_SECONDS: f64 = 7.0;
/// A silence this long separates lines even inside a sentence.
const PAUSE_SECONDS: f64 = 1.0;

struct Word<'a> {
    text: &'a str,
    start: f64,
    end: f64,
    speaker: Option<&'a str>,
}

/// Speech recognition can return half a minute of dialogue as one segment. Segments whose words are
/// timed are divided at pauses, at speaker changes between sentences and where a line gets too long.
pub(super) fn split_long_lines(transcript: &TranscriptionContract) -> TranscriptionContract {
    let mut divided = transcript.clone();
    divided.segments = transcript
        .segments
        .iter()
        .flat_map(|segment| divide(segment).unwrap_or_else(|| vec![segment.clone()]))
        .collect();
    for (index, segment) in divided.segments.iter_mut().enumerate() {
        segment.index = index as u64;
    }
    divided
}

/// Returns nothing when the segment is fine as it is or its words cannot be timed.
fn divide(segment: &TranscriptSegmentContract) -> Option<Vec<TranscriptSegmentContract>> {
    let words = segment
        .words()
        .iter()
        .map(|word| {
            Some(Word {
                text: word.text.trim(),
                start: word.start_seconds()?,
                end: word.end_seconds()?,
                speaker: word.speaker.as_deref(),
            })
        })
        .collect::<Option<Vec<_>>>()?;
    let lines = line_lengths(&words);
    if lines.len() < 2 {
        return None;
    }
    let mut first = 0;
    lines
        .into_iter()
        .map(|length| {
            let range = first..first + length;
            first = range.end;
            let line = &words[range.clone()];
            let mut part = TranscriptSegmentContract::new(segment.index, joined(line))
                .with_time_range(Some(line[0].start), Some(line[length - 1].end))
                .and_then(|part| part.with_confidence(segment.confidence()))
                .ok()?;
            part.language = segment.language.clone();
            part.speaker = main_speaker(line)
                .map(str::to_string)
                .or_else(|| segment.speaker.clone());
            part.is_final = segment.is_final;
            part.attributes = segment.attributes.clone();
            for word in &segment.words()[range] {
                part.push_word(word.clone()).ok()?;
            }
            Some(part)
        })
        .collect()
}

/// The number of words in every line.
fn line_lengths(words: &[Word]) -> Vec<usize> {
    let mut lines: Vec<usize> = Vec::new();
    let mut line_start = 0;
    let mut phrase_start = 0;
    for next in 1..=words.len() {
        let pause = |at: usize| words[at].start - words[at - 1].end >= PAUSE_SECONDS;
        if next < words.len() && !pause(next) && !ends_sentence(words[next - 1].text) {
            continue;
        }
        let joins = phrase_start > line_start
            && !pause(phrase_start)
            && fits(&words[line_start..next])
            && main_speaker(&words[line_start..phrase_start])
                == main_speaker(&words[phrase_start..next]);
        if phrase_start > line_start && !joins {
            split_to_fit(&words[line_start..phrase_start], &mut lines);
            line_start = phrase_start;
        }
        phrase_start = next;
    }
    split_to_fit(&words[line_start..], &mut lines);
    lines
}

fn split_to_fit(words: &[Word], lines: &mut Vec<usize>) {
    if words.len() < 2 || fits(words) {
        if !words.is_empty() {
            lines.push(words.len());
        }
        return;
    }
    // Prefer punctuation, then a balanced division.
    let middle = words.len() as f64 / 2.0;
    let cost = |at: usize| {
        let imbalance = (at as f64 - middle).abs() / middle;
        let punctuated = words[at - 1].text.ends_with([',', ';', ':', '.', '?', '!']);
        imbalance + if punctuated { 0.0 } else { 0.5 }
    };
    let at = (1..words.len())
        .min_by(|left, right| cost(*left).total_cmp(&cost(*right)))
        .unwrap_or(1);
    split_to_fit(&words[..at], lines);
    split_to_fit(&words[at..], lines);
}

fn fits(words: &[Word]) -> bool {
    let characters = words
        .iter()
        .map(|word| word.text.chars().count() + 1)
        .sum::<usize>()
        .saturating_sub(1);
    characters <= MAX_CHARACTERS && words[words.len() - 1].end - words[0].start <= MAX_SECONDS
}

fn ends_sentence(word: &str) -> bool {
    word.trim_end_matches(['"', '\'', '”', '’', '»', ')'])
        .ends_with(['.', '?', '!', '…'])
}

/// Single words are often given to the wrong voice, so the voice heard longest counts.
fn main_speaker<'a>(words: &[Word<'a>]) -> Option<&'a str> {
    let mut heard: Vec<(&str, f64)> = Vec::new();
    for word in words {
        let Some(speaker) = word.speaker else {
            continue;
        };
        let seconds = word.end - word.start;
        match heard.iter_mut().find(|(name, _)| *name == speaker) {
            Some((_, total)) => *total += seconds,
            None => heard.push((speaker, seconds)),
        }
    }
    heard
        .into_iter()
        .max_by(|left, right| left.1.total_cmp(&right.1))
        .map(|(name, _)| name)
}

fn joined(words: &[Word]) -> String {
    words
        .iter()
        .map(|word| word.text)
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn word<'a>(text: &'a str, start: f64, end: f64, speaker: Option<&'a str>) -> Word<'a> {
        Word {
            text,
            start,
            end,
            speaker,
        }
    }

    fn lines(words: &[Word]) -> Vec<String> {
        let mut first = 0;
        line_lengths(words)
            .into_iter()
            .map(|length| {
                first += length;
                joined(&words[first - length..first])
            })
            .collect()
    }

    #[test]
    fn dialogue_is_divided_at_pauses_and_speaker_changes_but_short_sentences_stay_together() {
        let words = [
            word("Oh.", 0.0, 0.3, Some("a")),
            word("We're", 0.4, 0.65, Some("a")),
            // One word heard as another voice does not break a sentence.
            word("done!", 0.7, 0.9, Some("b")),
            word("Really?", 1.0, 1.8, Some("b")),
            word("Memory", 4.0, 4.3, Some("b")),
            word("locked.", 6.0, 6.5, Some("b")),
        ];
        assert_eq!(
            lines(&words),
            ["Oh. We're done!", "Really?", "Memory", "locked."]
        );
    }

    #[test]
    fn a_long_sentence_is_divided_at_punctuation_near_its_middle() {
        let text = "This sentence goes on for a very long time without any pause, \
            because the person who says it never stops to take a breath at all";
        let words = text
            .split_whitespace()
            .enumerate()
            .map(|(index, text)| word(text, index as f64 * 0.3, index as f64 * 0.3 + 0.2, None))
            .collect::<Vec<_>>();
        assert_eq!(
            lines(&words),
            [
                "This sentence goes on for a very long time without any pause,",
                "because the person who says it never stops to take a breath at all"
            ]
        );
    }

    #[test]
    fn untimed_and_short_segments_stay_unchanged() {
        let segment = TranscriptSegmentContract::new(4, "No word times. At all.")
            .with_time_range(Some(1.0), Some(30.0))
            .unwrap();
        let transcript = TranscriptionContract::new(vec![segment]);
        let result = split_long_lines(&transcript);
        assert_eq!(result.segments.len(), 1);
        assert_eq!(result.segments[0].text, "No word times. At all.");
        assert_eq!(result.segments[0].end_seconds(), Some(30.0));
    }
}
