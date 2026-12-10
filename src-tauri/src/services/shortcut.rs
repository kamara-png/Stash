//! Resolve Windows `.lnk` and `.url` shortcuts into launchable game fields.

use std::fs;
use std::path::Path;

use lnk::ShellLink;
use lnk::encoding::WINDOWS_1252;

use crate::error::{AppError, AppResult};
use crate::models::ShortcutInfo;
use crate::services::title::{clean_title, suggest_title};

pub fn resolve(path: &Path) -> AppResult<ShortcutInfo> {
    let extension = path
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or_default()
        .to_lowercase();

    match extension.as_str() {
        "lnk" => {
            let link = ShellLink::open(path, WINDOWS_1252)
                .map_err(|error| AppError::invalid(format!("Could not read shortcut: {error}")))?;
            let data = link.string_data();

            let target = link
                .link_target()
                .or_else(|| data.relative_path().clone())
                .ok_or_else(|| AppError::invalid("This shortcut has no resolvable target"))?;

            let title = data
                .name_string()
                .as_deref()
                .map(clean_title)
                .filter(|name| !name.is_empty())
                .unwrap_or_else(|| suggest_title(&target));

            Ok(ShortcutInfo {
                title,
                launch_type: "exe".to_string(),
                exe_path: Some(target),
                launch_url: None,
                launch_args: data.command_line_arguments().clone(),
                working_dir: data.working_dir().clone(),
            })
        }
        "url" => {
            let contents = fs::read_to_string(path)
                .map_err(|error| AppError::invalid(format!("Could not read .url file: {error}")))?;
            let url = contents
                .lines()
                .find_map(|line| line.trim().strip_prefix("URL="))
                .map(str::trim)
                .filter(|url| !url.is_empty())
                .ok_or_else(|| AppError::invalid("This .url file has no URL= line"))?
                .to_string();

            let name = contents
                .lines()
                .find_map(|line| line.trim().strip_prefix("Name="))
                .map(str::trim)
                .filter(|name| !name.is_empty())
                .map(clean_title);

            let title = name.unwrap_or_else(|| {
                path.file_stem()
                    .map(|stem| clean_title(&stem.to_string_lossy()))
                    .unwrap_or_else(|| "Untitled game".to_string())
            });

            Ok(ShortcutInfo {
                title,
                launch_type: "url".to_string(),
                exe_path: None,
                launch_url: Some(url),
                launch_args: None,
                working_dir: None,
            })
        }
        other => Err(AppError::invalid(format!(
            "Unsupported shortcut type: .{other}"
        ))),
    }
}
