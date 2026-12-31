/// What one blank-line-separated block of a WebVTT body is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum WebVttBlockKind {
    /// Anything that is not a comment, style or region block: a cue, if it has a timing line.
    Cue,
    Note,
    Style,
    Region,
}

/// Classifies a block the way the WebVTT block collection does
/// (<https://www.w3.org/TR/webvtt1/#collect-a-webvtt-block>).
///
/// `NOTE`, `STYLE` and `REGION` only open a block when they are the whole first line or are
/// followed by a space or a tab, so `NOTES-1`, `STYLED` and `REGION5` are cue identifiers.
/// A timing line on the second line makes the first line a cue identifier whatever it says,
/// and a `STYLE` or `REGION` line that contains `-->` opens no block.
pub(super) fn webvtt_block_kind(block: &str) -> WebVttBlockKind {
    let mut lines = block.trim_start().lines();
    let first = lines.next().unwrap_or_default();
    let second = lines.next().unwrap_or_default();

    if second.contains("-->") {
        WebVttBlockKind::Cue
    } else if is_keyword_line(first, "NOTE") {
        WebVttBlockKind::Note
    } else if first.contains("-->") {
        WebVttBlockKind::Cue
    } else if is_keyword_line(first, "STYLE") {
        WebVttBlockKind::Style
    } else if is_keyword_line(first, "REGION") {
        WebVttBlockKind::Region
    } else {
        WebVttBlockKind::Cue
    }
}

fn is_keyword_line(line: &str, keyword: &str) -> bool {
    line.strip_prefix(keyword)
        .is_some_and(|rest| rest.is_empty() || rest.starts_with([' ', '\t']))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keyword_prefixed_identifiers_are_cues() {
        for block in [
            "NOTES-1\n00:00:01.000 --> 00:00:02.000\nHello",
            "STYLED\n00:00:01.000 --> 00:00:02.000\nHello",
            "REGION5\n00:00:01.000 --> 00:00:02.000\nHello",
            "NOTEBOOK",
            "STYLESHEET\n::cue { color: lime; }",
        ] {
            assert_eq!(webvtt_block_kind(block), WebVttBlockKind::Cue, "{block}");
        }
    }

    #[test]
    fn keyword_lines_open_note_style_and_region_blocks() {
        for (block, kind) in [
            ("NOTE", WebVttBlockKind::Note),
            ("NOTE text", WebVttBlockKind::Note),
            ("NOTE\ttext\nmore text", WebVttBlockKind::Note),
            ("NOTE\ntext", WebVttBlockKind::Note),
            ("\nNOTE after an extra blank line", WebVttBlockKind::Note),
            ("NOTE an arrow --> in a comment", WebVttBlockKind::Note),
            ("STYLE\n::cue { color: lime; }", WebVttBlockKind::Style),
            ("STYLE \n::cue { color: lime; }", WebVttBlockKind::Style),
            ("REGION\nid:fred\nwidth:40%", WebVttBlockKind::Region),
            ("REGION\t\nid:fred", WebVttBlockKind::Region),
        ] {
            assert_eq!(webvtt_block_kind(block), kind, "{block}");
        }
    }

    #[test]
    fn keyword_line_before_a_timing_line_is_a_cue_identifier() {
        for block in [
            "NOTE\n00:00:01.000 --> 00:00:02.000\nHello",
            "NOTE text\n00:00:01.000 --> 00:00:02.000\nHello",
            "STYLE\n00:00:01.000 --> 00:00:02.000\nHello",
            "STYLE labels\n00:00:01.000 --> 00:00:02.000\nHello",
            "REGION notes\n00:00:01.000 --> 00:00:02.000\nHello",
            "STYLE --> not a style block",
            "REGION --> not a region block",
            "00:00:01.000 --> 00:00:02.000\nNOTE is the cue text",
        ] {
            assert_eq!(webvtt_block_kind(block), WebVttBlockKind::Cue, "{block}");
        }
    }
}
