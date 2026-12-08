//! Cutting and sharding the per-root output (`convert::Partition`) on the
//! committed Huldra assembly `convertSamples/nwd/huldra/HDA-ASB-HA.nwd`
//! (10 roots, per-root streamed path): shards together write exactly what
//! one run writes, and roots cut along the BVH keep every element whole.

use std::collections::{BTreeMap, HashMap};

use nwd_core::convert::{convert_stream_partitioned, ConvertOptions, ConvertReport, Partition};

const STATUS: &str = "status_file.json";

fn load(rel: &str) -> Vec<u8> {
    let p = format!(
        "{}/../../../convertSamples/nwd/{rel}",
        env!("CARGO_MANIFEST_DIR")
    );
    std::fs::read(&p).unwrap_or_else(|e| panic!("{p}: {e}"))
}

/// Every file one partitioned run writes, by name, and its report.
fn run(bytes: &[u8], part: Partition) -> (BTreeMap<String, Vec<u8>>, ConvertReport) {
    let mut out = BTreeMap::new();
    let report = convert_stream_partitioned(
        bytes,
        &ConvertOptions::default(),
        &part,
        "HDA-ASB-HA.nwd",
        &mut |name, data| {
            assert!(
                out.insert(name.to_string(), data.to_vec()).is_none(),
                "{name} written twice"
            );
            Ok(())
        },
    )
    .expect("conversion");
    (out, report)
}

/// The status file's model entries, by file name.
fn status_models(files: &BTreeMap<String, Vec<u8>>) -> BTreeMap<String, serde_json::Value> {
    let doc: serde_json::Value = serde_json::from_slice(&files[STATUS]).expect("status json");
    doc["models"]
        .as_array()
        .expect("models")
        .iter()
        .map(|m| (m["file_name"].as_str().unwrap().to_string(), m.clone()))
        .collect()
}

/// Indices each element draws in a merged GLB (`draw_ranges_nodeK` extras).
fn element_indices(glb: &[u8]) -> HashMap<String, u64> {
    let jl = u32::from_le_bytes(glb[12..16].try_into().unwrap()) as usize;
    let doc: serde_json::Value = serde_json::from_slice(&glb[20..20 + jl]).expect("glb json");
    let mut out = HashMap::new();
    for (key, ranges) in doc["scenes"][0]["extras"].as_object().expect("extras") {
        if !key.starts_with("draw_ranges_node") {
            continue;
        }
        for (id, r) in ranges.as_object().expect("ranges") {
            *out.entry(id.clone()).or_insert(0) += r[1].as_u64().expect("count");
        }
    }
    out
}

#[test]
fn shards_together_write_the_unsharded_output() {
    let bytes = load("huldra/HDA-ASB-HA.nwd");
    let (whole, whole_report) = run(&bytes, Partition::default());
    let whole_models = status_models(&whole);
    assert_eq!(whole_models.len(), 10);

    let shards = 3;
    let mut union: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let mut models: BTreeMap<String, serde_json::Value> = BTreeMap::new();
    let mut triangles = 0;
    for k in 0..shards {
        let (files, report) = run(&bytes, Partition::new(0, k, shards));
        let own = status_models(&files);
        assert!(!own.is_empty(), "shard {k} got no model");
        models.extend(own);
        triangles += report.triangles;
        for (name, data) in files {
            if name != STATUS {
                assert!(
                    union.insert(name.clone(), data).is_none(),
                    "{name} in two shards"
                );
            }
        }
    }
    let whole_files: BTreeMap<String, Vec<u8>> =
        whole.into_iter().filter(|(n, _)| n != STATUS).collect();
    assert_eq!(
        union, whole_files,
        "the shards' files differ from one run's"
    );
    assert_eq!(models, whole_models);
    assert_eq!(triangles, whole_report.triangles);
}

#[test]
fn cut_roots_keep_every_element_whole() {
    let bytes = load("huldra/HDA-ASB-HA.nwd");
    let (whole, whole_report) = run(&bytes, Partition::default());
    let (cut, cut_report) = run(&bytes, Partition::new(20_000, 0, 1));
    assert_eq!(cut_report.triangles, whole_report.triangles);
    assert_eq!(cut_report.placed, whole_report.placed);
    let n_whole = whole.len() - 1;
    let n_cut = cut.len() - 1;
    assert!(
        n_cut > n_whole,
        "a 20k budget must cut some root ({n_cut} models)"
    );
    assert!(cut.contains_key(STATUS));

    // per element, the indices it draws — summed over the models
    let per_element = |files: &BTreeMap<String, Vec<u8>>, whole_only: bool| {
        let mut all: HashMap<String, u64> = HashMap::new();
        for (name, glb) in files.iter().filter(|(n, _)| *n != STATUS) {
            for (id, n) in element_indices(glb) {
                let prev = all.insert(id.clone(), n);
                assert!(
                    !whole_only || prev.is_none(),
                    "element {id} is in two models (again in {name})"
                );
            }
        }
        all
    };
    assert_eq!(per_element(&cut, true), per_element(&whole, false));
}
