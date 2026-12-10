/**
 * berlinflats core: a forwarding client for the hosted
 * MCP server at https://mcp.flat-hunt.com/mcp.
 *
 * No data of the upstream service lives on this machine.
 * tools/list is answered from the literal definitions
 * below, which reproduce a live capture of the upstream
 * server word for word (name, title where captured,
 * description and inputSchema exactly as captured). A
 * tools/call travels upstream over a streamable-HTTP
 * JSON-RPC session: an initialize POST, a
 * notifications/initialized POST, then the tools/call
 * POST, carrying the Mcp-Session-Id response header on
 * later requests when the upstream issues one. The
 * session opens lazily on the first forwarded call and
 * is reused for the client's lifetime.
 *
 * The endpoint is pinned to https://mcp.flat-hunt.com/mcp
 * and may be replaced with the BERLINFLATS_MCP_URL
 * environment variable (that override is a labelled
 * reconstruction). The registry record declares NO
 * headers on the remote: no auth header is ever sent,
 * under any environment.
 *
 * A successful upstream result is returned exactly as
 * received, isError flag and extra fields included.
 * Failures — an upstream JSON-RPC error, a non-2xx
 * status, a body that cannot be parsed, or a fetch
 * that throws or times out — become an isError result
 * whose text begins with `berlinflats error:` (that
 * rendering is a labelled reconstruction). Replies may
 * be plain JSON or SSE (`data:` lines); the JSON-RPC
 * message whose id matches the request wins.
 */
import type {
  FetchFn,
  FetchResponseLike,
  ForwardDeps,
  ToolArgs,
  ToolDef,
  ToolResult,
} from "./types.js";

export const VERSION = "0.1.0";

export const DEFAULT_ENDPOINT_URL = "https://mcp.flat-hunt.com/mcp";

export const DEFAULT_TIMEOUT_MS = 30000;

export const PROTOCOL_VERSION = "2025-03-26";

/* ------------------------------------------------------------------ */
/* Tool definitions (tools/list literals, verbatim from the live       */
/* capture in harness/fixtures/flathunt-tools.json;        */
/* generated programmatically by parsing and re-serialising the        */
/* fixture JSON, never retyped)                                        */
/* ------------------------------------------------------------------ */

export const TOOL_DEFS: ToolDef[] = [
  {
    "description": "Search current furnished apartments, studios, private rooms and shared rooms in Berlin through FlatHunt. Supports price, size, rooms, bedrooms, canonical area ids or nearby coordinates, availability dates, capacity, deposit, providers, amenity tags, rental-policy flags, sorting and pagination up to 20 results. Returns normalized listing summaries and pagination metadata. Availability, prices and provider terms may change.",
    "inputSchema": {
      "type": "object",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "properties": {
        "housingType": {
          "description": "Type of housing. Studios map to apartment; room includes both private and shared rooms unless roomType narrows it.",
          "type": "string",
          "enum": [
            "room",
            "apartment"
          ]
        },
        "roomType": {
          "description": "Room occupancy: private = one private bedroom in shared housing; shared = a bed in a shared bedroom. Omit to include both. housingType=room remains the broad backwards-compatible filter.",
          "type": "string",
          "enum": [
            "private",
            "shared"
          ]
        },
        "priceMin": {
          "description": "Minimum monthly price in EUR.",
          "type": "number",
          "minimum": 0
        },
        "priceMax": {
          "description": "Maximum monthly price in EUR.",
          "type": "number",
          "minimum": 0
        },
        "rooms": {
          "description": "Exact room counts (OR). Allowed values only: \"studio\", \"1\", \"2\", …, \"10\" (strings, not numbers). Prefer over roomsMin/roomsMax for \"1–2 rooms\": [\"1\",\"2\"] or [\"studio\",\"1\"].",
          "maxItems": 10,
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "1",
              "2",
              "3",
              "4",
              "5",
              "6",
              "7",
              "8",
              "9",
              "10",
              "studio"
            ]
          }
        },
        "roomsMin": {
          "description": "Minimum rooms (studio = 0). Prefer rooms[] for exact OR lists.",
          "type": "number",
          "minimum": 0
        },
        "roomsMax": {
          "description": "Maximum rooms. Prefer rooms[] for exact OR lists.",
          "type": "number",
          "minimum": 0
        },
        "providers": {
          "description": "Restrict to specific housing providers (ids from the providers catalog).",
          "maxItems": 10,
          "type": "array",
          "items": {
            "type": "string"
          }
        },
        "areas": {
          "description": "Canonical Berlin area IDs from list_areas (e.g. berlin:ortsteil:prenzlauer-berg). Up to 20 IDs; multiple IDs are combined with OR. District / Ortsteil mode — do not mix with lat/lng/radiusKm. When the user names an area, call list_areas first. Pass only canonical IDs returned by list_areas. Never construct, translate, normalize, or guess IDs.",
          "maxItems": 20,
          "type": "array",
          "items": {
            "type": "string"
          }
        },
        "postCode": {
          "description": "Exact Berlin post code (PLZ), e.g. 10115.",
          "type": "string"
        },
        "lat": {
          "description": "Latitude for nearby search; must be provided with lng (+ radiusKm). Do not mix with areas.",
          "type": "number"
        },
        "lng": {
          "description": "Longitude for nearby search; must be provided with lat (+ radiusKm). Do not mix with areas.",
          "type": "number"
        },
        "radiusKm": {
          "description": "Search radius in km around lat/lng (min 0.1, max 25). Nearby mode — do not mix with areas.",
          "type": "number",
          "minimum": 0.1,
          "maximum": 25
        },
        "bedroomsMin": {
          "description": "Minimum number of bedrooms (from provider extra data when available).",
          "type": "number",
          "minimum": 0
        },
        "squareMetersMin": {
          "description": "Minimum living area in m². \"from 40 m²\" → 40. Filter on the backend — do not paginate to drop small listings.",
          "type": "number",
          "minimum": 0
        },
        "squareMetersMax": {
          "description": "Maximum living area in m².",
          "type": "number",
          "minimum": 0
        },
        "availableFrom": {
          "description": "Available from / not earlier than (YYYY-MM-DD), e.g. \"2026-08-01\".",
          "type": "string",
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
        },
        "availableTo": {
          "description": "Available until / not later than (YYYY-MM-DD).",
          "type": "string",
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
        },
        "personsMaxMin": {
          "description": "Minimum capacity (personsMax). Use 2 for couples, 1 for solo — filters listings that can accommodate at least this many people.",
          "type": "integer",
          "exclusiveMinimum": 0,
          "maximum": 9007199254740991
        },
        "depositMax": {
          "description": "Maximum deposit (Kaution) in EUR.",
          "type": "number",
          "minimum": 0
        },
        "amenityTags": {
          "description": "Canonical amenity tags (AND). Backend filters listings that have ALL of these tags. Catalog (snake_case only): wifi, parking, bike_parking, wheelchair, dishwasher, washing_machine, dryer, elevator, balcony, desk, tv, oven, heating, furnished, fridge, microwave, cooktop, coffee_machine, iron, hair_dryer, closet, wardrobe, bed, bathtub, shower, garden, basement, air_conditioning, parking_street, workspace, fitness, concierge, laundry, pets_friendly. Do not invent aliases (wiFi, hasWifi, Waschmaschine).",
          "maxItems": 10,
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1
          }
        },
        "petsAllowed": {
          "description": "true = pets explicitly allowed.",
          "type": "boolean"
        },
        "smokingAllowed": {
          "description": "false = non-smokers only / smoking not allowed.",
          "type": "boolean"
        },
        "registrationPossible": {
          "description": "true = Anmeldung / registration explicitly possible (strict).",
          "type": "boolean"
        },
        "anmeldungLikely": {
          "description": "true = Anmeldung likely (broader). Prefer for \"with Anmeldung\" unless the user needs a hard guarantee.",
          "type": "boolean"
        },
        "schufaRequired": {
          "description": "true = Schufa required.",
          "type": "boolean"
        },
        "noSchufaRequired": {
          "description": "true = Schufa explicitly not required (strict).",
          "type": "boolean"
        },
        "noSchufaLikely": {
          "description": "true = Schufa likely not required (broader). Prefer for \"without Schufa\".",
          "type": "boolean"
        },
        "studentsFriendly": {
          "description": "true = student-oriented housing (broader).",
          "type": "boolean"
        },
        "onlyStudentsAllowed": {
          "description": "true = students-only listings.",
          "type": "boolean"
        },
        "sortBy": {
          "description": "Sort field (default rank). sortOrder is ignored when sortBy=rank. Cheaper first → price+asc; larger area → squareMeters+desc.",
          "type": "string",
          "enum": [
            "rank",
            "price",
            "squareMeters",
            "createdAt",
            "availableFrom"
          ]
        },
        "sortOrder": {
          "description": "Sort direction (default desc). Ignored when sortBy=rank.",
          "type": "string",
          "enum": [
            "asc",
            "desc"
          ]
        },
        "page": {
          "description": "Page number (default 1).",
          "type": "integer",
          "exclusiveMinimum": 0,
          "maximum": 9007199254740991
        },
        "limit": {
          "description": "Results per page (default 10, max 20).",
          "type": "integer",
          "exclusiveMinimum": 0,
          "maximum": 20
        }
      }
    },
    "name": "search_listings",
    "title": "Search Berlin furnished listings"
  },
  {
    "description": "Get detailed information about a single FlatHunt listing in Berlin by its numeric id. Returns its description, amenities, rental-policy flags, capacity, stay terms, utilities, nearby distances, media, provider and tracking URLs. Availability and provider terms may change.",
    "inputSchema": {
      "type": "object",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "properties": {
        "listingId": {
          "type": "integer",
          "exclusiveMinimum": 0,
          "maximum": 9007199254740991,
          "description": "Numeric FlatHunt listing id."
        }
      },
      "required": [
        "listingId"
      ]
    },
    "name": "get_listing",
    "title": "Get Berlin listing details"
  },
  {
    "description": "Return normalized detail fields for 2–10 FlatHunt listings by numeric id in one read-only response. Includes prices, location, amenities, rental-policy flags, capacity, description, utilities, nearby distances, provider and tracking URLs for side-by-side comparison.",
    "inputSchema": {
      "type": "object",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "properties": {
        "listingIds": {
          "minItems": 2,
          "maxItems": 10,
          "type": "array",
          "items": {
            "type": "integer",
            "exclusiveMinimum": 0,
            "maximum": 9007199254740991
          },
          "description": "Between 2 and 10 unique listing ids."
        }
      },
      "required": [
        "listingIds"
      ]
    },
    "name": "compare_listings",
    "title": "Compare Berlin listings"
  },
  {
    "description": "List supported Berlin districts (Bezirke) and neighbourhoods (Ortsteile) with canonical FlatHunt ids. Returns id, name, slug, type and parent area information, with optional name and type filtering. Mitte exists both as a whole Bezirk (berlin:bezirk:mitte) and as a smaller Ortsteil (berlin:ortsteil:mitte). Charlottenburg is an Ortsteil; the parent Bezirk is Charlottenburg-Wilmersdorf.",
    "inputSchema": {
      "type": "object",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "properties": {
        "query": {
          "description": "Optional case-insensitive substring filter on area name or slug. Omit to return the full catalog (109 areas).",
          "type": "string"
        },
        "type": {
          "description": "Optional filter by area type.",
          "type": "string",
          "enum": [
            "bezirk",
            "ortsteil"
          ]
        }
      }
    },
    "name": "list_areas",
    "title": "List Berlin districts catalog"
  },
  {
    "description": "Return UI-ready cards and an interactive MCP Apps gallery for 1–10 FlatHunt listing ids. The tool refreshes current listing data and displays images, provider, price, availability and listing actions. Optional alertCriteria adds a saved-search control for the represented filters.",
    "inputSchema": {
      "type": "object",
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "properties": {
        "listingIds": {
          "minItems": 1,
          "maxItems": 10,
          "type": "array",
          "items": {
            "type": "integer",
            "exclusiveMinimum": 0,
            "maximum": 9007199254740991
          },
          "description": "Between 1 and 10 unique FlatHunt listing ids."
        },
        "alertCriteria": {
          "description": "Optional saved-search criteria represented by this result set. Every nested field is optional. Pagination and sort fields are not accepted.",
          "type": "object",
          "properties": {
            "name": {
              "description": "Optional. Short saved-search label in the user's language so Save search uses a meaningful name (not a generic default).",
              "type": "string",
              "minLength": 1,
              "maxLength": 120
            },
            "housingType": {
              "description": "Optional. Same housingType as the preceding search_listings call.",
              "type": "string",
              "enum": [
                "room",
                "apartment"
              ]
            },
            "roomType": {
              "description": "Optional. Same roomType as the preceding search_listings call.",
              "type": "string",
              "enum": [
                "private",
                "shared"
              ]
            },
            "priceMin": {
              "description": "Optional. Minimum monthly price in EUR from the search.",
              "type": "number",
              "minimum": 0
            },
            "priceMax": {
              "description": "Optional. Maximum monthly price in EUR from the search.",
              "type": "number",
              "minimum": 0
            },
            "rooms": {
              "description": "Optional. Exact room counts from the search. Allowed: \"studio\", \"1\"…\"10\" (strings only).",
              "type": "array",
              "items": {
                "type": "string",
                "enum": [
                  "1",
                  "2",
                  "3",
                  "4",
                  "5",
                  "6",
                  "7",
                  "8",
                  "9",
                  "10",
                  "studio"
                ]
              }
            },
            "roomsMin": {
              "description": "Optional. Minimum rooms from the search (studio = 0).",
              "type": "number",
              "minimum": 0
            },
            "roomsMax": {
              "description": "Optional. Maximum rooms from the search.",
              "type": "number",
              "minimum": 0
            },
            "providers": {
              "description": "Optional. Provider ids from the search.",
              "type": "array",
              "items": {
                "type": "string"
              }
            },
            "areas": {
              "description": "Optional. Canonical area ids from list_areas used in the search.",
              "type": "array",
              "items": {
                "type": "string"
              }
            },
            "postCode": {
              "description": "Optional. Exact Berlin PLZ from the search.",
              "type": "string"
            },
            "lat": {
              "description": "Optional. Nearby-search latitude (with lng).",
              "type": "number"
            },
            "lng": {
              "description": "Optional. Nearby-search longitude (with lat).",
              "type": "number"
            },
            "radiusKm": {
              "description": "Optional. Nearby-search radius in km.",
              "type": "number",
              "exclusiveMinimum": 0
            },
            "bedroomsMin": {
              "description": "Optional. Minimum bedrooms from the search.",
              "type": "number",
              "minimum": 0
            },
            "squareMetersMin": {
              "description": "Optional. Minimum living area m² from the search.",
              "type": "number",
              "minimum": 0
            },
            "squareMetersMax": {
              "description": "Optional. Maximum living area m² from the search.",
              "type": "number",
              "minimum": 0
            },
            "availableFrom": {
              "description": "Optional. Available-from date (YYYY-MM-DD) from the search.",
              "type": "string",
              "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
            },
            "availableTo": {
              "description": "Optional. Available-to date (YYYY-MM-DD) from the search.",
              "type": "string",
              "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
            },
            "personsMaxMin": {
              "description": "Optional. Minimum capacity from the search.",
              "type": "integer",
              "exclusiveMinimum": 0,
              "maximum": 9007199254740991
            },
            "depositMax": {
              "description": "Optional. Maximum deposit EUR from the search.",
              "type": "number",
              "minimum": 0
            },
            "amenityTags": {
              "description": "Optional. Canonical amenity tags (AND) from the search, e.g. wifi, parking, washing_machine.",
              "type": "array",
              "items": {
                "type": "string"
              }
            },
            "petsAllowed": {
              "description": "Optional. Pets filter from the search.",
              "type": "boolean"
            },
            "smokingAllowed": {
              "description": "Optional. Smoking filter from the search.",
              "type": "boolean"
            },
            "registrationPossible": {
              "description": "Optional. Anmeldung/registration filter from the search.",
              "type": "boolean"
            },
            "anmeldungLikely": {
              "description": "Optional. Anmeldung-likely filter from the search.",
              "type": "boolean"
            },
            "schufaRequired": {
              "description": "Optional. Schufa-required filter from the search.",
              "type": "boolean"
            },
            "noSchufaRequired": {
              "description": "Optional. No-Schufa-required filter from the search.",
              "type": "boolean"
            },
            "noSchufaLikely": {
              "description": "Optional. No-Schufa-likely filter from the search.",
              "type": "boolean"
            },
            "studentsFriendly": {
              "description": "Optional. Students-friendly filter from the search.",
              "type": "boolean"
            },
            "onlyStudentsAllowed": {
              "description": "Optional. Students-only filter from the search.",
              "type": "boolean"
            }
          }
        }
      },
      "required": [
        "listingIds"
      ]
    },
    "name": "render_listings_widget",
    "title": "Render FlatHunt listing cards"
  }
];

export const TOOL_NAMES = TOOL_DEFS.map((t) => t.name);

/** Whether `name` belongs to the captured surface. */
export function isKnownTool(name: string): boolean {
  return TOOL_NAMES.includes(name);
}

/* ------------------------------------------------------------------ */
/* Forwarding client                                                   */
/* ------------------------------------------------------------------ */

function errorResult(detail: string): ToolResult {
  return {
    content: [{ type: "text", text: `berlinflats error: ${detail}` }],
    isError: true,
  };
}

function rpcErrorMessage(error: unknown): string {
  if (error !== null && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message !== "") return message;
    return JSON.stringify(error);
  }
  return String(error);
}

/**
 * Read a JSON-RPC response body, tolerating SSE framing.
 * Returns the message whose id matches `expectedId` when
 * present, otherwise the last parseable message, otherwise
 * null when nothing in the body parses.
 */
export function parseRpcBody(
  text: string,
  expectedId?: number,
): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const candidates: Record<string, unknown>[] = [];
  const tryPush = (payload: string): void => {
    try {
      const parsed: unknown = JSON.parse(payload);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        candidates.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Not a JSON payload; skip this candidate.
    }
  };
  if (trimmed.includes("data:")) {
    for (const line of trimmed.split("\n")) {
      const t = line.trim();
      if (!t.startsWith("data:")) continue;
      const payload = t.slice("data:".length).trim();
      if (payload !== "" && payload !== "[DONE]") tryPush(payload);
    }
  } else {
    tryPush(trimmed);
  }
  if (candidates.length === 0) return null;
  if (expectedId !== undefined) {
    const match = candidates.find((c) => c.id === expectedId);
    if (match !== undefined) return match;
  }
  return candidates[candidates.length - 1];
}

async function defaultFetch(
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
): Promise<FetchResponseLike> {
  return fetch(url, init) as unknown as FetchResponseLike;
}

/**
 * A forwarding client holding a single upstream session,
 * opened lazily on first use and reused from then on
 * (for the process lifetime in the MCP server, or for a
 * single invocation in the CLI).
 */
export class BerlinflatsClient {
  private readonly deps: ForwardDeps;
  private sessionId: string | null = null;
  private ready = false;
  private sessionPromise: Promise<void> | null = null;
  private idCounter = 0;

  constructor(deps: ForwardDeps = {}) {
    this.deps = deps;
  }

  private fetchFn(): FetchFn {
    return this.deps.fetchFn ?? defaultFetch;
  }

  private endpointUrl(): string {
    if (this.deps.url && this.deps.url.trim() !== "") return this.deps.url.trim();
    const raw = (this.deps.env ?? process.env).BERLINFLATS_MCP_URL;
    if (raw && raw.trim() !== "") return raw.trim();
    return DEFAULT_ENDPOINT_URL;
  }

  private timeoutMs(): number {
    if (typeof this.deps.timeoutMs === "number" && this.deps.timeoutMs > 0) {
      return this.deps.timeoutMs;
    }
    return DEFAULT_TIMEOUT_MS;
  }

  private nextId(): number {
    this.idCounter += 1;
    return this.idCounter;
  }

  private async post(
    body: unknown,
    withSession: boolean,
  ): Promise<FetchResponseLike> {
    // The registry record declares NO headers on the remote:
    // no Authorization (or any other auth) header is ever sent.
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (withSession && this.sessionId !== null) {
      headers["Mcp-Session-Id"] = this.sessionId;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs());
    try {
      return await this.fetchFn()(this.endpointUrl(), {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async ensureSession(): Promise<void> {
    if (this.ready) return;
    if (this.sessionPromise === null) {
      this.sessionPromise = (async () => {
        const initId = this.nextId();
        const initRes = await this.post(
          {
            jsonrpc: "2.0",
            id: initId,
            method: "initialize",
            params: {
              protocolVersion: PROTOCOL_VERSION,
              capabilities: {},
              clientInfo: { name: "berlinflats", version: VERSION },
            },
          },
          false,
        );
        const sessionId = initRes.headers.get("mcp-session-id");
        if (sessionId) this.sessionId = sessionId;
        const initText = await initRes.text();
        const initParsed = parseRpcBody(initText, initId);
        if (initParsed !== null && initParsed.error) {
          throw new Error(rpcErrorMessage(initParsed.error));
        }
        if (initRes.status < 200 || initRes.status >= 300) {
          throw new Error(`HTTP ${initRes.status}`);
        }
        if (initParsed === null && initText.trim() !== "") {
          throw new Error("malformed response");
        }
        const initializedRes = await this.post(
          { jsonrpc: "2.0", method: "notifications/initialized" },
          true,
        );
        try {
          await initializedRes.text();
        } catch {
          // Nothing needed from the notification response body.
        }
        this.ready = true;
      })();
    }
    try {
      await this.sessionPromise;
    } catch (err) {
      this.sessionPromise = null;
      this.sessionId = null;
      throw err;
    }
  }

  /** Forward one tool call; upstream failures come back as isError results. */
  async callTool(name: string, args: ToolArgs): Promise<ToolResult> {
    try {
      await this.ensureSession();
    } catch (err) {
      return errorResult(err instanceof Error ? err.message : String(err));
    }

    const callId = this.nextId();
    let callRes: FetchResponseLike;
    try {
      callRes = await this.post(
        {
          jsonrpc: "2.0",
          id: callId,
          method: "tools/call",
          params: { name, arguments: args ?? {} },
        },
        true,
      );
    } catch (err) {
      return errorResult(
        `request failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const parsed = parseRpcBody(await callRes.text(), callId);
    if (parsed !== null && parsed.error) {
      return errorResult(rpcErrorMessage(parsed.error));
    }
    if (callRes.status < 200 || callRes.status >= 300) {
      return errorResult(`HTTP ${callRes.status}`);
    }
    if (parsed === null) return errorResult("malformed response");
    const result = parsed.result as ToolResult | undefined;
    if (result === undefined || result === null || typeof result !== "object") {
      return errorResult("malformed response");
    }
    // Hand the upstream result back exactly as received.
    return result;
  }
}

/** Build a forwarding client; tests inject a fake fetch and env through deps. */
export function createClient(deps: ForwardDeps = {}): BerlinflatsClient {
  return new BerlinflatsClient(deps);
}

/** One-shot helper: a fresh client for a single call (the CLI path). */
export async function callTool(
  name: string,
  args: ToolArgs,
  deps: ForwardDeps = {},
): Promise<ToolResult> {
  return new BerlinflatsClient(deps).callTool(name, args);
}
