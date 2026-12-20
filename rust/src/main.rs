use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;

use clap::{Parser, Subcommand};

use dsh_archive_rs::bench;
use dsh_archive_rs::core::demo::seed_demo_dsh_home;
use dsh_archive_rs::core::store::{default_dsh_home, ArchiveStore};
use dsh_archive_rs::server::{build_router, AppState};

#[derive(Parser)]
#[command(
    name = "dsh-archive",
    version,
    about = "DSH Personal Archive — Ultra-fast, low-memory Rust rewrite with modern embedded Web UI"
)]
struct Cli {
    /// Override DSH_HOME directory (defaults to $DSH_HOME or ~/.dsh)
    #[arg(long, global = true)]
    dsh_home: Option<PathBuf>,

    #[command(subcommand)]
    command: Option<Commands>,
}

#[derive(Subcommand)]
enum Commands {
    /// Start the embedded Web UI & API server
    Serve {
        #[arg(long, default_value = "127.0.0.1")]
        host: String,
        #[arg(long, default_value_t = 3789)]
        port: u16,
        /// Seed and launch with a rich demo workspace dataset
        #[arg(long)]
        demo: bool,
    },
    /// Run instant parallel full-text search across sessions
    Search {
        query: String,
        #[arg(long)]
        archived_only: bool,
    },
    /// Export a session to PKM Markdown with YAML Frontmatter
    Export {
        session_id: String,
        #[arg(short, long)]
        out: Option<PathBuf>,
    },
    /// Move a session to another workspace (streaming first-line / first-frame zstd rewrite)
    Move {
        session_id: String,
        #[arg(long)]
        to: String,
    },
    /// Diagnose (and optionally clean) orphan subagents and missing caches
    Diagnose {
        #[arg(long)]
        clean_orphans: bool,
    },
    /// Run built-in speed & memory benchmarks
    Bench,
}

#[tokio::main]
async fn main() {
    let cli = Cli::parse();
    match cli.command.unwrap_or(Commands::Serve {
        host: "127.0.0.1".to_string(),
        port: 3789,
        demo: false,
    }) {
        Commands::Serve { host, port, demo } => {
            let (home, is_demo) = if demo {
                let dir = cli
                    .dsh_home
                    .unwrap_or_else(|| std::env::temp_dir().join("dsh-archive-rs-demo"));
                if !dir.join("sessions").exists() {
                    if let Err(e) = seed_demo_dsh_home(&dir) {
                        eprintln!("Failed to seed demo workspace: {e}");
                        std::process::exit(1);
                    }
                }
                (dir, true)
            } else {
                (cli.dsh_home.unwrap_or_else(default_dsh_home), false)
            };

            let store = ArchiveStore::open(home.clone(), is_demo);
            let metrics = store.metrics();
            let app = build_router(Arc::new(AppState { store }));
            let addr: SocketAddr = format!("{host}:{port}").parse().expect("valid host:port");
            let listener = tokio::net::TcpListener::bind(addr)
                .await
                .expect("bind tcp listener");
            println!(
                "⚡ DSH Personal Archive (Rust v{}) running at http://{}",
                metrics.version, addr
            );
            println!(
                "   DSH_HOME: {} | Sessions: {} ({} archived) | RSS: {:.2} MB{}",
                home.display(),
                metrics.total_sessions,
                metrics.archived_sessions,
                metrics.rss_bytes as f64 / (1024.0 * 1024.0),
                if is_demo { " [DEMO]" } else { "" }
            );
            axum::serve(listener, app)
                .with_graceful_shutdown(shutdown_signal())
                .await
                .expect("axum serve");
        }
        Commands::Search {
            query,
            archived_only,
        } => {
            let store = ArchiveStore::open(cli.dsh_home.unwrap_or_else(default_dsh_home), false);
            let sessions = store.list_sessions();
            let ids: Vec<String> = sessions
                .into_iter()
                .filter(|s| !archived_only || s.archived)
                .map(|s| s.id)
                .collect();
            let res = store.search_content(&ids, &query);
            println!("{}", serde_json::to_string_pretty(&res).unwrap());
        }
        Commands::Export { session_id, out } => {
            let store = ArchiveStore::open(cli.dsh_home.unwrap_or_else(default_dsh_home), false);
            match store.export_markdown(&session_id) {
                Ok(exp) => {
                    if let Some(path) = out {
                        std::fs::write(&path, &exp.markdown).expect("write markdown");
                        println!("Exported {} ({} messages) -> {}", exp.filename, exp.message_count, path.display());
                    } else {
                        print!("{}", exp.markdown);
                    }
                }
                Err(e) => {
                    eprintln!("Error: {e}");
                    std::process::exit(1);
                }
            }
        }
        Commands::Move { session_id, to } => {
            let store = ArchiveStore::open(cli.dsh_home.unwrap_or_else(default_dsh_home), false);
            match store.move_session_to_workspace(&session_id, &to) {
                Ok(res) => println!("{}", serde_json::to_string_pretty(&res).unwrap()),
                Err(e) => {
                    eprintln!("Error: {e}");
                    std::process::exit(1);
                }
            }
        }
        Commands::Diagnose { clean_orphans } => {
            let store = ArchiveStore::open(cli.dsh_home.unwrap_or_else(default_dsh_home), false);
            let orphans = store.diagnose_orphan_subagents();
            let caches = store.diagnose_session_caches();
            if clean_orphans && orphans.count > 0 {
                let cleaned = store.clean_orphan_subagents(None);
                println!(
                    "{}",
                    serde_json::to_string_pretty(&serde_json::json!({
                        "orphansBefore": orphans,
                        "cleanResult": cleaned,
                        "cacheDiagnosis": caches,
                    }))
                    .unwrap()
                );
            } else {
                println!(
                    "{}",
                    serde_json::to_string_pretty(&serde_json::json!({
                        "orphans": orphans,
                        "cacheDiagnosis": caches,
                    }))
                    .unwrap()
                );
            }
        }
        Commands::Bench => {
            bench::run_all_benchmarks();
        }
    }
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
}
