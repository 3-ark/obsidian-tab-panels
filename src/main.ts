import { App, CachedMetadata, Plugin, TFile } from 'obsidian';
import { DEFAULT_SETTINGS, TabPanelsSettings, TabPanelsTab } from './settings-tab';
import { TabPanelsBuilder } from './tab-panels';
import { updateCacheFromDb, updateCacheFromFile, updateCacheOnFileRename, updateCacheOnFileDelete } from './utility/cache';
import * as localforage from 'localforage';

interface AppWithId extends App {
	appId?: string;
}

interface RawTabPanelsSettings extends Partial<TabPanelsSettings> {
	hideNoTabWarning?: boolean;
}

export default class TabPanelsPlugin extends Plugin {
	settings: TabPanelsSettings = DEFAULT_SETTINGS;
	tabPanelBuilder!: TabPanelsBuilder;

	isCacheLoaded = false;

	async onload() {
		this.isCacheLoaded = false;
		await this.loadSettings();

		this.tabPanelBuilder = new TabPanelsBuilder(this);
		this.registerMarkdownCodeBlockProcessor(
			this.settings.codeblockKeyword, 
			async (src, el, ctx)=> this.tabPanelBuilder.create(src, el, ctx)
		);

		// Caching
		if (this.settings.enableCaching) {
			// AppId is a unique id for each vault. Undocumented but plugins like Dataview and OmniSearch use it as an identifier for the database, separating each vault.
			// NOTE: It's only available on Desktop (Not sure)
			const id = (this.app as AppWithId).appId || "shared";
			// Setup db
			localforage.config({
				name: `tab-panels/cache/${id}`
			})

			this.app.workspace.onLayoutReady(() => {
				void this.loadCacheFromDb();
			});
			this.registerEvent(
				this.app.metadataCache.on("changed", (file, data, cache) => {
					void this.onMetadataCacheChanged(file, data, cache);
				})
			);

			this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
				void updateCacheOnFileRename(file, oldPath);
			}));
			this.registerEvent(this.app.vault.on("delete", (file) => {
				void updateCacheOnFileDelete(file);
			}));
			
			// Debug caching 
			// this.app.metadataCache.on("changed", this.debug_outputMetadataCacheHandler);
		}

		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new TabPanelsTab(this.app, this));
	}

	async loadSettings() {
		const rawSetting = (await this.loadData()) as RawTabPanelsSettings | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, rawSetting);
		
		// ===== Handle upgrading settings =====
		// Switch hideNoTabWarning to showNoTabWarning to make it clearer. Changed in 1.1.0
		if (rawSetting?.hideNoTabWarning) {
			this.settings.showNoTabWarning = !rawSetting.hideNoTabWarning
		}

		await this.saveSettings();
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	async loadCacheFromDb() {
		await updateCacheFromDb(this.app.metadataCache, this.app);
		this.isCacheLoaded = true;
	}

	async onMetadataCacheChanged(file: TFile, data: string, cache: CachedMetadata) {
		if (!this.isCacheLoaded)
			return;

		await updateCacheFromFile(this, file, data, cache);
	}

	// debug_outputMetadataCache(file: TFile, data: string, cache: CachedMetadata) {
	// 	console.log("File: ", file.path,
	// 				"Cache:\n", this.app.metadataCache.getCache(file.path), 
	// 				"\nResolved links", this.app.metadataCache.resolvedLinks, 
	// 				"\nUnresolved ", this.app.metadataCache.unresolvedLinks)

	// 	// localforage.iterate((cache, path) => {
	// 	// 	console.log("PATH:", path, "\nCACHE:", cache)
	// 	// })
	// 	// console.log("RAW CACHE: ", JSON.stringify(cache, null, 2))
	// }
}
