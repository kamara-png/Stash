//! Turn Steam BBCode/HTML and RSS HTML into plain text.
//!
//! Steam's `contents` mixes BBCode (`[b]`, `[url=…]`, `[img]`), HTML tags,
//! entities and placeholders such as `{STEAM_CLAN_IMAGE}`. Feed text is never
//! rendered as HTML, so everything is flattened here.

const BBCODE_TAGS: &[&str] = &[
    "b", "i", "u", "s", "strike", "h1", "h2", "h3", "p", "quote", "spoiler", "list",
    "olist", "*", "hr", "noparse", "table", "tr", "td", "th", "code", "pre", "center",
    "left", "right", "color", "size", "font", "url", "img",
];

fn collapse_whitespace(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Remove `[tag]…[/tag]` blocks entirely (used for images).
fn remove_tag_blocks(text: &str, tag: &str) -> String {
    let open = format!("[{tag}]");
    let close = format!("[/{tag}]");
    let mut result = text.to_string();
    loop {
        let lower = result.to_lowercase();
        let Some(start) = lower.find(&open) else {
            break;
        };
        let Some(end_rel) = lower[start..].find(&close) else {
            // Unclosed block: drop from the opening tag to the end.
            result.truncate(start);
            break;
        };
        let end = start + end_rel + close.len();
        result.replace_range(start..end, " ");
    }
    result
}

/// `[url=…]label[/url]` / `[url]label[/url]` → `label`.
fn unwrap_tag(text: &str, tag: &str) -> String {
    let mut result = String::with_capacity(text.len());
    let mut rest = text;
    let close = format!("[/{tag}]");
    loop {
        let lower = rest.to_lowercase();
        let Some(start) = lower.find(&format!("[{tag}")) else {
            result.push_str(rest);
            break;
        };
        result.push_str(&rest[..start]);
        let after_open = &rest[start..];
        let Some(open_end) = after_open.find(']') else {
            result.push_str(after_open);
            break;
        };
        let inner = &after_open[open_end + 1..];
        let inner_lower = inner.to_lowercase();
        match inner_lower.find(&close) {
            Some(close_at) => {
                result.push_str(&inner[..close_at]);
                rest = &inner[close_at + close.len()..];
            }
            None => {
                result.push_str(inner);
                break;
            }
        }
    }
    result
}

/// Strip known BBCode tags, keeping their inner text.
fn strip_bbcode(text: &str) -> String {
    let mut result = String::with_capacity(text.len());
    let chars: Vec<char> = text.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '[' {
            let mut j = i + 1;
            while j < chars.len() && chars[j] != ']' && j - i <= 40 {
                j += 1;
            }
            if j < chars.len() {
                let inner: String = chars[i + 1..j].iter().collect();
                let name_part = inner
                    .trim_start_matches('/')
                    .split(['=', ' '])
                    .next()
                    .unwrap_or("")
                    .to_lowercase();
                if BBCODE_TAGS.contains(&name_part.as_str()) {
                    i = j + 1;
                    continue;
                }
            }
        }
        result.push(chars[i]);
        i += 1;
    }
    result
}

/// Remove `{PLACEHOLDER}` tokens (and the path that follows a clan image
/// placeholder) so no unresolved template text reaches the UI.
fn remove_placeholders(text: &str) -> String {
    let mut result = String::with_capacity(text.len());
    let mut rest = text;
    loop {
        let Some(start) = rest.find('{') else {
            result.push_str(rest);
            break;
        };
        let Some(end_rel) = rest[start..].find('}') else {
            result.push_str(rest);
            break;
        };
        let end = start + end_rel;
        let inner = &rest[start + 1..end];
        let is_placeholder = !inner.is_empty()
            && inner
                .chars()
                .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_');
        result.push_str(&rest[..start]);
        let mut after = &rest[end + 1..];
        if is_placeholder {
            // Drop the path fragment that follows placeholders.
            let path_len = after
                .find(|c: char| c.is_whitespace())
                .unwrap_or(after.len());
            after = &after[path_len..];
        } else {
            result.push_str(&rest[start..=end]);
        }
        rest = after;
    }
    result
}

fn strip_html(text: &str) -> String {
    let mut result = String::with_capacity(text.len());
    let mut inside = false;
    for ch in text.chars() {
        match ch {
            '<' => inside = true,
            '>' if inside => inside = false,
            other if !inside => result.push(other),
            _ => {}
        }
    }
    result
}

fn decode_entities(text: &str) -> String {
    let named = [
        ("&amp;", "&"),
        ("&lt;", "<"),
        ("&gt;", ">"),
        ("&quot;", "\""),
        ("&apos;", "'"),
        ("&#39;", "'"),
        ("&nbsp;", " "),
    ];
    let mut result = text.to_string();
    for (entity, replacement) in named {
        result = result.replace(entity, replacement);
    }

    // Numeric entities: &#123; and &#x1F600;
    let mut out = String::with_capacity(result.len());
    let mut rest = result.as_str();
    while let Some(start) = rest.find("&#") {
        out.push_str(&rest[..start]);
        let after = &rest[start + 2..];
        let Some(end) = after.find(';') else {
            out.push_str(&rest[start..]);
            rest = "";
            break;
        };
        let digits = &after[..end];
        let code = if let Some(hex) = digits.strip_prefix(['x', 'X']) {
            u32::from_str_radix(hex, 16).ok()
        } else {
            digits.parse::<u32>().ok()
        };
        match code.and_then(char::from_u32) {
            Some(decoded) => out.push(decoded),
            None => out.push_str(&rest[start..start + 2 + end + 1]),
        }
        rest = &after[end + 1..];
    }
    out.push_str(rest);
    out
}

/// Shorten to `max` characters at a word boundary.
pub fn truncate_words(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        return text.to_string();
    }
    let prefix: String = text.chars().take(max).collect();
    let cut = prefix
        .rfind(char::is_whitespace)
        .map(|index| prefix[..index].trim_end().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| prefix.trim_end().to_string());
    format!("{cut}…")
}

/// Full plain-text pipeline for a raw feed body.
pub fn clean_markup(raw: &str) -> String {
    let text = remove_tag_blocks(raw, "img");
    let text = unwrap_tag(&text, "url");
    let text = strip_bbcode(&text);
    let text = remove_placeholders(&text);
    let text = strip_html(&text);
    let text = decode_entities(&text);
    collapse_whitespace(&text)
}

/// First usable image URL in a raw feed body. Placeholder images and Steam
/// clan images are skipped.
pub fn extract_image(raw: &str) -> Option<String> {
    let mut candidates: Vec<String> = Vec::new();

    // BBCode: [img]URL[/img]
    let lower = raw.to_lowercase();
    let mut search = lower.as_str();
    let mut offset = 0usize;
    while let Some(start) = search.find("[img]") {
        let abs = offset + start + 5;
        let Some(end) = lower[abs..].find("[/img]") else {
            break;
        };
        candidates.push(raw[abs..abs + end].trim().to_string());
        offset = abs + end;
        search = &lower[offset..];
    }

    // HTML: src="…" or src='…'
    for (prefix, quote) in [("src=\"", '"'), ("src='", '\'')] {
        let mut search = lower.as_str();
        let mut offset = 0usize;
        while let Some(start) = search.find(prefix) {
            let abs = offset + start + prefix.len();
            let Some(end) = lower[abs..].find(quote) else {
                break;
            };
            candidates.push(raw[abs..abs + end].trim().to_string());
            offset = abs + end;
            search = &lower[offset..];
        }
    }

    candidates.into_iter().find(|url| {
        (url.starts_with("https://") || url.starts_with("http://"))
            && !url.contains('{')
            && !url.contains('}')
            && !url.contains("clan/image")
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_steam_bbcode_html_and_placeholders() {
        let raw = "[b]Patch 1.2[/b] is live! [url=https://example.com/notes]Read notes[/url] \
                   <br>Fixed [i]many[/i] bugs &amp; crashes. \
                   [img]{STEAM_CLAN_IMAGE}/123/abc.png[/img] \
                   <img src=\"https://cdn.example.com/shot.jpg\">";
        let cleaned = clean_markup(raw);
        assert_eq!(
            cleaned,
            "Patch 1.2 is live! Read notes Fixed many bugs & crashes."
        );
        assert!(!cleaned.contains('<'));
        assert!(!cleaned.contains('{'));
        assert!(!cleaned.contains('['));
    }

    #[test]
    fn decodes_numeric_entities() {
        assert_eq!(decode_entities("A&#8217;s &#x26; B"), "A’s & B");
    }

    #[test]
    fn truncates_at_a_word_boundary() {
        let text = "The quick brown fox jumps over the lazy dog";
        assert_eq!(truncate_words(text, 12), "The quick…");
        assert_eq!(truncate_words("short", 12), "short");
    }

    #[test]
    fn keeps_plain_bracketed_text() {
        assert_eq!(clean_markup("[Update] Server maintenance"), "[Update] Server maintenance");
    }

    #[test]
    fn extracts_only_real_images() {
        assert_eq!(
            extract_image("[img]{STEAM_CLAN_IMAGE}/1/a.png[/img][img]https://cdn.example.com/b.png[/img]"),
            Some("https://cdn.example.com/b.png".to_string())
        );
        assert_eq!(
            extract_image("<img src=\"https://cdn.example.com/x.jpg\" />"),
            Some("https://cdn.example.com/x.jpg".to_string())
        );
        assert_eq!(extract_image("[img]{STEAM_CLAN_IMAGE}/1/a.png[/img]"), None);
    }
}
