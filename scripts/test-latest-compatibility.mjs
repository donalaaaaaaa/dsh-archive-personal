// 与全量回归使用同一份依赖清单和夹具，最新档位取自版本矩阵。
process.argv.push("--latest");
await import("./test-version-matrix.mjs");
