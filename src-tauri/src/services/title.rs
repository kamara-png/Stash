//! Title suggestion: prefer the executable's ProductName, otherwise walk up
//! from generic install folders until a meaningful name is found.

use std::ffi::c_void;
use std::iter::once;
use std::os::windows::ffi::OsStrExt;
use std::path::Path;

use windows::Win32::Storage::FileSystem::{
    GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW,
};
use windows::core::{PCWSTR, w};

const GENERIC_FOLDERS: &[&str] = &[
    "bin", "binaries", "win64", "win32", "x64", "x86", "game", "retail", "shipping",
];

const ROMAN_NUMERALS: &[&str] = &["II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

fn looks_like_version(word: &str) -> bool {
    let lower = word.to_lowercase();
    let core = lower.trim_start_matches(['v', 'r']);
    if core.len() != lower.len()
        && core.chars().next().is_some_and(|c| c.is_ascii_digit())
    {
        return true;
    }
    core.contains('.') && core.chars().filter(|c| c.is_ascii_digit()).count() >= 2
}

fn capitalise(word: &str) -> String {
    let upper = word.to_uppercase();
    if ROMAN_NUMERALS.contains(&upper.as_str())
        || (word.len() <= 4 && word.chars().all(|c| c.is_ascii_uppercase()))
    {
        return upper;
    }
    let mut chars = word.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().collect::<String>() + &chars.as_str().to_lowercase(),
        None => String::new(),
    }
}

/// Remove dotted version numbers such as `v1.2.3` before words are split.
fn strip_version_numbers(input: &str) -> String {
    let chars: Vec<char> = input.chars().collect();
    let mut out = String::new();
    let mut index = 0;
    while index < chars.len() {
        let start = index;
        let mut end = index;
        if matches!(chars[end], 'v' | 'V' | 'r' | 'R')
            && end + 1 < chars.len()
            && chars[end + 1].is_ascii_digit()
        {
            end += 1;
        }
        if chars[end].is_ascii_digit() {
            while end < chars.len() && (chars[end].is_ascii_digit() || chars[end] == '.') {
                end += 1;
            }
            let candidate: String = chars[start..end].iter().collect();
            if candidate.contains('.') {
                index = end;
                continue;
            }
        }
        out.push(chars[index]);
        index += 1;
    }
    out
}

/// Normalise a raw folder/file name into a display title.
pub fn clean_title(raw: &str) -> String {
    let without_versions = strip_version_numbers(raw);
    let replaced: String = without_versions
        .trim()
        .chars()
        .map(|c| match c {
            '_' | '.' | '-' => ' ',
            other => other,
        })
        .collect();

    let words: Vec<String> = replaced
        .split_whitespace()
        .filter(|word| word.to_lowercase() != "shipping" && !looks_like_version(word))
        .map(capitalise)
        .collect();

    words.join(" ").trim().to_string()
}

fn is_plausible_product_name(name: &str) -> bool {
    let lower = name.to_lowercase();
    name.len() >= 2
        && !GENERIC_FOLDERS.contains(&lower.as_str())
        && !lower.contains("setup")
        && !lower.contains("installer")
        && !lower.contains("launcher")
}

/// Read ProductName from the executable's version resource, if present.
fn product_name(path: &Path) -> Option<String> {
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(once(0)).collect();
    unsafe {
        let size = GetFileVersionInfoSizeW(PCWSTR(wide.as_ptr()), None);
        if size == 0 {
            return None;
        }
        let mut buffer = vec![0u8; size as usize];
        GetFileVersionInfoW(
            PCWSTR(wide.as_ptr()),
            None,
            size,
            buffer.as_mut_ptr().cast::<c_void>(),
        )
        .ok()?;

        let base = buffer.as_ptr().cast::<c_void>();

        // Prefer the language/codepage pair the file declares, with the two
        // most common English pairs as fallbacks.
        let mut candidates = Vec::new();
        let mut translation: *mut c_void = std::ptr::null_mut();
        let mut translation_len = 0u32;
        if VerQueryValueW(
            base,
            w!("\\VarFileInfo\\Translation"),
            &mut translation,
            &mut translation_len,
        )
        .as_bool()
            && translation_len >= 4
        {
            let pair = *(translation.cast::<u32>());
            let language = pair & 0xffff;
            let codepage = pair >> 16;
            candidates.push(format!("{language:04x}{codepage:04x}"));
        }
        candidates.push("040904b0".to_string());
        candidates.push("040904e4".to_string());

        for candidate in candidates {
            let block: Vec<u16> = format!("\\StringFileInfo\\{candidate}\\ProductName")
                .encode_utf16()
                .chain(once(0))
                .collect();
            let mut value: *mut c_void = std::ptr::null_mut();
            let mut len = 0u32;
            if VerQueryValueW(base, PCWSTR(block.as_ptr()), &mut value, &mut len).as_bool()
                && len > 0
            {
                let text = String::from_utf16_lossy(std::slice::from_raw_parts(
                    value.cast::<u16>(),
                    len as usize,
                ));
                if is_plausible_product_name(&text) {
                    return Some(text);
                }
            }
        }
        None
    }
}

pub fn suggest_title(exe_path: &str) -> String {
    let path = Path::new(exe_path);

    let from_product = product_name(path)
        .map(|name| clean_title(&name))
        .filter(|name| is_plausible_product_name(name));

    let from_folder = path.ancestors().skip(1).find_map(|dir| {
        let name = dir.file_name()?.to_string_lossy().into_owned();
        if name.is_empty() || GENERIC_FOLDERS.contains(&name.to_lowercase().as_str()) {
            None
        } else {
            let cleaned = clean_title(&name);
            (!cleaned.is_empty()).then_some(cleaned)
        }
    });

    from_product
        .or(from_folder)
        .or_else(|| {
            path.file_stem()
                .map(|stem| clean_title(&stem.to_string_lossy()))
        })
        .filter(|title| !title.is_empty())
        .unwrap_or_else(|| "Untitled game".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleans_folder_names() {
        assert_eq!(clean_title("my_awesome.game-v1.2.3"), "My Awesome Game");
        assert_eq!(clean_title("Hades_II"), "Hades II");
        assert_eq!(clean_title("The-Witcher-3"), "The Witcher 3");
    }

    #[test]
    fn skips_generic_folder_names_when_suggesting() {
        let title = suggest_title(r"C:\Games\Hades\bin\win64\Hades.exe");
        assert_eq!(title, "Hades");
    }

    #[test]
    fn version_words_are_not_treated_as_titles() {
        assert!(!looks_like_version("2077"));
        assert!(looks_like_version("v1.2"));
        assert!(looks_like_version("1.0.3"));
    }
}
