//! How many threads a converter CLI runs on — one rule for every CLI.
//!
//! A count given on the command line is honoured up to the machine's logical
//! cores; asking for more prints a warning and runs on the cores there are
//! (oversubscribing only adds memory and switching, and a backend script
//! written on a big machine should still run on a small one). No count, or
//! 0, means the CLI's own automatic default, also held to the core count.

/// Logical cores this process may use (1 when the platform will not say).
pub fn available() -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(1)
}

/// The thread count to run with: `requested` if given and positive, else
/// `auto`, either held to [`available`]. `flag` names the option in the
/// warning printed (on stderr) when a request is lowered.
pub fn resolve(flag: &str, requested: Option<usize>, auto: usize) -> usize {
    let (n, warning) = resolve_with(flag, requested, auto, available());
    if let Some(w) = warning {
        eprintln!("{w}");
    }
    n
}

/// [`resolve`] against a given core count; the warning is returned, not
/// printed.
pub fn resolve_with(
    flag: &str,
    requested: Option<usize>,
    auto: usize,
    cores: usize,
) -> (usize, Option<String>) {
    let cores = cores.max(1);
    match requested.filter(|&n| n > 0) {
        Some(n) if n > cores => (
            cores,
            Some(format!(
                "warning: {flag} {n} is more than this machine's {cores} logical cores — using {cores}"
            )),
        ),
        Some(n) => (n, None),
        None => (auto.clamp(1, cores), None),
    }
}

/// Size rayon's global pool to `threads` (call before any parallel work;
/// a second call is ignored).
#[cfg(feature = "rayon")]
pub fn init_rayon(threads: usize) {
    let _ = rayon::ThreadPoolBuilder::new()
        .num_threads(threads.max(1))
        .build_global();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_request_is_held_to_the_cores() {
        assert_eq!(resolve_with("--threads", Some(4), 2, 8), (4, None));
        let (n, w) = resolve_with("--threads", Some(32), 2, 8);
        assert_eq!(n, 8);
        assert!(w.is_some_and(|w| w.contains("--threads 32") && w.contains("8 logical cores")));
    }

    #[test]
    fn no_request_or_zero_takes_the_default_within_the_cores() {
        assert_eq!(resolve_with("-t", None, 4, 8), (4, None));
        assert_eq!(resolve_with("-t", Some(0), 4, 8), (4, None));
        assert_eq!(resolve_with("-t", None, 16, 8), (8, None));
        assert_eq!(resolve_with("-t", None, 0, 8), (1, None));
        assert_eq!(resolve_with("-t", None, 4, 0), (1, None));
    }
}
