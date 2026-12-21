import { type Client, createClient } from './generated/client/index.js';
import {
  Accounts, Activity, AiPhotos, Catalogs, Conversations, Customers, Favorites, Files, Items, Me, Notifications, Orders, SavedFilters,
  Webhooks,
} from './generated/sdk.gen.js';
import type {
  ListCatalogBrandsData, ListCatalogCategoriesData, ListCatalogColorsData, ListCatalogConditionsData, ListCatalogMaterialsData,
  ListCatalogPackageSizesData, ListCatalogSizesData,
  CreateItemData, DropItemPriceData, FileUploadRequest, ListAccountsData, ListConversationMessagesData, ListConversationsData, ListCustomersData, ListFavoritesData, ListItemFavoritesData, ListItemsData,
  ListLabelsToShipData, ListOrdersData, PublishItemData, RepublishItemData, SendMessageData, SendOfferData, UpdateItemData,
  CreateWebhookEndpointData, ListWebhookDeliveriesData, ListWebhookEventsData, RecoverWebhookDeliveriesData,
  RotateWebhookSecretData, UpdateWebhookEndpointData,
  AnalyzeItemData, AnswerOfferData, ApplyPurchasePricesData, CancelItemActionData, CancelSubscriptionData, ClosetPromotionAutoRequest,
  ConversationAiRequest, CreateAiPhotoData, CreateItemFromPhotosData, CreateSavedFilterData, FileImportRequest, ListActivityData,
  ListAiPhotosData, ListAiRepublicationBackgroundsData, ListItemHistoryData, ListSavedFiltersData,
  PauseSubscriptionData, RequestShippingExtensionData, SimulateItemPriceEstimationData, SimulatePurchasePricesData,
  UpdateAiAnalysisSettingsData, UpdateGoalsData, UpdateItemListingsData, UpdateLabelSettingsData, UpdateMeData,
  UpdateNotificationSettingsData, UpdatePlatformListingData, UpdateSavedFilterData,
} from './generated/types.gen.js';
import { ConnectionError, errorOf } from './errors.js';
import { retryingFetch, type RetryPolicy } from './fetch.js';
import { paginate } from './pagination.js';

export * from './errors.js';
export { IDEMPOTENCY_KEY_HEADER, type RetryPolicy } from './fetch.js';
export { paginate, type Page } from './pagination.js';
export type * from './generated/types.gen.js';

/** The version of this SDK. */
export const VERSION = '1.2.0';

/** The production address of the API. */
export const DEFAULT_BASE_URL = 'https://api.controlresell.com';

/** The environment variable read when no API key is given. */
export const API_KEY_VARIABLE = 'CONTROLRESELL_API_KEY';

export interface ControlResellOptions {
  /** The API key; absent, the `CONTROLRESELL_API_KEY` environment variable. */
  apiKey?: string;
  /** The API's address. */
  baseUrl?: string;
  /** How calls are retried. */
  retry?: RetryPolicy;
  /** The `fetch` to call (the global one by default). */
  fetch?: typeof fetch;
}

type Query<T extends { query?: unknown }> = NonNullable<T['query']>;

/** The options of a write: the `Idempotency-Key` to use (a random one by default, kept across the retries). */
export interface WriteOptions {
  idempotencyKey?: string;
}

const idempotency = (options?: WriteOptions) => ({
  'Idempotency-Key': options?.idempotencyKey ?? globalThis.crypto.randomUUID(),
});

/**
 * A client of the ControlResell public API, for one API key.
 *
 * ```ts
 * const client = new ControlResell({ apiKey: 'cr_live_...' });
 * const me = await client.me.getMe();
 * for await (const item of client.items.listAll({ sold: false })) console.log(item.name);
 * ```
 *
 * Calls are retried on a rate limit (after `Retry-After`), on a gateway or availability error (502, 503, 504) and on a
 * network error; a `POST` always carries the same `Idempotency-Key` across its retries. Any other error is thrown as a
 * {@link ControlResellError}. The client holds no global state: create one per API key.
 */
export class ControlResell {
  /** The underlying generated client, configured with the retries and the key. */
  readonly client: Client;
  private readonly send: (request: Request) => Promise<Response>;

  constructor(options: ControlResellOptions = {}) {
    const apiKey = options.apiKey ?? environmentVariable(API_KEY_VARIABLE);
    if (!apiKey) throw new Error(`No API key: pass apiKey or set ${API_KEY_VARIABLE}.`);
    this.send = retryingFetch(options.fetch ?? globalThis.fetch, options.retry);
    this.client = createClient({
      baseUrl: options.baseUrl ?? DEFAULT_BASE_URL,
      auth: () => apiKey,
      headers: { 'User-Agent': `controlresell-typescript/${VERSION}` },
      fetch: this.send as typeof fetch,
    });
  }

  /** The seller the API key acts for. */
  readonly me = {
    getMe: () => this.call(Me.getMe({ client: this.client })),
    /** Updates the given fields of the seller's profile (a JSON merge patch). */
    updateMe: (body: UpdateMeData['body']) => this.call(Me.updateMe({ client: this.client, body })),
    /** The seller's ControlResell subscription. */
    getSubscription: () => this.call(Me.getSubscription({ client: this.client })),
    /** Cancels the subscription at the end of the period. */
    cancelSubscription: (body: CancelSubscriptionData['body']) =>
      this.call(Me.cancelSubscription({ client: this.client, body })),
    /** Takes back a cancellation. */
    undoSubscriptionCancellation: () => this.call(Me.undoSubscriptionCancellation({ client: this.client })),
    /** Pauses the subscription. */
    pauseSubscription: (body: PauseSubscriptionData['body']) =>
      this.call(Me.pauseSubscription({ client: this.client, body })),
    /** Resumes a paused subscription. */
    resumeSubscription: () => this.call(Me.resumeSubscription({ client: this.client })),
    /** The seller's goals. */
    getGoals: () => this.call(Me.getGoals({ client: this.client })),
    /** Updates the given goals (a JSON merge patch). */
    updateGoals: (body: UpdateGoalsData['body']) => this.call(Me.updateGoals({ client: this.client, body })),
  };

  /** The seller's notification settings. */
  readonly notifications = {
    getNotificationSettings: () => this.call(Notifications.getNotificationSettings({ client: this.client })),
    /** Changes the given settings (a JSON merge patch: what is left out is kept). */
    updateNotificationSettings: (body: UpdateNotificationSettingsData['body']) =>
      this.call(Notifications.updateNotificationSettings({ client: this.client, body })),
  };

  /** The seller's activity feed, most recent first. */
  readonly activity = {
    listActivity: (query?: Query<ListActivityData>) => this.call(Activity.listActivity({ client: this.client, query })),
    listAll: (query?: Omit<Query<ListActivityData>, 'cursor'>) =>
      paginate((cursor) => this.activity.listActivity({ ...query, cursor })),
  };

  /** The seller's saved filters. */
  readonly savedFilters = {
    listSavedFilters: (query?: Query<ListSavedFiltersData>) =>
      this.call(SavedFilters.listSavedFilters({ client: this.client, query })),
    createSavedFilter: (body: CreateSavedFilterData['body'], options?: WriteOptions) =>
      this.call(SavedFilters.createSavedFilter({ client: this.client, body, headers: idempotency(options) })),
    updateSavedFilter: (id: string, body: UpdateSavedFilterData['body']) =>
      this.call(SavedFilters.updateSavedFilter({ client: this.client, path: { id }, body })),
    deleteSavedFilter: (id: string) =>
      this.callEmpty(SavedFilters.deleteSavedFilter({ client: this.client, path: { id } })),
    listAll: (query?: Omit<Query<ListSavedFiltersData>, 'cursor'>) =>
      paginate((cursor) => this.savedFilters.listSavedFilters({ ...query, cursor })),
  };

  /** The AI photos of the seller's items: the offer, the generated photos to keep or discard, the republication backgrounds. */
  readonly aiPhotos = {
    getAiPhotoOffer: () => this.call(AiPhotos.getAiPhotoOffer({ client: this.client })),
    /** Starts the generation of an AI photo. */
    createAiPhoto: (body: CreateAiPhotoData['body'], options?: WriteOptions) =>
      this.call(AiPhotos.createAiPhoto({ client: this.client, body, headers: idempotency(options) })),
    /** The AI photos of an item (`itemId` is required). */
    listAiPhotos: (query: Query<ListAiPhotosData>) => this.call(AiPhotos.listAiPhotos({ client: this.client, query })),
    getAiPhoto: (id: string) => this.call(AiPhotos.getAiPhoto({ client: this.client, path: { id } })),
    keepAiPhoto: (id: string, options?: WriteOptions) =>
      this.call(AiPhotos.keepAiPhoto({ client: this.client, path: { id }, headers: idempotency(options) })),
    discardAiPhoto: (id: string, options?: WriteOptions) =>
      this.call(AiPhotos.discardAiPhoto({ client: this.client, path: { id }, headers: idempotency(options) })),
    listAiRepublicationBackgrounds: (query?: Query<ListAiRepublicationBackgroundsData>) =>
      this.call(AiPhotos.listAiRepublicationBackgrounds({ client: this.client, query })),
    listAll: (query: Omit<Query<ListAiPhotosData>, 'cursor'>) =>
      paginate((cursor) => this.aiPhotos.listAiPhotos({ ...query, cursor })),
    listAllRepublicationBackgrounds: (query?: Omit<Query<ListAiRepublicationBackgroundsData>, 'cursor'>) =>
      paginate((cursor) => this.aiPhotos.listAiRepublicationBackgrounds({ ...query, cursor })),
  };

  /** The seller's marketplace accounts. */
  readonly accounts = {
    listAccounts: (query?: Query<ListAccountsData>) => this.call(Accounts.listAccounts({ client: this.client, query })),
    getAccount: (id: string) => this.call(Accounts.getAccount({ client: this.client, path: { id } })),
    /** Deletes a marketplace account from ControlResell (irreversible); `name` is the account's name, letter for letter. */
    deleteAccount: (id: string, name: string) =>
      this.callEmpty(Accounts.deleteAccount({ client: this.client, path: { id }, query: { name } })),
    /** Releases the lock held on an account. */
    unlockAccount: (id: string) => this.callEmpty(Accounts.unlockAccount({ client: this.client, path: { id } })),
    /** Lifts the restriction ControlResell put on an account. */
    liftAccountRestriction: (id: string) =>
      this.callEmpty(Accounts.liftAccountRestriction({ client: this.client, path: { id } })),
    getClosetPromotion: (id: string) => this.call(Accounts.getClosetPromotion({ client: this.client, path: { id } })),
    setClosetPromotionAuto: (id: string, body: ClosetPromotionAutoRequest) =>
      this.call(Accounts.setClosetPromotionAuto({ client: this.client, path: { id }, body })),
    listAll: (query?: Omit<Query<ListAccountsData>, 'cursor'>) =>
      paginate((cursor) => this.accounts.listAccounts({ ...query, cursor })),
  };

  /** The items of the seller's stock. */
  readonly items = {
    listItems: (query?: Query<ListItemsData>) => this.call(Items.listItems({ client: this.client, query })),
    getItem: (id: number) => this.call(Items.getItem({ client: this.client, path: { id } })),
    listItemListings: (id: number) => this.call(Items.listItemListings({ client: this.client, path: { id } })),
    /** Creates an item in the stock (an `Idempotency-Key` is sent, and kept across the retries). */
    createItem: (body: CreateItemData['body'], options?: WriteOptions) =>
      this.call(Items.createItem({ client: this.client, body, headers: idempotency(options) })),
    /** Updates the given fields of an item (a `PATCH`: the fields left out are kept). */
    updateItem: (id: number, body: UpdateItemData['body']) =>
      this.call(Items.updateItem({ client: this.client, path: { id }, body })),
    /** Deletes an item of the stock; an item still online is refused (`409 item_still_listed`). */
    deleteItem: (id: number) => this.callEmpty(Items.deleteItem({ client: this.client, path: { id } })),
    /** Schedules the publication of an item on the given accounts. */
    publishItem: (id: number, body: PublishItemData['body'], options?: WriteOptions) =>
      this.call(Items.publishItem({ client: this.client, path: { id }, body, headers: idempotency(options) })),
    /** Schedules a price drop of the item's listings. */
    dropItemPrice: (id: number, body: DropItemPriceData['body'], options?: WriteOptions) =>
      this.call(Items.dropItemPrice({ client: this.client, path: { id }, body, headers: idempotency(options) })),
    /** Schedules the republication of an item. */
    republishItem: (id: number, body: RepublishItemData['body'] = {}, options?: WriteOptions) =>
      this.call(Items.republishItem({ client: this.client, path: { id }, body, headers: idempotency(options) })),
    listAll: (query?: Omit<Query<ListItemsData>, 'cursor'>) =>
      paginate((cursor) => this.items.listItems({ ...query, cursor })),
    /** Removes one listing of an item from its marketplace (scheduled). */
    deleteItemListing: (id: number, listingId: string) =>
      this.call(Items.deleteItemListing({ client: this.client, path: { id, listingId } })),
    /** The history of an item, one page at a time. */
    listItemHistory: (id: number, query?: Query<ListItemHistoryData>) =>
      this.call(Items.listItemHistory({ client: this.client, path: { id }, query })),
    listAllItemHistory: (id: number, query?: Omit<Query<ListItemHistoryData>, 'cursor'>) =>
      paginate((cursor) => this.items.listItemHistory(id, { ...query, cursor })),
    getItemPriceEstimation: (id: number) => this.call(Items.getItemPriceEstimation({ client: this.client, path: { id } })),
    simulateItemPriceEstimation: (id: number, body: SimulateItemPriceEstimationData['body']) =>
      this.call(Items.simulateItemPriceEstimation({ client: this.client, path: { id }, body })),
    /** Schedules the update of the item's listings from the item. */
    updateItemListings: (id: number, body?: UpdateItemListingsData['body'], options?: WriteOptions) =>
      this.call(Items.updateItemListings({ client: this.client, path: { id }, body, headers: idempotency(options) })),
    /** Cancels a scheduled action of the item. */
    cancelItemAction: (id: number, body: CancelItemActionData['body'], options?: WriteOptions) =>
      this.call(Items.cancelItemAction({ client: this.client, path: { id }, body, headers: idempotency(options) })),
    /** Updates the given fields of the item's listing on one platform (a JSON merge patch). */
    updatePlatformListing: (id: number, platform: string, body: UpdatePlatformListingData['body']) =>
      this.call(Items.updatePlatformListing({ client: this.client, path: { id, platform }, body })),
    /** Starts the AI analysis of an item. */
    analyzeItem: (id: number, body?: AnalyzeItemData['body'], options?: WriteOptions) =>
      this.call(Items.analyzeItem({ client: this.client, path: { id }, body, headers: idempotency(options) })),
    getItemAnalysis: (id: number) => this.call(Items.getItemAnalysis({ client: this.client, path: { id } })),
    getAiAnalysisSettings: () => this.call(Items.getAiAnalysisSettings({ client: this.client })),
    updateAiAnalysisSettings: (body: UpdateAiAnalysisSettingsData['body']) =>
      this.call(Items.updateAiAnalysisSettings({ client: this.client, body })),
    simulatePurchasePrices: (body: SimulatePurchasePricesData['body']) =>
      this.call(Items.simulatePurchasePrices({ client: this.client, body })),
    applyPurchasePrices: (body: ApplyPurchasePricesData['body'], options?: WriteOptions) =>
      this.call(Items.applyPurchasePrices({ client: this.client, body, headers: idempotency(options) })),
    /** Creates an item from photos, with the AI analysis. */
    createItemFromPhotos: (body: CreateItemFromPhotosData['body'], options?: WriteOptions) =>
      this.call(Items.createItemFromPhotos({ client: this.client, body, headers: idempotency(options) })),
  };

  /** The conversations with buyers. */
  readonly conversations = {
    listConversations: (query?: Query<ListConversationsData>) =>
      this.call(Conversations.listConversations({ client: this.client, query })),
    getConversation: (id: string) => this.call(Conversations.getConversation({ client: this.client, path: { id } })),
    listConversationMessages: (id: string, query?: Query<ListConversationMessagesData>) =>
      this.call(Conversations.listConversationMessages({ client: this.client, path: { id }, query })),
    /** Sends a message to the buyer. */
    sendMessage: (id: string, body: SendMessageData['body'], options?: WriteOptions) =>
      this.call(Conversations.sendMessage({ client: this.client, path: { id }, body, headers: idempotency(options) })),
    /** Sends the buyer an offer. */
    sendOffer: (id: string, body: SendOfferData['body'], options?: WriteOptions) =>
      this.call(Conversations.sendOffer({ client: this.client, path: { id }, body, headers: idempotency(options) })),
    /** The items a conversation is about (a single page). */
    listConversationItems: (id: string) =>
      this.call(Conversations.listConversationItems({ client: this.client, path: { id } })),
    /** Accepts or declines an offer. */
    answerOffer: (id: string, offerId: string, body: AnswerOfferData['body']) =>
      this.call(Conversations.answerOffer({ client: this.client, path: { id, offerId }, body })),
    /** Turns the AI replies on or off for a conversation. */
    setConversationAi: (id: string, body: ConversationAiRequest) =>
      this.call(Conversations.setConversationAi({ client: this.client, path: { id }, body })),
    requestShippingExtension: (id: string, body: RequestShippingExtensionData['body'], options?: WriteOptions) =>
      this.call(Conversations.requestShippingExtension({ client: this.client, path: { id }, body, headers: idempotency(options) })),
    getShippingExtension: (id: string) =>
      this.call(Conversations.getShippingExtension({ client: this.client, path: { id } })),
    listAll: (query?: Omit<Query<ListConversationsData>, 'cursor'>) =>
      paginate((cursor) => this.conversations.listConversations({ ...query, cursor })),
    listAllMessages: (id: string, query?: Omit<Query<ListConversationMessagesData>, 'cursor'>) =>
      paginate((cursor) => this.conversations.listConversationMessages(id, { ...query, cursor })),
  };

  /** The seller's orders (sales and purchases). */
  readonly orders = {
    listOrders: (query?: Query<ListOrdersData>) => this.call(Orders.listOrders({ client: this.client, query })),
    getOrder: (id: string) => this.call(Orders.getOrder({ client: this.client, path: { id } })),
    /** The shipping labels of an order. */
    listOrderLabels: (id: string) => this.call(Orders.listOrderLabels({ client: this.client, path: { id } })),
    /** The labels still to ship, over all the seller's orders (each label names its `orderId`). */
    listLabelsToShip: (query?: Query<ListLabelsToShipData>) =>
      this.call(Orders.listLabelsToShip({ client: this.client, query })),
    getLabelSettings: () => this.call(Orders.getLabelSettings({ client: this.client })),
    updateLabelSettings: (body: UpdateLabelSettingsData['body']) =>
      this.call(Orders.updateLabelSettings({ client: this.client, body })),
    /** Makes the invoice of an order. */
    makeOrderInvoice: (id: string, options?: WriteOptions) =>
      this.call(Orders.makeOrderInvoice({ client: this.client, path: { id }, headers: idempotency(options) })),
    listAll: (query?: Omit<Query<ListOrdersData>, 'cursor'>) =>
      paginate((cursor) => this.orders.listOrders({ ...query, cursor })),
    listAllLabelsToShip: (query?: Omit<Query<ListLabelsToShipData>, 'cursor'>) =>
      paginate((cursor) => this.orders.listLabelsToShip({ ...query, cursor })),
  };

  /** The other parties of the seller's sales and purchases (needs the `customers:read` scope). */
  readonly customers = {
    listCustomers: (query?: Query<ListCustomersData>) =>
      this.call(Customers.listCustomers({ client: this.client, query })),
    getCustomer: (id: string) => this.call(Customers.getCustomer({ client: this.client, path: { id } })),
    listAll: (query?: Omit<Query<ListCustomersData>, 'cursor'>) =>
      paginate((cursor) => this.customers.listCustomers({ ...query, cursor })),
  };

  /**
   * The photos of the seller's library (`items:write` to register, `items:read` to read). `uploadFile` registers a file
   * and returns the address to `PUT` its bytes to; `upload` does both; the identifier then goes in `photoIds` of an item.
   */
  readonly files = {
    /** Registers a file (jpeg, png, webp, heic or heif, at most 20 MiB): its identifier and the address where to `PUT` its bytes. */
    uploadFile: (body: FileUploadRequest, options?: WriteOptions) =>
      this.call(Files.uploadFile({ client: this.client, body, headers: idempotency(options) })),
    /** Imports a file from an address (the API fetches it) into the library. */
    importFile: (body: FileImportRequest, options?: WriteOptions) =>
      this.call(Files.importFile({ client: this.client, body, headers: idempotency(options) })),
    /** One file of the library, with a signed link to read it; `status` is `PENDING` until its bytes are stored. */
    getFile: (id: string) => this.call(Files.getFile({ client: this.client, path: { id } })),
    /**
     * Registers a file and sends its bytes (an HTTP `PUT` with the same `Content-Type`, no `Authorization` header), within
     * the 30 minutes the address is valid. Returns the registration: put its `id` in `photoIds`. The `PUT` is retried like any call; a refused one throws a `ControlResellError` (the file is registered but PENDING).
     */
    upload: async (data: Blob | Uint8Array, file: { filename: string; contentType: string }, options?: WriteOptions) => {
      const size = data instanceof Blob ? data.size : data.byteLength;
      const upload = await this.files.uploadFile({ ...file, size }, options);
      const response = await this.send(new Request(upload.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.contentType },
        body: data as BodyInit,
      }));
      if (!response.ok) throw errorOf(response, undefined);
      return upload;
    },
  };

  /** The buyers who put the seller's listings in their favorites (needs the `items:read` scope). */
  readonly favorites = {
    listFavorites: (query?: Query<ListFavoritesData>) =>
      this.call(Favorites.listFavorites({ client: this.client, query })),
    listItemFavorites: (id: number, query?: Query<ListItemFavoritesData>) =>
      this.call(Favorites.listItemFavorites({ client: this.client, path: { id }, query })),
    listAll: (query?: Omit<Query<ListFavoritesData>, 'cursor'>) =>
      paginate((cursor) => this.favorites.listFavorites({ ...query, cursor })),
    listAllItemFavorites: (id: number, query?: Omit<Query<ListItemFavoritesData>, 'cursor'>) =>
      paginate((cursor) => this.favorites.listItemFavorites(id, { ...query, cursor })),
  };

  /**
   * The catalog an item is written with: categories, brands, sizes, colors... (needs the `items:read` scope). The list
   * filters are `parentId` and `platform` (categories), `q` (brands) and `categoryId` (the others).
   */
  readonly catalogs = {
    getCatalogCategory: (id: number) => this.call(Catalogs.getCatalogCategory({ client: this.client, path: { id } })),
    getCatalogCategoryFields: (id: number) =>
      this.call(Catalogs.getCatalogCategoryFields({ client: this.client, path: { id } })),
    listCatalogCategories: (query?: Query<ListCatalogCategoriesData>) =>
      this.call(Catalogs.listCatalogCategories({ client: this.client, query })),
    listAllCategories: (query?: Omit<Query<ListCatalogCategoriesData>, 'cursor'>) =>
      paginate((cursor) => this.catalogs.listCatalogCategories({ ...query, cursor })),
    listCatalogBrands: (query?: Query<ListCatalogBrandsData>) =>
      this.call(Catalogs.listCatalogBrands({ client: this.client, query })),
    listAllBrands: (query?: Omit<Query<ListCatalogBrandsData>, 'cursor'>) =>
      paginate((cursor) => this.catalogs.listCatalogBrands({ ...query, cursor })),
    listCatalogSizes: (query?: Query<ListCatalogSizesData>) =>
      this.call(Catalogs.listCatalogSizes({ client: this.client, query })),
    listAllSizes: (query?: Omit<Query<ListCatalogSizesData>, 'cursor'>) =>
      paginate((cursor) => this.catalogs.listCatalogSizes({ ...query, cursor })),
    listCatalogColors: (query?: Query<ListCatalogColorsData>) =>
      this.call(Catalogs.listCatalogColors({ client: this.client, query })),
    listAllColors: (query?: Omit<Query<ListCatalogColorsData>, 'cursor'>) =>
      paginate((cursor) => this.catalogs.listCatalogColors({ ...query, cursor })),
    listCatalogConditions: (query?: Query<ListCatalogConditionsData>) =>
      this.call(Catalogs.listCatalogConditions({ client: this.client, query })),
    listAllConditions: (query?: Omit<Query<ListCatalogConditionsData>, 'cursor'>) =>
      paginate((cursor) => this.catalogs.listCatalogConditions({ ...query, cursor })),
    listCatalogPackageSizes: (query?: Query<ListCatalogPackageSizesData>) =>
      this.call(Catalogs.listCatalogPackageSizes({ client: this.client, query })),
    listAllPackageSizes: (query?: Omit<Query<ListCatalogPackageSizesData>, 'cursor'>) =>
      paginate((cursor) => this.catalogs.listCatalogPackageSizes({ ...query, cursor })),
    listCatalogMaterials: (query?: Query<ListCatalogMaterialsData>) =>
      this.call(Catalogs.listCatalogMaterials({ client: this.client, query })),
    listAllMaterials: (query?: Omit<Query<ListCatalogMaterialsData>, 'cursor'>) =>
      paginate((cursor) => this.catalogs.listCatalogMaterials({ ...query, cursor })),
  };

  /**
   * The seller's webhook endpoints, their secrets and deliveries, and the events of the last 7 days (`webhooks:read`
   * and `webhooks:write` scopes). `listWebhookEvents` takes `type` as event types joined by commas.
   */
  readonly webhooks = {
    /** The seller's endpoints, without their secrets (at most 5: a single page). */
    listWebhookEndpoints: () => this.call(Webhooks.listWebhookEndpoints({ client: this.client })),
    getWebhookEndpoint: (id: string) => this.call(Webhooks.getWebhookEndpoint({ client: this.client, path: { id } })),
    /** Creates an endpoint; the answer carries its signing secret (`getWebhookSecret` reads it again). */
    createWebhookEndpoint: (body: CreateWebhookEndpointData['body'], options?: WriteOptions) =>
      this.call(Webhooks.createWebhookEndpoint({ client: this.client, body, headers: idempotency(options) })),
    /** Updates the given fields of an endpoint (a JSON merge patch: `description: null` clears it). */
    updateWebhookEndpoint: (id: string, body: UpdateWebhookEndpointData['body']) =>
      this.call(Webhooks.updateWebhookEndpoint({ client: this.client, path: { id }, body })),
    /** Deletes an endpoint; its pending deliveries are dropped. */
    deleteWebhookEndpoint: (id: string) =>
      this.callEmpty(Webhooks.deleteWebhookEndpoint({ client: this.client, path: { id } })),
    /** The current signing secret of an endpoint. */
    getWebhookSecret: (id: string) => this.call(Webhooks.getWebhookSecret({ client: this.client, path: { id } })),
    /** A new signing secret; the previous one stays valid `expiresInHours` (24 by default, 0 stops it at once). */
    rotateWebhookSecret: (id: string, body: RotateWebhookSecretData['body'] = {}, options?: WriteOptions) =>
      this.call(Webhooks.rotateWebhookSecret({ client: this.client, path: { id }, body, headers: idempotency(options) })),
    /** Sends a `webhook.test` event to the endpoint now and returns how it answered. */
    testWebhookEndpoint: (id: string) => this.call(Webhooks.testWebhookEndpoint({ client: this.client, path: { id } })),
    /** The deliveries of an endpoint over the last 7 days, the most recent first. */
    listWebhookDeliveries: (id: string, query?: Query<ListWebhookDeliveriesData>) =>
      this.call(Webhooks.listWebhookDeliveries({ client: this.client, path: { id }, query })),
    listAllDeliveries: (id: string, query?: Omit<Query<ListWebhookDeliveriesData>, 'cursor'>) =>
      paginate((cursor) => this.webhooks.listWebhookDeliveries(id, { ...query, cursor })),
    /** Sends one event to the endpoint again, with the same `webhook-id`. */
    retryWebhookDelivery: (id: string, deliveryId: string, options?: WriteOptions) =>
      this.call(Webhooks.retryWebhookDelivery({ client: this.client, path: { id, deliveryId }, headers: idempotency(options) })),
    /** Sends again the failed deliveries since `since` (7 days at most, 1,000 per call: call again while `hasMore`). */
    recoverWebhookDeliveries: (id: string, body: RecoverWebhookDeliveriesData['body'], options?: WriteOptions) =>
      this.call(Webhooks.recoverWebhookDeliveries({ client: this.client, path: { id }, body, headers: idempotency(options) })),
    /** The events of the last 7 days, the oldest first: what a client that was offline catches up. */
    listWebhookEvents: (query?: Query<ListWebhookEventsData>) =>
      this.call(Webhooks.listWebhookEvents({ client: this.client, query })),
    listAllEvents: (query?: Omit<Query<ListWebhookEventsData>, 'cursor'>) =>
      paginate((cursor) => this.webhooks.listWebhookEvents({ ...query, cursor })),
    /** The catalog of event types and the scope each one needs. */
    listWebhookEventTypes: () => this.call(Webhooks.listWebhookEventTypes({ client: this.client })),
  };

  private async callEmpty(result: Promise<{ error?: unknown; response?: Response }>): Promise<void> {
    const { error, response } = await result;
    if (!response) throw error instanceof Error ? error : new ConnectionError(error);
    if (!response.ok) throw errorOf(response, error);
  }

  private async call<T>(result: Promise<{ data?: T; error?: unknown; response?: Response }>): Promise<T> {
    const { data, error, response } = await result;
    if (!response) throw error instanceof Error ? error : new ConnectionError(error);
    if (!response.ok || data === undefined) throw errorOf(response, error);
    return data;
  }
}

function environmentVariable(name: string): string | undefined {
  return (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[name];
}
