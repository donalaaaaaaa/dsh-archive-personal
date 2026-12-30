import assert from "node:assert/strict";
import test from "node:test";
import {
	checkPluginUpdate,
	compareSemver,
	isTrustedReleaseDownloadUrl,
} from "../lib/host/plugin-updater.js";
import {
	DEFAULT_AUTO_CHECK_UPDATES,
	normalizeAutoCheckUpdates,
	normalizeArchiveManagerSettings,
} from "../lib/shared/settings.js";

test("compareSemver orders stable and prerelease versions accurately", () => {
	assert.ok(compareSemver("0.7.0", "0.6.0") > 0);
	assert.ok(compareSemver("v0.7.0", "0.7.0") === 0);
	assert.ok(compareSemver("0.7.0", "0.7.0-rc.1") > 0);
	assert.ok(compareSemver("0.7.0-rc.2", "0.7.0-rc.1") > 0);
	assert.ok(compareSemver("0.4.1", "0.7.0") < 0);
});

test("isTrustedReleaseDownloadUrl enforces GitHub HTTPS allowlist", () => {
	assert.equal(
		isTrustedReleaseDownloadUrl("https://github.com/donalaaaaaaa/dsh-archive-personal/releases/download/v0.7.0/local-dsh-archive-personal-0.7.0.tgz"),
		true,
	);
	assert.equal(
		isTrustedReleaseDownloadUrl("https://objects.githubusercontent.com/github-production-release-asset/123"),
		true,
	);
	assert.equal(
		isTrustedReleaseDownloadUrl("http://github.com/donalaaaaaaa/dsh-archive-personal/releases/download/v0.7.0/a.tgz"),
		false,
	);
	assert.equal(
		isTrustedReleaseDownloadUrl("https://github.com/other/repo/releases/download/v1.0.0/a.tgz"),
		false,
	);
	assert.equal(isTrustedReleaseDownloadUrl("https://evil.example.com/plugin.tgz"), false);
});

test("checkPluginUpdate parses GitHub release metadata and detects updates", async () => {
	const mockFetch = async () => ({
		ok: true,
		status: 200,
		async json() {
			return {
				tag_name: "v0.8.0",
				name: "DSH Personal Archive v0.8.0",
				html_url: "https://github.com/donalaaaaaaa/dsh-archive-personal/releases/tag/v0.8.0",
				body: "Release highlights",
				published_at: "2026-12-21T00:00:00Z",
				assets: [
					{
						name: "local-dsh-archive-personal-0.8.0.tgz",
						browser_download_url: "https://github.com/donalaaaaaaa/dsh-archive-personal/releases/download/v0.8.0/local-dsh-archive-personal-0.8.0.tgz",
						size: 160000,
					},
				],
			};
		},
	});
	const info = await checkPluginUpdate({ currentVersion: "0.7.0", force: true, fetcher: mockFetch });
	assert.equal(info.hasUpdate, true);
	assert.equal(info.latestVersion, "0.8.0");
	assert.equal(info.assetName, "local-dsh-archive-personal-0.8.0.tgz");
});

test("shared/settings normalizes autoCheckUpdates & full settings cleanly", () => {
	assert.equal(DEFAULT_AUTO_CHECK_UPDATES, true);
	assert.equal(normalizeAutoCheckUpdates(undefined), true);
	assert.equal(normalizeAutoCheckUpdates(false), false);
	assert.equal(normalizeAutoCheckUpdates("false"), true);
	assert.deepEqual(
		normalizeArchiveManagerSettings({ entryLocation: "both", sidebarFavoriteStar: "favorites", archiveToolsEnabled: false, autoCheckUpdates: false }),
		{ entryLocation: "both", sidebarFavoriteStar: "favorites", archiveToolsEnabled: false, autoCheckUpdates: false },
	);
});
