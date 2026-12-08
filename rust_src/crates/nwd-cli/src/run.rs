//! The conversion: the input is read by range (a composite model is never in
//! memory whole), the models are dealt out over `--workers` threads — each
//! one shard of the run, as the browser import's workers are — and every
//! file is written as soon as it is built.

use std::path::{Path, PathBuf};
use std::process::ExitCode;

use nwd_core::convert::{ConvertOptions, ConvertReport, Partition};

use crate::Cli;

/// The status file every shard hands to its sink; the run writes one, merged.
const STATUS_FILE: &str = "status_file.json";

/// Convert `cli.input` into `<dir>/` as the options say. Returns the exit code.
pub(crate) fn run(cli: &Cli, opts: &ConvertOptions) -> ExitCode {
    let threads = cli_threads::resolve("--threads", cli.threads, cli_threads::available());
    cli_threads::init_rayon(threads);
    let input = match FileInput::open(&cli.input) {
        Ok(f) => f,
        Err(e) => {
            eprintln!("failed to read {}: {e}", cli.input.display());
            return ExitCode::FAILURE;
        }
    };
    let dir = cli.output.clone().unwrap_or_else(|| {
        PathBuf::from(format!(
            "{}_{}",
            cli.input.file_stem().unwrap_or_default().to_string_lossy(),
            if cli.tdp { "tdp" } else { "merged" }
        ))
    });
    if let Err(e) = std::fs::create_dir_all(&dir) {
        eprintln!("failed to create {}: {e}", dir.display());
        return ExitCode::FAILURE;
    }
    let source_name = cli
        .input
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default();

    // `--shard K/N` runs one shard of a run spread over processes or
    // machines; `--workers W` runs all W shards here, side by side.
    let shards: Vec<Partition> = match cli.shard {
        Some((k, n)) => vec![Partition::new(cli.split_tris, k, n)],
        None => {
            let w = cli_threads::resolve("--workers", Some(cli.workers), 1) as u32;
            (0..w)
                .map(|k| Partition::new(cli.split_tris, k, w))
                .collect()
        }
    };
    if shards.len() > 1 {
        eprintln!("converting on {} workers", shards.len());
    }
    let job = Job {
        cli,
        opts,
        input: &input,
        dir: &dir,
        source_name: &source_name,
    };
    let results: Vec<Result<(ConvertReport, Option<String>), String>> = std::thread::scope(|s| {
        let job = &job;
        let handles: Vec<_> = shards
            .iter()
            .map(|part| s.spawn(move || job.shard(part)))
            .collect();
        handles
            .into_iter()
            .map(|h| {
                h.join()
                    .unwrap_or_else(|_| Err("a conversion worker panicked".into()))
            })
            .collect()
    });

    let mut reports = Vec::with_capacity(results.len());
    let mut statuses = Vec::with_capacity(results.len());
    for r in results {
        match r {
            Ok((report, status)) => {
                reports.push(report);
                statuses.extend(status);
            }
            Err(e) => {
                eprintln!("{e}");
                return ExitCode::FAILURE;
            }
        }
    }
    if let Some(status) = merge_status(statuses) {
        let path = dir.join(STATUS_FILE);
        if let Err(e) = std::fs::write(&path, &status) {
            eprintln!("failed to write {}: {e}", path.display());
            return ExitCode::FAILURE;
        }
        println!("wrote {} ({} bytes)", path.display(), status.len());
    }
    let report = merge_reports(&reports);
    println!(
        "geometries: {}  fragments: {}  meshes: {}  linked: {}  lines: {}  triangles: {}",
        report.geometries,
        report.fragments,
        report.placed,
        report.linked,
        report.lines,
        report.triangles
    );
    if report.unit_scale != 1.0 {
        println!("units: geometry scaled × {}", report.unit_scale);
    }
    ExitCode::SUCCESS
}

/// What every shard of one run shares.
struct Job<'a> {
    cli: &'a Cli,
    opts: &'a ConvertOptions,
    input: &'a FileInput,
    dir: &'a Path,
    source_name: &'a str,
}

impl Job<'_> {
    /// Convert shard `part`, writing its files; returns its report and the
    /// text of its status file (if it wrote one).
    fn shard(&self, part: &Partition) -> Result<(ConvertReport, Option<String>), String> {
        let mut write_err: Option<String> = None;
        let mut status: Option<String> = None;
        let (tdp, coarse, normals) = (self.cli.tdp, self.cli.coarse, self.cli.include_normals);
        let dir = self.dir;
        let mut sink = |name: &str, data: &[u8]| -> nwd_core::Result<()> {
            if name == STATUS_FILE {
                status = Some(String::from_utf8_lossy(data).into_owned());
                return Ok(());
            }
            let mut outs: Vec<(String, Vec<u8>)> = Vec::new();
            match name.strip_suffix(".glb").filter(|_| tdp) {
                Some(stem) => {
                    let (full, c) = crate::cook_glb(data, normals, coarse).map_err(|e| {
                        write_err = Some(format!("cooking {name} failed: {e}"));
                        nwd_core::Error::Decode(e)
                    })?;
                    outs.push((format!("{stem}.tdp"), full));
                    if let Some(c) = c {
                        outs.push((format!("{stem}.coarse.tdp"), c));
                    }
                }
                None => outs.push((name.to_string(), data.to_vec())),
            }
            for (file, bytes) in outs {
                let path = dir.join(&file);
                std::fs::write(&path, &bytes).map_err(|e| {
                    write_err = Some(format!("failed to write {}: {e}", path.display()));
                    nwd_core::Error::Io(e)
                })?;
                println!("wrote {} ({} bytes)", path.display(), bytes.len());
            }
            Ok(())
        };

        let streamed = nwd_core::convert::convert_streamed_partitioned(
            self.input,
            self.opts,
            part,
            self.source_name,
            &mut sink,
        );
        let report = match streamed {
            Ok(Some(r)) => Ok(r),
            // shard 0 converts this file whole; the others never read it
            Ok(None) if !part.takes_whole_file() => Ok(ConvertReport::empty()),
            Ok(None) => match std::fs::read(&self.cli.input) {
                Ok(bytes) => nwd_core::convert::convert_stream_partitioned(
                    &bytes,
                    self.opts,
                    part,
                    self.source_name,
                    &mut sink,
                ),
                Err(e) => return Err(format!("failed to read {}: {e}", self.cli.input.display())),
            },
            Err(e) => Err(e),
        };
        match report {
            Ok(r) => Ok((r, status)),
            Err(e) => Err(write_err.unwrap_or_else(|| format!("conversion error: {e}"))),
        }
    }
}

/// The run's report from its shards': the file-wide counts (geometry
/// records, fragments) as any shard read them, the output counts summed,
/// the bounding boxes joined.
fn merge_reports(reports: &[ConvertReport]) -> ConvertReport {
    let mut out = ConvertReport::empty();
    for r in reports {
        out.geometries = out.geometries.max(r.geometries);
        out.fragments = out.fragments.max(r.fragments);
        out.placed += r.placed;
        out.linked += r.linked;
        out.lines += r.lines;
        out.triangles += r.triangles;
        for i in 0..3 {
            out.bbox_min[i] = out.bbox_min[i].min(r.bbox_min[i]);
            out.bbox_max[i] = out.bbox_max[i].max(r.bbox_max[i]);
        }
    }
    if let Some(r) = reports.iter().find(|r| r.geometries > 0) {
        out.unit_scale = r.unit_scale;
    }
    out
}

/// One status file from the shards' own: every shard's models, in shard
/// order; each warning and note once; everything else from the first. A
/// single status is returned unchanged. (The browser import merges the same
/// way: `src/lib/nwd2tdp/nwdShards.ts`.)
fn merge_status(statuses: Vec<String>) -> Option<String> {
    use serde_json::{Map, Value};
    if statuses.len() <= 1 {
        return statuses.into_iter().next();
    }
    let docs: Vec<Map<String, Value>> = statuses
        .iter()
        .filter_map(|s| match serde_json::from_str(s) {
            Ok(Value::Object(m)) => Some(m),
            _ => None,
        })
        .collect();
    let Some(first) = docs.first() else {
        return statuses.into_iter().next();
    };
    let list = |doc: &Map<String, Value>, key: &str| -> Vec<Value> {
        match doc.get(key) {
            Some(Value::Array(a)) => a.clone(),
            _ => Vec::new(),
        }
    };
    let union = |key: &str| -> Vec<Value> {
        let mut seen: Vec<Value> = Vec::new();
        for v in docs.iter().flat_map(|d| list(d, key)) {
            if v.is_string() && !seen.contains(&v) {
                seen.push(v);
            }
        }
        seen
    };
    let mut merged = first.clone();
    merged.insert(
        "models".into(),
        Value::Array(docs.iter().flat_map(|d| list(d, "models")).collect()),
    );
    merged.insert("warnings".into(), Value::Array(union("warnings")));
    let notes = union("notes");
    if notes.is_empty() {
        merged.remove("notes");
    } else {
        merged.insert("notes".into(), Value::Array(notes));
    }
    Some(Value::Object(merged).to_string())
}

/// The input file, read by range (positional reads: shared by every worker
/// thread without a lock, never held whole).
struct FileInput {
    file: std::fs::File,
    len: usize,
}

impl FileInput {
    fn open(path: &Path) -> std::io::Result<FileInput> {
        let file = std::fs::File::open(path)?;
        let len = usize::try_from(file.metadata()?.len())
            .map_err(|_| std::io::Error::other("file too large for this platform"))?;
        Ok(FileInput { file, len })
    }

    #[cfg(unix)]
    fn read_exact_at(&self, offset: u64, buf: &mut [u8]) -> std::io::Result<()> {
        use std::os::unix::fs::FileExt;
        self.file.read_exact_at(buf, offset)
    }

    #[cfg(windows)]
    fn read_exact_at(&self, mut offset: u64, mut buf: &mut [u8]) -> std::io::Result<()> {
        use std::os::windows::fs::FileExt;
        while !buf.is_empty() {
            match self.file.seek_read(buf, offset)? {
                0 => return Err(std::io::ErrorKind::UnexpectedEof.into()),
                n => {
                    buf = &mut buf[n..];
                    offset += n as u64;
                }
            }
        }
        Ok(())
    }
}

impl nwd_core::ReadAt for FileInput {
    fn len(&self) -> usize {
        self.len
    }

    /// The container cannot carry a read error (see `nwd_core::ReadAt`): a
    /// file that changes or vanishes mid-run stops the conversion here.
    fn read_at(&self, offset: usize, buf: &mut [u8]) {
        if let Err(e) = self.read_exact_at(offset as u64, buf) {
            panic!("reading the input at byte {offset}: {e}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn status(models: &[&str], warnings: &[&str], notes: Option<&[&str]>) -> String {
        let mut v = serde_json::json!({
            "header": {"date": "d"},
            "models": models.iter().map(|m| serde_json::json!({"file_name": m})).collect::<Vec<_>>(),
            "warnings": warnings,
        });
        if let Some(n) = notes {
            v["notes"] = serde_json::json!(n);
        }
        v.to_string()
    }

    #[test]
    fn status_files_merge_in_shard_order_with_each_message_once() {
        let merged = merge_status(vec![
            status(&["a.tdp", "c.tdp"], &["w1"], Some(&["feet"])),
            status(&["b.tdp"], &["w1", "w2"], Some(&["feet"])),
        ])
        .unwrap();
        let v: serde_json::Value = serde_json::from_str(&merged).unwrap();
        let names: Vec<&str> = v["models"]
            .as_array()
            .unwrap()
            .iter()
            .map(|m| m["file_name"].as_str().unwrap())
            .collect();
        assert_eq!(names, ["a.tdp", "c.tdp", "b.tdp"]);
        assert_eq!(v["warnings"], serde_json::json!(["w1", "w2"]));
        assert_eq!(v["notes"], serde_json::json!(["feet"]));
        assert_eq!(v["header"]["date"], "d");
    }

    #[test]
    fn one_status_is_kept_as_written() {
        let one = status(&["a.tdp"], &[], None);
        assert_eq!(merge_status(vec![one.clone()]), Some(one));
        assert_eq!(merge_status(Vec::new()), None);
    }

    #[test]
    fn reports_sum_their_outputs_and_keep_file_wide_counts() {
        let mut a = ConvertReport::empty();
        a.geometries = 10;
        a.fragments = 20;
        a.triangles = 5;
        a.placed = 2;
        a.bbox_min = [0.0; 3];
        a.bbox_max = [1.0; 3];
        a.unit_scale = 0.3048;
        let mut b = a.clone();
        b.triangles = 7;
        b.bbox_max = [2.0, 0.5, 1.0];
        let r = merge_reports(&[ConvertReport::empty(), a, b]);
        assert_eq!(
            (r.geometries, r.fragments, r.triangles, r.placed),
            (10, 20, 12, 4)
        );
        assert_eq!(r.bbox_max, [2.0, 1.0, 1.0]);
        assert_eq!(r.unit_scale, 0.3048);
    }
}
