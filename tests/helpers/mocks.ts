/**
 * Mock implementations for Cloudflare bindings used in tests.
 * These are useful for unit tests that don't run in the Miniflare environment.
 */

/**
 * In-memory mock for D1Database.
 * For integration tests, prefer using the real D1 binding provided by Miniflare.
 */
export function createMockD1Database(): D1Database {
  const mockStatement = {
    bind(..._values: unknown[]) {
      return mockStatement;
    },
    first(_column?: string) {
      return Promise.resolve(null);
    },
    all() {
      return Promise.resolve({
        results: [],
        success: true,
        meta: {
          duration: 0,
          rows_read: 0,
          rows_written: 0,
          last_row_id: 0,
          changed_db: false,
          changes: 0,
          size_after: 0,
        },
      });
    },
    run() {
      return Promise.resolve({
        results: [],
        success: true,
        meta: {
          duration: 0,
          rows_read: 0,
          rows_written: 0,
          last_row_id: 0,
          changed_db: false,
          changes: 0,
          size_after: 0,
        },
      });
    },
    raw(_options?: unknown) {
      return Promise.resolve([]);
    },
  } as unknown as D1PreparedStatement;

  return {
    prepare(_query: string) {
      return mockStatement;
    },
    dump() {
      return Promise.resolve(new ArrayBuffer(0));
    },
    batch(statements: D1PreparedStatement[]) {
      return Promise.resolve(
        statements.map(() => ({
          results: [],
          success: true,
          meta: {
            duration: 0,
            rows_read: 0,
            rows_written: 0,
            last_row_id: 0,
            changed_db: false,
            changes: 0,
            size_after: 0,
          },
        }))
      );
    },
    exec(_query: string) {
      return Promise.resolve({ count: 0, duration: 0 });
    },
    withSession(_constraint?: string) {
      return this;
    },
  } as unknown as D1Database;
}

/**
 * In-memory mock for R2Bucket.
 */
export function createMockR2Bucket(): R2Bucket {
  const objects = new Map<string, { body: ArrayBuffer; metadata?: Record<string, string> }>();

  const makeObjectMeta = (key: string, size: number) => ({
    key,
    version: "1",
    size,
    etag: "mock-etag",
    httpEtag: '"mock-etag"',
    uploaded: new Date(),
    httpMetadata: {},
    customMetadata: {},
    checksums: {},
    storageClass: "Standard",
    writeHttpMetadata(_headers: Headers) {},
  });

  return {
    async head(key: string) {
      const obj = objects.get(key);
      if (!obj) return null;
      return makeObjectMeta(key, obj.body.byteLength);
    },
    async get(key: string) {
      const obj = objects.get(key);
      if (!obj) return null;
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(obj.body));
          controller.close();
        },
      });
      return {
        ...makeObjectMeta(key, obj.body.byteLength),
        body,
        bodyUsed: false,
        arrayBuffer() {
          return Promise.resolve(obj.body);
        },
        text() {
          return Promise.resolve(new TextDecoder().decode(obj.body));
        },
        json() {
          return Promise.resolve(JSON.parse(new TextDecoder().decode(obj.body)));
        },
        blob() {
          return Promise.resolve(new Blob([obj.body]));
        },
      };
    },
    async put(
      key: string,
      value: ReadableStream | ArrayBuffer | ArrayBufferView | string | null | Blob,
      options?: R2PutOptions
    ) {
      let buffer: ArrayBuffer;
      if (value instanceof ArrayBuffer) {
        buffer = value;
      } else if (typeof value === "string") {
        buffer = new TextEncoder().encode(value).buffer as ArrayBuffer;
      } else if (value === null) {
        buffer = new ArrayBuffer(0);
      } else if (ArrayBuffer.isView(value)) {
        buffer = new Uint8Array(value.buffer, value.byteOffset, value.byteLength).buffer as ArrayBuffer;
      } else {
        // ReadableStream or Blob - simplified handling
        buffer = new ArrayBuffer(0);
      }
      objects.set(key, {
        body: buffer,
        metadata: (options as Record<string, unknown>)?.customMetadata as Record<string, string>,
      });
      return makeObjectMeta(key, buffer.byteLength);
    },
    async delete(keys: string | string[]) {
      const keyList = Array.isArray(keys) ? keys : [keys];
      for (const key of keyList) {
        objects.delete(key);
      }
    },
    async list(options?: R2ListOptions) {
      const prefix = options?.prefix ?? "";
      const matchingKeys = [...objects.keys()].filter((k) => k.startsWith(prefix));
      return {
        objects: matchingKeys.map((key) => makeObjectMeta(key, objects.get(key)!.body.byteLength)),
        truncated: false,
        delimitedPrefixes: [],
      };
    },
    async createMultipartUpload(_key: string, _options?: R2MultipartOptions) {
      throw new Error("createMultipartUpload not implemented in mock");
    },
    async resumeMultipartUpload(_key: string, _uploadId: string) {
      throw new Error("resumeMultipartUpload not implemented in mock");
    },
  } as unknown as R2Bucket;
}

/**
 * Mock for SendEmail binding (Cloudflare Email Routing send).
 */
export interface MockSendEmailCall {
  message: {
    from: string;
    to: string;
    raw: ReadableStream | string;
  };
}

export function createMockSendEmail(): {
  binding: SendEmail;
  calls: MockSendEmailCall[];
} {
  const calls: MockSendEmailCall[] = [];

  const binding = {
    async send(message: { from: string; to: string; raw: ReadableStream | string }) {
      calls.push({ message });
    },
  } as unknown as SendEmail;

  return { binding, calls };
}
