//! From a document to passages, and from words to a ranking. No files, no processes.

use std::collections::HashMap;

/// About a paragraph and a half: enough to answer from, short enough to point at.
const PASSAGE: usize = 900;
/// What one vector stands for. The Mac's model reads sentences, not pages.
const WINDOW: usize = 240;

#[derive(Debug, Clone, PartialEq)]
pub struct Passage {
    pub page: Option<u32>,
    pub heading: Option<String>,
    pub text: String,
    /// One per window of the text, in order. Empty when this Mac cannot make them.
    pub vectors: Vec<Vec<i8>>,
}

fn heading_of(line: &str) -> Option<&str> {
    let hashes = line.bytes().take_while(|b| *b == b'#').count();
    ((1..=6).contains(&hashes) && line[hashes..].starts_with(' '))
        .then(|| line[hashes..].trim().trim_end_matches('#').trim())
}

/// `text` cut so that no piece passes `most` characters, at the end of a sentence if there is one.
fn pieces(text: &str, most: usize) -> Vec<&str> {
    let mut out = Vec::new();
    let mut rest = text.trim();
    while rest.chars().count() > most {
        let limit = rest
            .char_indices()
            .nth(most)
            .map_or(rest.len(), |(at, _)| at);
        let head = &rest[..limit];
        let cut = head
            .rmatch_indices(['.', '?', '!', ';'])
            .map(|(at, mark)| at + mark.len())
            .find(|at| *at > limit / 3 && rest[*at..].starts_with(char::is_whitespace))
            .or_else(|| head.rfind(char::is_whitespace).filter(|at| *at > 0))
            .unwrap_or(limit);
        out.push(rest[..cut].trim());
        rest = rest[cut..].trim_start();
    }
    if !rest.is_empty() {
        out.push(rest);
    }
    out
}

/// What a page or a note says, in passages. A heading starts one and names it.
pub fn passages(text: &str, page: Option<u32>) -> Vec<Passage> {
    let mut out = Vec::new();
    let mut heading: Option<String> = None;
    let mut current = String::new();
    let mut close = |current: &mut String, heading: &Option<String>| {
        let text = std::mem::take(current);
        if text.chars().filter(|c| c.is_alphanumeric()).count() >= 12 {
            out.push(Passage {
                page,
                heading: heading.clone(),
                text,
                vectors: Vec::new(),
            });
        }
    };
    // Properties at the top of a note are the app's, not something the student wrote.
    let body = text
        .strip_prefix("---\n")
        .and_then(|rest| rest.split_once("\n---\n"))
        .map_or(text, |(_, body)| body);
    for line in body.lines().map(str::trim) {
        if let Some(name) = heading_of(line) {
            close(&mut current, &heading);
            heading = Some(name.to_owned()).filter(|n| !n.is_empty());
            continue;
        }
        if line.is_empty() {
            continue;
        }
        for piece in pieces(line, PASSAGE) {
            if !current.is_empty() && current.chars().count() + piece.chars().count() > PASSAGE {
                close(&mut current, &heading);
            }
            if !current.is_empty() {
                current.push('\n');
            }
            current.push_str(piece);
        }
    }
    close(&mut current, &heading);
    out
}

/// Whether a note says at its top that a model wrote it (`autor: IA`), and nobody else.
/// `isByModel` in `src/domain/citations.ts` reads the same.
pub fn by_model(note: &str) -> bool {
    let mut lines = note.trim_start_matches('\u{feff}').lines();
    if lines.next().map(str::trim_end) != Some("---") {
        return false;
    }
    let top: Vec<&str> = lines
        .by_ref()
        .take_while(|line| line.trim_end() != "---")
        .collect();
    // Properties that nobody closed are text.
    let closed = note.lines().nth(1 + top.len()).is_some();
    let author = |line: &str| {
        let (key, value) = line.split_once(':')?;
        (key.trim_end().eq_ignore_ascii_case("autor")).then(|| value.to_owned())
    };
    let Some((at, first)) = top
        .iter()
        .enumerate()
        .find_map(|(at, line)| Some((at, author(line)?)))
        .filter(|_| closed)
    else {
        return false;
    };
    // Some editors write it as a list, one under the other.
    let below = top[at + 1..]
        .iter()
        .map_while(|line| line.trim_start().strip_prefix("- "));
    let named: Vec<String> = std::iter::once(first.as_str())
        .chain(below)
        .flat_map(|one| one.split(" #").next().unwrap_or("").split(','))
        .map(|one| {
            one.trim_matches(|c: char| c.is_whitespace() || "\"'[]".contains(c))
                .to_lowercase()
        })
        .filter(|one| !one.is_empty())
        .collect();
    !named.is_empty() && named.iter().all(|name| name == "ia")
}

/// The windows of a passage a vector is made for.
pub fn windows(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for piece in text.lines().flat_map(|line| pieces(line, WINDOW)) {
        match out.last_mut() {
            Some(last) if last.chars().count() + piece.chars().count() < WINDOW => {
                last.push(' ');
                last.push_str(piece);
            }
            _ => out.push(piece.to_owned()),
        }
    }
    out
}

fn fold(c: char) -> char {
    match c {
        'á' | 'à' | 'ä' | 'â' => 'a',
        'é' | 'è' | 'ë' | 'ê' => 'e',
        'í' | 'ì' | 'ï' | 'î' => 'i',
        'ó' | 'ò' | 'ö' | 'ô' => 'o',
        'ú' | 'ù' | 'ü' | 'û' => 'u',
        _ => c,
    }
}

/// Words that say nothing about the subject of a question.
const EMPTY: [&str; 66] = [
    "a", "al", "algo", "ante", "asi", "cada", "como", "con", "cual", "cuando", "de", "del",
    "desde", "donde", "e", "el", "ella", "en", "entre", "era", "es", "esa", "ese", "eso", "esta",
    "este", "esto", "fue", "ha", "hace", "hay", "la", "las", "le", "lo", "los", "mas", "me", "mi",
    "muy", "no", "nos", "o", "para", "pero", "por", "porque", "que", "quien", "se", "ser", "si",
    "sin", "sobre", "son", "su", "sus", "te", "tiene", "tu", "un", "una", "uno", "y", "ya", "yo",
];

/// The words of a text as they are looked up: no accents, no capitals, one number and gender.
pub fn terms(text: &str) -> Vec<String> {
    let lower: String = text
        .chars()
        .flat_map(char::to_lowercase)
        .map(fold)
        .collect();
    lower
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty() && !EMPTY.contains(w))
        .map(|w| {
            let long = w.chars().count();
            let w = if long > 5 {
                w.strip_suffix("es").or_else(|| w.strip_suffix('s'))
            } else if long > 3 {
                w.strip_suffix('s')
            } else {
                None
            }
            .unwrap_or(w);
            let w = if w.chars().count() > 4 {
                w.strip_suffix(['a', 'o', 'e']).unwrap_or(w)
            } else {
                w
            };
            w.to_owned()
        })
        .collect()
}

/// BM25 over the passages: position and score, best first, only those with a word in common.
pub fn by_words(docs: &[&HashMap<String, u32>], query: &[String]) -> Vec<(usize, f64)> {
    let count = docs.len() as f64;
    let length = |d: &HashMap<String, u32>| f64::from(d.values().sum::<u32>());
    let average = docs.iter().map(|d| length(d)).sum::<f64>() / count.max(1.0);
    let mut words: Vec<&String> = query.iter().collect();
    words.sort_unstable();
    words.dedup();
    let rare: Vec<(&String, f64)> = words
        .into_iter()
        .map(|w| {
            let with = docs.iter().filter(|d| d.contains_key(w)).count() as f64;
            (w, ((count - with + 0.5) / (with + 0.5)).ln_1p())
        })
        .collect();
    let mut scored: Vec<(usize, f64)> = docs
        .iter()
        .enumerate()
        .filter_map(|(at, doc)| {
            let size = 0.25 + 0.75 * length(doc) / average.max(1.0);
            let score: f64 = rare
                .iter()
                .map(|(w, idf)| {
                    let times = f64::from(doc.get(*w).copied().unwrap_or(0));
                    idf * times * 2.2 / (times + 1.2 * size)
                })
                .sum();
            (score > 0.0).then_some((at, score))
        })
        .collect();
    scored.sort_by(|a, b| b.1.total_cmp(&a.1));
    scored
}

/// Closest in meaning, best first: a passage is as close as its closest window.
pub fn by_meaning(docs: &[&[Vec<i8>]], query: &[i8]) -> Vec<(usize, f64)> {
    let near = |v: &[i8]| -> i64 {
        v.iter()
            .zip(query)
            .map(|(a, b)| i64::from(*a) * i64::from(*b))
            .sum()
    };
    let mut scored: Vec<(usize, f64)> = docs
        .iter()
        .enumerate()
        .filter_map(|(at, windows)| Some((at, windows.iter().map(|v| near(v)).max()? as f64)))
        .collect();
    scored.sort_by(|a, b| b.1.total_cmp(&a.1));
    scored
}

/// Two rankings into one by position: their scores are not comparable, their orders are.
pub fn merge(rankings: &[Vec<(usize, f64)>]) -> Vec<usize> {
    let mut points: HashMap<usize, f64> = HashMap::new();
    for ranking in rankings {
        for (position, (at, _)) in ranking.iter().take(60).enumerate() {
            *points.entry(*at).or_default() += 1.0 / (20.0 + position as f64);
        }
    }
    let mut out: Vec<(usize, f64)> = points.into_iter().collect();
    out.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
    out.into_iter().map(|(at, _)| at).collect()
}

/// The words of one slide of a `.pptx`, a paragraph per line.
pub fn slide_text(xml: &str) -> String {
    let mut out = String::new();
    for paragraph in xml.split("</a:p>") {
        let mut line = String::new();
        for run in paragraph.split("<a:t").skip(1) {
            // `<a:t>` or `<a:t xml:space="preserve">`, and not `<a:tbl>`.
            if !run.starts_with(['>', ' ']) {
                continue;
            }
            if let Some((_, rest)) = run.split_once('>') {
                line.push_str(rest.split("</a:t>").next().unwrap_or(""));
            }
        }
        let line = line
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&apos;", "'")
            .replace("&amp;", "&");
        if !line.trim().is_empty() {
            out.push_str(line.trim());
            out.push('\n');
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The same ones as in `citations.test.ts`.
    #[test]
    fn a_note_says_who_wrote_it() {
        for note in [
            "---\nautor: IA\n\n---\n\n# Ohm",
            "---\nautor: IA\n---\n# Ohm",
            "---\r\nmateria: Física\r\nAutor: \"ia\"\r\n---\r\n",
            "---\nautor: [IA]\n---",
            "---\nautor:\n  - IA\nmateria: Física\n---\n",
            "---\nautor: IA # la guardó Campus\n---\n",
        ] {
            assert!(by_model(note), "{note:?}");
        }
        for note in [
            "# Ohm\n\nautor: IA",
            "---\nmateria: IA\n---\n",
            "---\nautor: Ana\n---\nautor: IA",
            "---\nautor: IA, Ana\n---\n",
            "---\nautor:\n  - IA\n  - Ana\n---\n",
            "---\nautor:\n---\n",
            "---\nautor: IA\n\nUna línea que nadie cerró.",
            "",
        ] {
            assert!(!by_model(note), "{note:?}");
        }
    }

    #[test]
    fn a_heading_starts_a_passage_and_names_it() {
        let found = passages(
            "---\ntipo: apunte\n---\n# Límites\nUna función tiene límite cuando se acerca a un valor.\n\n## Laterales\nPor izquierda y por derecha.",
            None,
        );
        assert_eq!(found.len(), 2);
        assert_eq!(found[0].heading.as_deref(), Some("Límites"));
        assert_eq!(found[1].heading.as_deref(), Some("Laterales"));
        assert!(!found[0].text.contains("tipo"));
    }

    #[test]
    fn long_text_is_cut_at_sentences_and_nothing_is_lost() {
        let text = "El teorema dice que ñandú y acción van juntos. ".repeat(80);
        let found = passages(&text, Some(3));
        assert!(found.len() > 3);
        for p in &found {
            assert!(p.text.chars().count() <= PASSAGE);
            assert!(p.text.ends_with('.'));
            assert_eq!(p.page, Some(3));
        }
        let words = |t: &str| t.split_whitespace().count();
        assert_eq!(
            found.iter().map(|p| words(&p.text)).sum::<usize>(),
            words(&text)
        );
        // One word longer than a passage, with no place to cut.
        assert_eq!(pieces(&"á".repeat(2000), 900).len(), 3);
    }

    #[test]
    fn windows_hold_the_whole_passage() {
        let text = "Una oración corta. Otra oración corta.\n".repeat(12);
        let made = windows(&text);
        assert!(made.iter().all(|w| w.chars().count() <= WINDOW + 1));
        assert_eq!(made.join(" ").matches("Otra").count(), 12);
    }

    #[test]
    fn words_match_without_accents_number_or_gender() {
        assert_eq!(terms("Límites"), terms("limite"));
        assert_eq!(terms("continuas"), terms("continuo"));
        assert_eq!(terms("¿qué es la derivada?").len(), 1);
    }

    #[test]
    fn the_rarer_word_wins() {
        let count = |t: &str| {
            let mut m = HashMap::new();
            for w in terms(t) {
                *m.entry(w).or_insert(0) += 1;
            }
            m
        };
        let docs = [
            count("función función función lineal"),
            count("función continua de Bolzano"),
            count("nada que ver"),
        ];
        let found = by_words(&docs.iter().collect::<Vec<_>>(), &terms("función Bolzano"));
        assert_eq!(found.iter().map(|f| f.0).collect::<Vec<_>>(), vec![1, 0]);
    }

    #[test]
    fn a_passage_first_in_both_rankings_comes_first() {
        let words = vec![(2, 9.0), (0, 1.0)];
        let meaning = vec![(2, 0.9), (1, 0.8), (0, 0.1)];
        assert_eq!(merge(&[words, meaning]), vec![2, 0, 1]);
        assert_eq!(
            by_meaning(&[&[vec![1, 0]], &[vec![0, 1], vec![9, 0]]], &[1, 0])[0].0,
            1
        );
    }

    #[test]
    fn a_slide_gives_its_words() {
        let xml = r#"<a:p><a:r><a:t>Ley de </a:t></a:r><a:r><a:t xml:space="preserve">Ohm</a:t></a:r></a:p><a:tbl></a:tbl><a:p><a:r><a:t>V &lt; I &amp; R</a:t></a:r></a:p>"#;
        assert_eq!(slide_text(xml), "Ley de Ohm\nV < I & R\n");
    }
}
