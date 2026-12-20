import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { MongoModels } from './mongoModels.js';
import type {
  ActivityLogDoc,
  AppSettingsDoc,
  HostUserDoc,
  MarketNewsDoc,
  MarketScenarioDoc,
  NewsImpactDoc,
  PricePointDoc,
  ScheduledEventDoc,
  StockConfigDoc,
  TradingSessionDoc,
} from '../types.js';
import type { InfinityShowDoc } from '../infinityTypes.js';

export type CollectionName =
  | 'hostUsers'
  | 'stocks'
  | 'sessions'
  | 'pricePoints'
  | 'news'
  | 'newsImpacts'
  | 'scenarios'
  | 'scheduledEvents'
  | 'activityLogs'
  | 'settings'
  | 'showStates';

export type CollectionMap = {
  hostUsers: HostUserDoc;
  stocks: StockConfigDoc;
  sessions: TradingSessionDoc;
  pricePoints: PricePointDoc;
  news: MarketNewsDoc;
  newsImpacts: NewsImpactDoc;
  scenarios: MarketScenarioDoc;
  scheduledEvents: ScheduledEventDoc;
  activityLogs: ActivityLogDoc;
  settings: AppSettingsDoc;
  showStates: InfinityShowDoc;
};

interface CollectionStore<T extends { id: string }> {
  findAll(): Promise<T[]>;
  findBy(filter: Partial<T>): Promise<T[]>;
  findOne(filter: Partial<T>): Promise<T | null>;
  findById(id: string): Promise<T | null>;
  upsert(doc: T): Promise<T>;
  insertMany(docs: T[]): Promise<void>;
  updateById(id: string, patch: Partial<T>): Promise<T | null>;
  deleteById(id: string): Promise<boolean>;
  deleteBy(filter: Partial<T>): Promise<number>;
}

function stripMongoMeta<T>(doc: unknown): T {
  const obj = { ...(doc as Record<string, unknown>) };
  delete obj._id;
  delete obj.__v;
  return obj as T;
}

class MongoCollectionStore<T extends { id: string }> implements CollectionStore<T> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor(private model: mongoose.Model<any>) {}

  async findAll(): Promise<T[]> {
    const docs = await this.model.find({}).lean();
    return docs.map((d) => stripMongoMeta<T>(d));
  }

  async findBy(filter: Partial<T>): Promise<T[]> {
    const docs = await this.model.find(filter as Record<string, unknown>).lean();
    return docs.map((d) => stripMongoMeta<T>(d));
  }

  async findOne(filter: Partial<T>): Promise<T | null> {
    const doc = await this.model.findOne(filter as Record<string, unknown>).lean();
    return doc ? stripMongoMeta<T>(doc) : null;
  }

  async findById(id: string): Promise<T | null> {
    const doc = await this.model.findOne({ id }).lean();
    return doc ? stripMongoMeta<T>(doc) : null;
  }

  async upsert(doc: T): Promise<T> {
    await this.model.updateOne({ id: doc.id }, { $set: doc }, { upsert: true });
    return structuredClone(doc);
  }

  async insertMany(docs: T[]): Promise<void> {
    if (!docs.length) return;
    await this.model.insertMany(docs, { ordered: false }).catch(() => undefined);
  }

  async updateById(id: string, patch: Partial<T>): Promise<T | null> {
    const updated = await this.model
      .findOneAndUpdate({ id }, { $set: patch }, { new: true })
      .lean();
    return updated ? stripMongoMeta<T>(updated) : null;
  }

  async deleteById(id: string): Promise<boolean> {
    const res = await this.model.deleteOne({ id });
    return (res.deletedCount ?? 0) > 0;
  }

  async deleteBy(filter: Partial<T>): Promise<number> {
    const res = await this.model.deleteMany(filter as Record<string, unknown>);
    return res.deletedCount ?? 0;
  }
}

class FileCollectionStore<T extends { id: string }> implements CollectionStore<T> {
  private items: T[] = [];
  private filePath: string;
  private writeTimer: NodeJS.Timeout | null = null;
  private dirty = false;

  constructor(dir: string, name: string) {
    this.filePath = path.join(dir, `${name}.json`);
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.items = parsed;
        }
      } catch (err) {
        console.error(`[FileStore] Failed to parse ${this.filePath}, starting empty:`, err);
      }
    }
  }

  private schedulePersist(immediate = false) {
    this.dirty = true;
    if (immediate) {
      if (this.writeTimer) {
        clearTimeout(this.writeTimer);
        this.writeTimer = null;
      }
      this.flushSync();
      return;
    }
    if (!this.writeTimer) {
      this.writeTimer = setTimeout(() => {
        this.writeTimer = null;
        this.flushSync();
      }, 250);
    }
  }

  public flushSync() {
    if (!this.dirty) return;
    this.dirty = false;
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.items), 'utf-8');
    fs.renameSync(tmp, this.filePath);
  }

  private matches(item: T, filter: Partial<T>): boolean {
    for (const [k, v] of Object.entries(filter)) {
      if ((item as Record<string, unknown>)[k] !== v) return false;
    }
    return true;
  }

  async findAll(): Promise<T[]> {
    return structuredClone(this.items);
  }

  async findBy(filter: Partial<T>): Promise<T[]> {
    return structuredClone(this.items.filter((i) => this.matches(i, filter)));
  }

  async findOne(filter: Partial<T>): Promise<T | null> {
    const found = this.items.find((i) => this.matches(i, filter));
    return found ? structuredClone(found) : null;
  }

  async findById(id: string): Promise<T | null> {
    const found = this.items.find((i) => i.id === id);
    return found ? structuredClone(found) : null;
  }

  async upsert(doc: T): Promise<T> {
    const idx = this.items.findIndex((i) => i.id === doc.id);
    const clone = structuredClone(doc);
    if (idx >= 0) {
      this.items[idx] = clone;
    } else {
      this.items.push(clone);
    }
    this.schedulePersist(false);
    return structuredClone(clone);
  }

  async insertMany(docs: T[]): Promise<void> {
    if (!docs.length) return;
    for (const doc of docs) {
      const idx = this.items.findIndex((i) => i.id === doc.id);
      if (idx >= 0) this.items[idx] = structuredClone(doc);
      else this.items.push(structuredClone(doc));
    }
    this.schedulePersist(false);
  }

  async updateById(id: string, patch: Partial<T>): Promise<T | null> {
    const idx = this.items.findIndex((i) => i.id === id);
    if (idx < 0) return null;
    this.items[idx] = { ...this.items[idx], ...structuredClone(patch) };
    this.schedulePersist(false);
    return structuredClone(this.items[idx]);
  }

  async deleteById(id: string): Promise<boolean> {
    const before = this.items.length;
    this.items = this.items.filter((i) => i.id !== id);
    const removed = this.items.length < before;
    if (removed) this.schedulePersist(true);
    return removed;
  }

  async deleteBy(filter: Partial<T>): Promise<number> {
    const before = this.items.length;
    this.items = this.items.filter((i) => !this.matches(i, filter));
    const count = before - this.items.length;
    if (count > 0) this.schedulePersist(true);
    return count;
  }
}

export class Database {
  public backend: 'mongodb' | 'file' = 'file';
  public connectionDetail = '';
  private fileStores: FileCollectionStore<{ id: string }>[] = [];

  public hostUsers!: CollectionStore<HostUserDoc>;
  public stocks!: CollectionStore<StockConfigDoc>;
  public sessions!: CollectionStore<TradingSessionDoc>;
  public pricePoints!: CollectionStore<PricePointDoc>;
  public news!: CollectionStore<MarketNewsDoc>;
  public newsImpacts!: CollectionStore<NewsImpactDoc>;
  public scenarios!: CollectionStore<MarketScenarioDoc>;
  public scheduledEvents!: CollectionStore<ScheduledEventDoc>;
  public activityLogs!: CollectionStore<ActivityLogDoc>;
  public settings!: CollectionStore<AppSettingsDoc>;
  public showStates!: CollectionStore<InfinityShowDoc>;

  async connect(): Promise<void> {
    if (config.mongodbUri) {
      try {
        await mongoose.connect(config.mongodbUri, {
          serverSelectionTimeoutMS: 2500,
          connectTimeoutMS: 2500,
        });
        this.backend = 'mongodb';
        this.connectionDetail = `MongoDB (${config.mongodbUri.replace(/\/\/[^@]+@/, '//***@')})`;
        this.hostUsers = new MongoCollectionStore<HostUserDoc>(MongoModels.hostUsers);
        this.stocks = new MongoCollectionStore<StockConfigDoc>(MongoModels.stocks);
        this.sessions = new MongoCollectionStore<TradingSessionDoc>(MongoModels.sessions);
        this.pricePoints = new MongoCollectionStore<PricePointDoc>(MongoModels.pricePoints);
        this.news = new MongoCollectionStore<MarketNewsDoc>(MongoModels.news);
        this.newsImpacts = new MongoCollectionStore<NewsImpactDoc>(MongoModels.newsImpacts);
        this.scenarios = new MongoCollectionStore<MarketScenarioDoc>(MongoModels.scenarios);
        this.scheduledEvents = new MongoCollectionStore<ScheduledEventDoc>(
          MongoModels.scheduledEvents
        );
        this.activityLogs = new MongoCollectionStore<ActivityLogDoc>(MongoModels.activityLogs);
        this.settings = new MongoCollectionStore<AppSettingsDoc>(MongoModels.settings);
        this.showStates = new MongoCollectionStore<InfinityShowDoc>(MongoModels.showStates);
        console.log(`[DB] Connected to ${this.connectionDetail}`);
        return;
      } catch (err) {
        if (!config.dbFallback) {
          throw err;
        }
        console.warn(
          `[DB] MongoDB unreachable at ${config.mongodbUri}. Falling back to persistent disk store (${config.dataDir}).`
        );
      }
    }

    const dir = path.resolve(process.cwd(), config.dataDir);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.backend = 'file';
    this.connectionDetail = `Persistent local disk store (${dir})`;

    const make = <T extends { id: string }>(name: string) => {
      const store = new FileCollectionStore<T>(dir, name);
      this.fileStores.push(store as unknown as FileCollectionStore<{ id: string }>);
      return store;
    };

    this.hostUsers = make<HostUserDoc>('hostUsers');
    this.stocks = make<StockConfigDoc>('stocks');
    this.sessions = make<TradingSessionDoc>('sessions');
    this.pricePoints = make<PricePointDoc>('pricePoints');
    this.news = make<MarketNewsDoc>('news');
    this.newsImpacts = make<NewsImpactDoc>('newsImpacts');
    this.scenarios = make<MarketScenarioDoc>('scenarios');
    this.scheduledEvents = make<ScheduledEventDoc>('scheduledEvents');
    this.activityLogs = make<ActivityLogDoc>('activityLogs');
    this.settings = make<AppSettingsDoc>('settings');
    this.showStates = make<InfinityShowDoc>('showStates');

    console.log(`[DB] Using ${this.connectionDetail}`);
  }

  flushSync() {
    for (const store of this.fileStores) {
      store.flushSync();
    }
  }
}

export const db = new Database();
