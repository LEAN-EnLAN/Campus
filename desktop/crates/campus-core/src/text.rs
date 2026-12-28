//! What Campus may open as a note, and so what it may ever write over.
//!
//! Port of `src/lib/vault/text-file.ts`. Two independent questions, because either
//! alone let a PDF be destroyed: does the NAME say it is text, and are the BYTES
//! text. Nothing here guesses an encoding: a lossy read that is saved back is the
//! loss itself.

const TEXT_EXTENSIONS: &[&str] = &[
    "md", "markdown", "mdown", "mkd", "txt", "text", "tex", "bib", "org", "rst", "adoc", "csv",
    "tsv", "json", "jsonl", "yaml", "yml", "toml", "ini", "log", "srt", "vtt", "ics", "html",
    "css", "js", "mjs", "ts", "jsx", "tsx", "py", "c", "h", "cc", "cpp", "hpp", "cs", "java", "kt",
    "go", "rs", "swift", "sql", "sh", "r", "m", "pas", "hs", "pl", "pro", "lua", "php", "rb",
    "asm", "s", "v", "vhd",
];

/// `Unidad 3.PDF` → `pdf`. `Clase 1.5`, `.notas` and `Resumen` have none.
pub fn extension_of(path: &str) -> Option<String> {
    let name = path.rsplit(['/', '\\']).next().unwrap_or(path);
    let (stem, extension) = name.rsplit_once('.')?;
    let is_one = !stem.is_empty()
        && (1..=10).contains(&extension.len())
        && extension.bytes().all(|b| b.is_ascii_alphanumeric())
        && extension.bytes().any(|b| b.is_ascii_alphabetic());
    is_one.then(|| extension.to_ascii_lowercase())
}

/// Does the name allow it to be a note? A name with no extension does.
pub fn is_text_name(path: &str) -> bool {
    extension_of(path).is_none_or(|e| TEXT_EXTENSIONS.contains(&e.as_str()))
}

/// The exact text of these bytes (its BOM included), or `None` if they are not UTF-8 text.
pub fn decode_text(bytes: Vec<u8>) -> Option<String> {
    if bytes.contains(&0) {
        return None;
    }
    String::from_utf8(bytes).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_document_is_never_a_note_by_its_name() {
        for name in [
            "Unidad 3.pdf",
            "Mat/Unidad.PDF",
            "a.docx",
            "a.pptx",
            "a.m4a",
            "a.png",
            "a.md.zip",
            "Mat\\a.pdf",
            "a.unknown",
        ] {
            assert!(!is_text_name(name), "{name}");
        }
    }

    #[test]
    fn notes_code_and_names_without_an_extension_are() {
        for name in [
            "a.md",
            "Mat.pdf/a.TXT",
            "tp.py",
            "Resumen",
            "Clase 1.5",
            ".notas",
            "Parcial 2.",
            "La vida. Y otras",
        ] {
            assert!(is_text_name(name), "{name}");
        }
    }

    #[test]
    fn text_is_exact_or_nothing() {
        assert_eq!(
            decode_text(b"\xef\xbb\xbfhola\r\n".to_vec()).as_deref(),
            Some("\u{feff}hola\r\n")
        );
        assert_eq!(decode_text(b"canci\xf3n".to_vec()), None);
        assert_eq!(decode_text(b"a\0b".to_vec()), None);
        assert_eq!(decode_text(Vec::new()).as_deref(), Some(""));
    }
}
