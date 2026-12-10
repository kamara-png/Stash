//! Split a command-line string the way Windows would, respecting quotes and
//! backslash escapes. Kept local so no extra dependency is needed.

/// Split arguments, honouring double quotes and `\"` escapes.
pub fn split_args(input: &str) -> Vec<String> {
    let mut result = Vec::new();
    let mut current = String::new();
    let mut in_quotes = false;
    let mut has_token = false;
    let mut backslashes = 0usize;

    for ch in input.chars() {
        match ch {
            '\\' => {
                backslashes += 1;
                has_token = true;
            }
            '"' => {
                // An even number of backslashes before a quote means the quote
                // is a delimiter; an odd number means a literal quote.
                current.extend(std::iter::repeat_n('\\', backslashes / 2));
                if backslashes % 2 == 1 {
                    current.push('"');
                } else {
                    in_quotes = !in_quotes;
                }
                backslashes = 0;
                has_token = true;
            }
            c if c.is_whitespace() && !in_quotes => {
                current.extend(std::iter::repeat_n('\\', backslashes));
                backslashes = 0;
                if has_token {
                    result.push(std::mem::take(&mut current));
                    has_token = false;
                }
            }
            c => {
                current.extend(std::iter::repeat_n('\\', backslashes));
                backslashes = 0;
                current.push(c);
                has_token = true;
            }
        }
    }

    current.extend(std::iter::repeat_n('\\', backslashes));
    if has_token {
        result.push(current);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_plain_and_quoted_arguments() {
        assert_eq!(split_args("--foo --bar"), vec!["--foo", "--bar"]);
        assert_eq!(
            split_args(r#"--path "C:\Program Files\My Game\game.exe" --windowed"#),
            vec![
                "--path",
                r"C:\Program Files\My Game\game.exe",
                "--windowed"
            ]
        );
    }

    #[test]
    fn handles_quotes_inside_arguments_and_empty_input() {
        assert!(split_args("   ").is_empty());
        assert_eq!(split_args(r#"-msg="hello world""#), vec![r"-msg=hello world"]);
        assert_eq!(split_args(r#"a\"b c"#), vec![r#"a"b"#, "c"]);
    }
}
